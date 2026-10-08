# Operational readiness — 8 October 2026

Release under audit: `f9e9b9173ba3ba42abe1ab3f8aae72afdf07d87f` (#195).
Scope: native notification arrival/navigation, source failure/recovery, queue ownership,
restoration, and fresh behavioral QA. Milestone remains open.

Fault injection used the dedicated local database `127.0.0.1:57722`, API
`127.0.0.1:57721`, and app `127.0.0.1:3098`. All local cron jobs were disabled.
Production database access was read-only. No synthetic commune/public alert was sent.
Android testing addressed its emulator token. One private iPhone test addressed the
mirrored owner's account topic; Firebase accepted it, but arrival was not observed.
Credentials and device identifiers remain outside tracked evidence.

## Verified evidence

| Gate                   | Evidence                                                                                                                                                                                                                                              | Remaining                                                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline               | TypeScript; 1,384 unit tests; 1,263 SQL assertions; lint zero errors, 65 existing warnings                                                                                                                                                            | These checks support behavioral evidence only                                                                                                                                                                        |
| Production observation | 08:22 UTC: 18/19 source-health rows healthy, geography delayed. 08:37 UTC: 4,704 successful cron runs in previous 24h, no failed runs; delivery queue 1,132 delivered, no other states; watchdog one issue and one open incident                      | 19:45 UTC follow-up: incident is DGPC processing quarantine; zero pending documents, two quarantined at four attempts; ITA zero pending/quarantined. Review the two documents before any production recovery action. |
| Source transport       | Real EMSC adapter, HTTP fault server, local archive and database; two successful drill runs                                                                                                                                                           | No production outage was injected                                                                                                                                                                                    |
| Delivery ownership     | Existing independent-session delivery, webhook, and personal push concurrency harnesses passed                                                                                                                                                        | Full operator UI pause/retry/recovery journeys                                                                                                                                                                       |
| Restoration            | Fresh database restore: 111 tables, 483 rows; content hashes, RLS policies and table grants matched. Four archived objects exported and restored to isolated storage, SHA-256/byte readback matched. Restored queue claimed and completed a fresh job | Managed backup, provider secrets, full replacement service cutover and measured recovery objectives                                                                                                                  |
| Android                | Current build and unit task passed; Firebase accepted token-addressed foreground test; OS notification state confirmed its QA title                                                                                                                   | Background, tap, offline/restart and denied permission journeys                                                                                                                                                      |
| iPhone                 | Current simulator build passed. Mirroring opened installed app and verified signed-in account. Personal device push switch observed off                                                                                                               | Approval to temporarily enable/restore subscription, then foreground/background/tap/cold start proof                                                                                                                 |
| Exhaustive QA          | Public local source-status UI displayed recovered EMSC as operational and unavailable/stale sources honestly                                                                                                                                          | Two complete clean cycles across current roles and surfaces                                                                                                                                                          |

Source drill covered 503 retry/backoff, retained last-success checkpoint, successful
recovery, duplicate event polling, malformed payload, terminal retry exhaustion,
expired worker lease and rejected stale completion. Two fixture earthquakes remained
after duplicate polling; public delivery queue stayed empty.

The restoration harness compares both databases with the same role and search path.
Early harness failures were comparison/configuration errors (policy qualification,
pg_cron extension ACLs, bigint decoding), not demonstrated application defects.
The first source drill also corrected an assertion after checking the producer fixture
against seeded commune geometry. Only the subsequent successful runs count.

## Reproduce safely

Requires the dedicated migrated local stack, disabled cron, blank Firebase/Telegram
credentials, local service credentials in ignored `.env.local`, Bun and PostgreSQL tools.
Both scripts reject another database/API host, port, or database name before acting. Guard checks verified remote database, wrong local port, remote API, and wrong database name refusal.

```sh
DELIVERY_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:57722/postgres bun --env-file=.env.local scripts/test-operational-recovery.ts
DELIVERY_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:57722/postgres bun --env-file=.env.local scripts/test-operational-restore.ts
DELIVERY_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:57722/postgres bun scripts/test-delivery-concurrency.ts
DELIVERY_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:57722/postgres bun scripts/test-webhook-concurrency.ts
DELIVERY_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:57722/postgres bun scripts/test-alert-push-concurrency.ts
```

Restore snapshots and source bytes remain in ignored `.cache/operational-proof/`;
the restored database has a generated `nadhir_ops_restore_*` name. Cron is omitted
because pg_cron supports one database per cluster. Restore does not activate delivery.
Storage readback uses a temporary private bucket and removes only that drill bucket.

## Runtime interruption and next actions

After the successful restoration, local Auth requests timed out and Docker diagnostic
commands stopped responding. OrbStack still owned the local port listeners. CUA then
reported the Mac locked; this establishes a UI blocker, not the cause of the container
outage. Six-role account seeding failed before an account result was returned.

Unlock the Mac, recover the local stack without changing unrelated containers, and
resume QA. The owner was asked for explicit approval to temporarily enable the iPhone's
personal push switch and restore it to off. Do not send another account-topic test
without that approval. Production fault injection also requires a named source and
bounded maintenance window. Operational drills do not constitute complete QA cycles.

Evidence logs: `/tmp/nadhir-operational-{baseline,db-baseline,lint,android-build,ios-build,restore}.log`.
UI approval evidence: `/tmp/nadhir-operational-evidence/iphone-device-push-off.png`.
