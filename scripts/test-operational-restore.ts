import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { SQL } from "bun";
import { createClient } from "@supabase/supabase-js";

const source = new URL(process.env["DELIVERY_TEST_DATABASE_URL"] ?? "");
assert.equal(source.hostname, "127.0.0.1");
assert.equal(
  source.port,
  "57722",
  "requires the dedicated operational drill database",
);
assert.equal(source.pathname, "/postgres");
source.username = "supabase_admin";
const api = new URL(process.env["SUPABASE_URL"] ?? "");
assert.equal(api.hostname, "127.0.0.1");
assert.equal(api.port, "57721");
assert(!process.env["FIREBASE_SERVICE_ACCOUNT"]);
assert(!process.env["TELEGRAM_BOT_TOKEN"]);
const storage = createClient(
  api.toString(),
  process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "",
);
const db = new SQL({ url: source.toString(), max: 1 });
const restoredName = `nadhir_ops_restore_${crypto.randomUUID().replaceAll("-", "")}`;
const restoredUrl = new URL(source);
restoredUrl.username = "supabase_admin";
restoredUrl.pathname = `/${restoredName}`;
const restored = new SQL({ url: restoredUrl.toString(), max: 1 });
const directory = new URL(
  `../.cache/operational-proof/${restoredName}/`,
  import.meta.url,
);
await mkdir(directory, { recursive: true, mode: 0o700 });

async function command(args: string[]) {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  assert.equal(code, 0, `${args[0]} failed: ${error}`);
  return output;
}

const identifier = (value: string) => `"${value.replaceAll('"', '""')}"`;
async function fingerprint(client: SQL, schema: string, table: string) {
  const [row] = await client.unsafe(`select count(*)::integer as rows,
    md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by to_jsonb(t)::text),'')) as digest
    from ${identifier(schema)}.${identifier(table)} t`);
  return row;
}

try {
  assert.equal(
    (await db`select count(*)::integer as active from cron.job where active`)[0]
      .active,
    0,
  );
  const archive = `${directory.pathname}database.dump`;
  await command([
    "pg_dump",
    source.toString(),
    "--format=custom",
    "--exclude-schema=cron",
    `--file=${archive}`,
  ]);
  const contents = await command(["pg_restore", "--list", archive]);
  // pg_cron can be installed in only one database; its extension ACLs survive --exclude-schema.
  const entries = contents
    .split("\n")
    .filter(
      (line) =>
        !(
          /\bEXTENSION\b.*\bpg_cron\b/.test(line) ||
          /\bSCHEMA cron\b/.test(line) ||
          /\bACL cron\b/.test(line)
        ),
    );
  const toc = `${directory.pathname}restore.list`;
  await Bun.write(toc, entries.join("\n"));
  const admin = new SQL({
    url: restoredUrl.toString().replace(`/${restoredName}`, "/postgres"),
    max: 1,
  });
  try {
    await admin.unsafe(
      `create database ${identifier(restoredName)} owner postgres`,
    );
  } finally {
    await admin.close();
  }
  await command([
    "pg_restore",
    `--dbname=${restoredUrl}`,
    `--use-list=${toc}`,
    "--exit-on-error",
    archive,
  ]);
  await db`set search_path = pg_catalog, public`;
  await restored`set search_path = pg_catalog, public`;

  const tables = await db`select schemaname,tablename from pg_tables
    where schemaname in ('public','private','auth','storage') order by schemaname,tablename`;
  let rows = 0;
  for (const { schemaname, tablename } of tables) {
    const original = await fingerprint(db, schemaname, tablename);
    assert.deepEqual(
      await fingerprint(restored, schemaname, tablename),
      original,
      `${schemaname}.${tablename} restore differs`,
    );
    rows += original.rows;
  }
  const policies = (
    client: SQL,
  ) => client`select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
    from pg_policies where schemaname in ('public','private','auth','storage') order by schemaname,tablename,policyname`;
  assert.deepEqual(await policies(restored), await policies(db));
  const grants = (
    client: SQL,
  ) => client`select table_schema,table_name,grantee,privilege_type,is_grantable
    from information_schema.role_table_grants where table_schema in ('public','private','auth','storage')
    order by table_schema,table_name,grantee,privilege_type,is_grantable`;
  assert.deepEqual(await grants(restored), await grants(db));
  const state =
    await restored`select count(*)::integer as count from public.source_jobs where state='succeeded'`;
  assert(
    state[0].count > 0,
    "restored evidence includes completed recovery jobs",
  );
  assert.equal(
    (
      await restored`select count(*)::integer as count from public.broadcast_delivery_queue`
    )[0].count,
    0,
  );
  const objects =
    await restored`select distinct storage_path,sha256,byte_length::integer as byte_length from public.source_captures where storage_path is not null`;
  assert(objects.length > 0, "restore must contain archived evidence");
  const bucket = `restore-drill-${crypto.randomUUID()}`;
  const created = await storage.storage.createBucket(bucket, { public: false });
  assert.ifError(created.error);
  const paths: string[] = [];
  try {
    for (const object of objects) {
      const downloaded = await storage.storage
        .from("source-archive")
        .download(object.storage_path);
      assert.ifError(downloaded.error);
      assert(downloaded.data);
      const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
      assert.equal(bytes.length, object.byte_length);
      assert.equal(
        new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
        object.sha256,
      );
      const file = `${directory.pathname}${object.sha256}.bin`;
      await Bun.write(file, bytes);
      const uploaded = await storage.storage
        .from(bucket)
        .upload(object.storage_path, Bun.file(file));
      assert.ifError(uploaded.error);
      paths.push(object.storage_path);
      const readback = await storage.storage
        .from(bucket)
        .download(object.storage_path);
      assert.ifError(readback.error);
      assert(readback.data);
      assert.deepEqual(
        new Uint8Array(await readback.data.arrayBuffer()),
        bytes,
      );
    }
  } finally {
    if (paths.length)
      assert.ifError((await storage.storage.from(bucket).remove(paths)).error);
    assert.ifError((await storage.storage.deleteBucket(bucket)).error);
  }
  const resumedJob = crypto.randomUUID();
  await restored`insert into public.source_jobs(id,contract_key,contract_version,trigger_kind,idempotency_key,
    scheduled_for,data_from,data_through,execution_target,max_attempts,retry_base_seconds,retry_until)
    values(${resumedJob},'emsc',1,'manual',${`restore-drill:${resumedJob}`},now(),now()-interval '5 minutes',now(),
    'cloudflare',3,1,now()+interval '1 hour')`;
  const [claimed] =
    await restored`select * from public.claim_source_job('restore-drill','cloudflare','emsc',now())`;
  assert.equal(claimed.id, resumedJob);
  const [completed] = await restored`select * from public.complete_source_job(
    _job_id => ${resumedJob}::uuid, _worker_id => 'restore-drill', _attempt => ${claimed.attempt_count},
    _finished_at => now(), _outcome => 'succeeded', _upstream_published_at => null,
    _data_from => ${claimed.data_from}::timestamptz, _data_through => ${claimed.data_through}::timestamptz,
    _validated_at => now(), _published_at => now(), _records_seen => 0, _records_inserted => 0,
    _records_updated => 0, _records_rejected => 0, _records_expected => null,
    _coverage_status => 'complete', _quality_checks => '{}'::jsonb, _public_reason_code => null,
    _private_diagnostic => null, _retryable => false)`;
  assert.equal(completed.state, "succeeded");
  console.log(
    JSON.stringify({
      result: "PASS",
      database: restoredName,
      tables: tables.length,
      rows,
      storageObjects: objects.length,
      checked: [
        "row counts and content hashes",
        "RLS policies",
        "table grants",
        "source recovery evidence",
        "archived bytes restored into an isolated bucket",
        "queue claim and completion after restore",
        "no pending public delivery",
      ],
      limitations: [
        "local database snapshot; not the managed provider backup",
        "pg_cron disabled/omitted",
        "provider secrets and full replacement service cutover not exercised",
      ],
    }),
  );
} finally {
  await Promise.all([db.close(), restored.close()]);
}
