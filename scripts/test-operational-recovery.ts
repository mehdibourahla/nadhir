import assert from "node:assert/strict";
import { SQL } from "bun";

const target = new URL(process.env["DELIVERY_TEST_DATABASE_URL"] ?? "");
const api = new URL(process.env["SUPABASE_URL"] ?? "");
assert.equal(target.hostname, "127.0.0.1");
assert.equal(
  target.port,
  "57722",
  "requires the dedicated operational drill database",
);
assert.equal(target.pathname, "/postgres");
assert.equal(api.hostname, "127.0.0.1");
assert.equal(api.port, "57721");
assert(!process.env["FIREBASE_SERVICE_ACCOUNT"]);
assert(!process.env["TELEGRAM_BOT_TOKEN"]);
const db = new SQL({ url: target.toString(), max: 1 });
const fetchOriginal = globalThis.fetch;
let responseMode: "empty" | "outage" | "malformed" | "event" = "empty";
let requests = 0;
const sample = await Bun.file(
  new URL("../src/lib/__tests__/fixtures/emsc-sample.json", import.meta.url),
).json();
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch() {
    requests++;
    if (responseMode === "outage")
      return new Response("drill outage", { status: 503 });
    if (responseMode === "empty") return new Response(null, { status: 204 });
    if (responseMode === "malformed")
      return Response.json({ unexpected: true });
    return Response.json(sample);
  },
});
globalThis.fetch = ((input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "www.seismicportal.eu")
    return fetchOriginal(new URL(url.pathname + url.search, server.url), init);
  assert.equal(
    url.hostname,
    "127.0.0.1",
    "drill refuses external network calls",
  );
  return fetchOriginal(input, init);
}) as typeof fetch;

const { executeNextSourceJob } =
  await import("../src/lib/ingest/source-executor.server");
const { claimSourceJob, completeSourceJob } =
  await import("../src/lib/source-jobs.server");
const { supabaseAdmin } =
  await import("../src/integrations/supabase/client.server");
const prefix = `operational-drill:${crypto.randomUUID()}`;
const commune = crypto.randomUUID();
const jobs: string[] = [];

async function enqueue(label: string, maxAttempts = 3) {
  const id = crypto.randomUUID();
  await db`insert into public.source_jobs(id,contract_key,contract_version,trigger_kind,idempotency_key,
    scheduled_for,data_from,data_through,execution_target,max_attempts,retry_base_seconds,retry_until)
    values(${id},'emsc',1,'manual',${`${prefix}:${label}`},now(),now()-interval '2 minutes',now(),
    'cloudflare',${maxAttempts},1,now()+interval '30 minutes')`;
  jobs.push(id);
  return id;
}

async function run() {
  return executeNextSourceJob({
    target: "cloudflare",
    contractKey: "emsc",
    workerId: prefix,
  });
}

async function ready(id: string) {
  await db`update public.source_jobs set available_at=now()-interval '1 second' where id=${id}`;
}

async function checkpoint() {
  const [row] =
    await db`select last_success_at::text as success,data_through::text as watermark,
    consecutive_failures from public.source_checkpoints where contract_key='emsc'`;
  return row;
}

try {
  const [cron] =
    await db`select count(*)::integer as active from cron.job where active`;
  assert.equal(cron.active, 0, "disable all local cron before fault injection");
  const [existing] =
    await db`select count(*)::integer as count from public.source_runs`;
  const [foreignRuns] =
    await db`select count(*)::integer as count from public.source_runs r
    join public.source_jobs j on j.id=r.job_id where j.idempotency_key not like 'operational-drill:%'`;
  assert.equal(
    foreignRuns.count,
    0,
    "refuses another audit's source run evidence",
  );
  await db`update public.source_contracts set schedule_enabled=false`;
  if (existing.count === 0) await db`delete from public.source_jobs`;
  await db`insert into public.admin_units(id,level,code,name_ar,name_fr,name_en,lat,lon)
    values(${commune},'commune',${prefix},'اختبار','Fixture','Fixture',36.19,5.41)`;

  await enqueue("baseline");
  assert.equal((await run()).claimed, true);
  const baseline = await checkpoint();
  assert(baseline.success);

  responseMode = "outage";
  const retry = await enqueue("outage");
  assert.deepEqual(await run(), {
    claimed: true,
    contract: "emsc",
    state: "retry_wait",
  });
  const failed = await checkpoint();
  assert.equal(
    failed.success,
    baseline.success,
    "outage must retain last successful checkpoint",
  );
  assert.equal(failed.watermark, baseline.watermark);
  assert.equal(failed.consecutive_failures, 1);
  const beforeBackoff = requests;
  assert.deepEqual(await run(), { claimed: false });
  assert.equal(
    requests,
    beforeBackoff,
    "backoff cannot contact upstream again",
  );
  await ready(retry);
  responseMode = "event";
  assert.deepEqual(await run(), {
    claimed: true,
    contract: "emsc",
    state: "succeeded",
  });
  assert.equal((await checkpoint()).consecutive_failures, 0);
  const [eventCount] =
    await db`select count(*)::integer as count from public.earthquakes`;
  assert.equal(
    eventCount.count,
    2,
    "the two producer events near local fixture communes persist",
  );
  await enqueue("duplicate-poll");
  await run();
  assert.equal(
    (await db`select count(*)::integer as count from public.earthquakes`)[0]
      .count,
    2,
  );

  responseMode = "malformed";
  const malformed = await enqueue("malformed", 1);
  const beforeMalformed = await checkpoint();
  assert.deepEqual(await run(), {
    claimed: true,
    contract: "emsc",
    state: "failed",
  });
  assert.equal((await checkpoint()).success, beforeMalformed.success);
  assert.equal(
    (await db`select count(*)::integer as count from public.earthquakes`)[0]
      .count,
    2,
  );
  assert.equal(
    (await db`select state from public.source_jobs where id=${malformed}`)[0]
      .state,
    "failed",
  );

  responseMode = "outage";
  const terminal = await enqueue("retry-exhaustion", 2);
  await run();
  await ready(terminal);
  assert.deepEqual(await run(), {
    claimed: true,
    contract: "emsc",
    state: "failed",
  });
  const beforeTerminal = requests;
  assert.deepEqual(await run(), { claimed: false });
  assert.equal(requests, beforeTerminal, "terminal job cannot restart itself");
  assert.equal(
    (await db`select attempt_count from source_jobs where id=${terminal}`)[0]
      .attempt_count,
    2,
  );

  responseMode = "empty";
  const interrupted = await enqueue("interrupted-worker");
  const first = await claimSourceJob(supabaseAdmin, {
    target: "cloudflare",
    contractKey: "emsc",
    workerId: `${prefix}:old`,
  });
  assert.equal(first?.id, interrupted);
  await db`update public.source_job_leases set leased_at=now()-interval '2 minutes',lease_expires_at=now()-interval '1 second' where job_id=${interrupted}`;
  await db`select private.requeue_expired_source_jobs(now())`;
  await ready(interrupted);
  const replacement = await claimSourceJob(supabaseAdmin, {
    target: "cloudflare",
    contractKey: "emsc",
    workerId: `${prefix}:replacement`,
  });
  assert.equal(replacement?.id, interrupted);
  assert(replacement!.attempt_count > first!.attempt_count);
  await assert.rejects(() =>
    completeSourceJob(supabaseAdmin, first!, `${prefix}:old`, {
      contractKey: "emsc",
      trigger: "manual",
      scheduledFor: first!.scheduled_for,
      startedAt: first!.started_at,
      outcome: "succeeded",
      coverageStatus: "complete",
      retryDisposition: "none",
    }),
  );
  await completeSourceJob(
    supabaseAdmin,
    replacement!,
    `${prefix}:replacement`,
    {
      contractKey: "emsc",
      trigger: "manual",
      scheduledFor: replacement!.scheduled_for,
      startedAt: replacement!.started_at,
      outcome: "succeeded",
      coverageStatus: "complete",
      retryDisposition: "none",
    },
  );
  assert.equal(
    (await db`select state from public.source_jobs where id=${interrupted}`)[0]
      .state,
    "succeeded",
  );
  assert.equal(
    (
      await db`select count(*)::integer as count from public.broadcast_delivery_queue`
    )[0].count,
    0,
  );
  const counts =
    await db`select outcome,count(*)::integer as count from public.source_runs where contract_key='emsc' group by outcome order by outcome`;
  console.log(
    JSON.stringify({
      result: "PASS",
      transportRequests: requests,
      jobs: jobs.length,
      runs: counts,
      scenarios: [
        "real HTTP outage",
        "checkpoint preservation",
        "backoff",
        "recovery",
        "producer deduplication",
        "malformed payload",
        "bounded terminal retry",
        "expired lease",
        "stale worker fencing",
        "zero public delivery",
      ],
    }),
  );
} finally {
  globalThis.fetch = fetchOriginal;
  server.stop(true);
  await db.close();
}
