import assert from "node:assert/strict";
import { SQL } from "bun";

const target = new URL(
  process.env["DELIVERY_TEST_DATABASE_URL"] ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
  "local database required",
);
const options = {
  hostname: target.hostname,
  port: Number(target.port),
  username: target.username,
  password: target.password,
  database: target.pathname.slice(1),
  max: 1,
  tls: false,
};
const control = new SQL(options),
  first = new SQL(options),
  second = new SQL(options);
const capId = `concurrency-${crypto.randomUUID()}`;
const locked = Promise.withResolvers<void>(),
  release = Promise.withResolvers<void>();
const work: Promise<unknown>[] = [];
const [saved] =
  await control`select accepted_through, empty_since, empty_seen_at from onm_feed_state`;
try {
  for (const db of [control, first, second])
    await db`set statement_timeout='8s'`;
  await control`insert into onm_vigilance(cap_id,title,event,severity,urgency,certainty,onset,expires,sent,area_desc)
    values(${capId},'Rain','Rain','Severe','Immediate','Observed',now(),now()+interval '6 hours',now()-interval '3 hours','A')`;
  // A streak already 20 minutes old: the next empty feed alone would retire the warning.
  await control`update onm_feed_state set accepted_through = now()-interval '2 hours', empty_since = now()-interval '2 hours', empty_seen_at = clock_timestamp()-interval '20 minutes'`;

  const listing = first.begin(async (tx) => {
    await tx`select supersede_onm_absent(array[${capId}]::text[], now()-interval '1 hour')`;
    locked.resolve();
    await release.promise;
  });
  work.push(listing);
  await locked.promise;
  const [session] = await second`select pg_backend_pid() as pid`;
  const staleEmpty =
    second`select supersede_onm_absent(array[]::text[], now()-interval '90 minutes') as stamped`.execute();
  work.push(staleEmpty);
  let waiting = false;
  for (let i = 0; i < 100; i++) {
    const [state] =
      await control`select wait_event_type from pg_stat_activity where pid=${session.pid}`;
    if (state?.wait_event_type === "Lock") {
      waiting = true;
      break;
    }
    await Bun.sleep(20);
  }
  assert(waiting, "the empty pass must wait on the feed-state row");
  release.resolve();
  await listing;
  const [result] = await staleEmpty;
  assert.equal(result.stamped, 0);
  const [row] =
    await control`select superseded_at from onm_vigilance where cap_id=${capId}`;
  assert.equal(row.superseded_at, null);
  const [feed] =
    await control`select accepted_through > now()-interval '75 minutes' as kept, empty_since from onm_feed_state`;
  assert.equal(
    feed.kept,
    true,
    "the overtaken empty pass moved the watermark back",
  );
  assert.equal(feed.empty_since, null);
  console.log(
    "ONM concurrent supersession: an empty pass overtaken by a newer listing retires nothing",
  );
} finally {
  release.resolve();
  await Promise.allSettled(work);
  await control`delete from onm_vigilance where cap_id=${capId}`;
  await control`update onm_feed_state set accepted_through=${saved.accepted_through}, empty_since=${saved.empty_since}, empty_seen_at=${saved.empty_seen_at}`;
  await Promise.all([control.close(), first.close(), second.close()]);
}
