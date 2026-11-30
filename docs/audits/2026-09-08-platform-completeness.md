# Platform completeness check — 2026-09-08

Baseline: production commit `2483e3b4bee5d5ccfc611b9675339caaee97b519` (PR #125).
Production observations collected approximately 19:56–20:04 UTC. This is an evidence-based
completeness assessment, not a penetration test or certification of emergency readiness.

## Verdict

The core data platform and administration tools are live. Personal alert delivery, offline
preparation, mobile performance and several user-facing promises remain incomplete.
Finish those existing journeys before expanding the source catalogue. A single percentage
would obscure the difference between working ingestion and an unfinished delivery channel.

## Coverage by audience

| Audience / capability | Assessment | Evidence and limits |
| --- | --- | --- |
| Public: live fires, history, status, forecasts | Live, with performance work | Public routes and APIs returned HTTP 200. Live forecast search for Béjaïa selected the commune and rendered six days. Forecast HTML is unusually large. |
| Data operations: ingestion and daily risk | Healthy at observation | All 14 source-health rows healthy. Complete 2026-09-08 publication: 9,216 records, matching 1,536 communes × six horizons. Today's forecast rows have percentiles. |
| Account holders: registration, zones and alert feed | Implemented; delivery incomplete | 31 accounts, 17 email-confirmed, 20 zones. Authentication email receipt confirmed by owner. Current SMTP capacity and Auth anti-abuse configuration were not reverified. |
| Accountless subscribers: broadcast push | Transport verified; real fan-out evidence pending | Owner confirmed iPhone private FCM test receipt. This proves device transport, not commune-topic targeting, unsubscribe or a real queued broadcast. No destination receipt rows exist at audit time. |
| Telegram | Policy deployed; private transport verified | Public delivery accepts only official CAP with `source_key=dgpc_telegram`. Owner confirmed private bot receipt. No new public broadcast was sent during this audit. |
| Admins/operators | Shipped and tested | Admin navigation, role-scoped tools, source/delivery pause, incident acknowledgement, replay and audit. Same-session local browser checks exercised navigation, permissions and pause/resume; no production source was paused. |
| Contributors/moderators | Implemented, limited field evidence | Report, idea, translation and moderation code exists. Live contribution page renders. Production has zero citizen reports and 0/2,068 field-verified open areas. No submission/moderation transaction was created in production. |
| Survival/offline users | Partial | Live entry works without location and exposes emergency numbers. Offline preparation does not yet meet the domain contract. SOS is intentionally local-only; no rescue inbox or staffed dispatch is promised. |
| Developers/integrators | Public reads live; webhook delivery incomplete | Fires, risk, stats and status API probes succeed. Signed webhooks exist, but failed deliveries have no retry consumer. Production has zero configured endpoints. |
| Languages | Three selectable; fourth held for review | Arabic/French/English selectable. Kabyle strings exist but are deliberately excluded from pickers pending speaker review. |

## Findings and next priorities

### P1 — Complete personal alert delivery and preference behavior

- Settings exposes Email, but zone evaluation writes alert rows and calls webhooks only.
  No zone-email/SMS sender exists. The successful authentication email does not close this gap.
  Evidence: `src/routes/_authenticated/settings.tsx:160`, `src/lib/alerts-engine.server.ts:595`.
- `AlertNotifier` checks browser permission, not the saved `alert_push` preference. Turning
  the setting off does not gate its notification callback. Its effect only depends on the
  query client and reads the user once, so sign-in after an anonymous mount does not establish
  a new subscription without a remount. These are code-confirmed paths, not a new live send test.
  Evidence: `src/components/AlertNotifier.tsx:16`, `:38`, `:60`.
- Acceptance: explicit channel capabilities; preferences enforced; sign-in/sign-out/account
  changes reflected; private end-to-end zone delivery test; sender/queue selected before claiming email delivery.

### P1 — Prepare Survival Mode before connectivity is lost

- The domain defines a pack fetched when a zone is set, including map tiles. The only pack
  writer is reached inside Survival Mode and depends on position and fetched data.
  `SurvivalPack` has no map tiles; the service worker caches only previously visited survival
  navigation and fetched assets. A first offline visit is therefore not guaranteed to work.
  Evidence: `CONTEXT.md` Survival Pack, `src/routes/survival/index.tsx:98`,
  `src/lib/survival-pack.ts:3`, `public/sw.js:41`.
- Acceptance: prepare/cache from normal setup, explicit readiness/failure state, and an actual
  offline cold-navigation test covering guidance, position, areas and each survival subroute.
  No live offline/browser network override was performed in this audit.

### P1 — Reduce initial page payloads for mobile

- Production decoded forecast HTML measured 12,336,937 bytes; the homepage probe returned
  approximately 5.81 million text characters.
  A separate compressed forecast request transferred 1,297,373 bytes and took 10.75 seconds
  from this machine. The first automated browser navigation timed out; the page later rendered
  and search worked. This is a sample, not a Core Web Vitals benchmark or proven timeout cause.
- The forecast loader requests all forecast rows and administrative units. Investigate the
  serialized data and geometry before choosing pagination, projection or deferred loading.
  Evidence: `src/routes/forecast.tsx:30`, `src/lib/nadhir.ts:634`.
- Acceptance: measured payload/latency budgets and an iPhone-sized slow-network journey.

### P2 — Correct public claims and complete account lifecycle

- Live Contribute showed “95 alerts delivered,” but `readDeficits` counts all `alerts` rows,
  not delivery evidence. Its static “No channel carries them” copy is also obsolete.
  Evidence: `src/lib/contribute.server.ts:56`, `src/i18n/locales/en.ts:675`.
- Privacy says users can delete their data from Settings; Settings exposes save/sign-out,
  and no self-service account-deletion implementation was found. Individual alert/zone deletion
  exists. Complete the promised account flow or correct the promise.
  Evidence: `src/i18n/locales/en.ts:959`, `:965`, `src/routes/_authenticated/settings.tsx`.
- Public open-area cards always say unverified, even though admins can record verification.
  No current verified row is mislabelled (verified count is zero), but the action-to-public-display
  path is incomplete. Verification must never imply that an area is safe.
  Evidence: `src/routes/survival/areas.tsx:85`, `src/lib/admin-places.ts:15`.

### P2 — Finish reliability evidence and zone-webhook retries

- Zone webhooks are attempted once after alert insertion; later deduplicated evaluations
  do not retry them. Endpoint-read and receipt-write errors are not checked consistently.
  Evidence: `src/lib/webhooks.server.ts:267`, `src/lib/alerts-engine.server.ts:595`.
- Broadcast queues are live and empty, both channels enabled, no open operational incidents.
  Their retry/concurrency tests pass; a real destination receipt through these queues is still
  missing. Do not equate the successful private tests with that separate acceptance criterion.
- Source/provider failure, recovery and backup-restore drills remain unverified in production.
  Run scoped rehearsals without broadcasting synthetic emergencies to public subscribers.

### P2 — Security and operational hardening

- Fresh `bun audit --json` reports two high-severity advisories: `brace-expansion` and
  `js-yaml`. Dependency paths were inspected; production bundle reachability was not established.
  This replaces the stale five-entry inventory, not a claim of an exploitable production defect.
- Supabase reports leaked-password protection disabled. Current SMTP quota, CAPTCHA and
  minimum-password settings remain unverified; do not repeat the old 2/hour and 6-character
  figures as current configuration.
- Every public base table has RLS enabled. Advisor flags for definer functions/views require
  contextual review: the hazard and published-idea views deliberately expose filtered public
  projections, and admin RPCs perform role checks. The advisor count is not an exploit count.
  [Password protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- Reports have a database-enforced three-per-24-hour limit; EXIF removal remains browser-side.
  CAPTCHA, server-side image sanitation and malicious-upload handling remain hardening work.

### Later — Scientific/field completeness and expansion

Climatology contains 328,704 rows across all 1,536 communes (April–October calendar coverage).
Coverage does not establish calibration quality or field accuracy. Land cover is populated;
field verification, scientific provenance review, human-reviewed Kabyle and recorded guidance
remain. Ensemble weather is an operator preview, not calibrated probabilistic risk.
Burned-area polygons, fuel condition, lightning and smoke transport remain separate source
projects; evacuation routing/refuges require the domain's institutional and scientific gates.

## Verification and bookkeeping

- [Production CI](https://github.com/mehdibourahla/fire-watcher-pro/actions/runs/34271218333)
  passed for the audited commit: 718 application tests, 586 SQL assertions, type/lint/build
  and delivery-concurrency gates. Those release results were inspected rather than rerunning
  the unchanged full suite during this read-only audit.
- Sixteen public page/API GET probes returned 200. HTTP success is not full journey validation.
- Live browser checks: forecast render and commune search, Survival entry without location,
  contribution counters. Earlier same-session local checks cover admin navigation/control transitions.
- Production read-only queries verified health, publication, queues, incidents, RLS and coverage.
  The SQL connector cannot execute a helper used by `source_health`; its access error was
  isolated to the connector role. Service-role reads and the public status API both succeeded.
- Hourly retention cron is enabled and both #125 migrations are installed. This verifies
  scheduling, not the first retention execution or production-scale performance.
- Open PRs: #123 Wrangler patch, #3 Vitest major, #31 superseded feature bundle. Their open
  state is bookkeeping, not evidence that their entire content is a missing platform feature.
- `GAPS.md`, `roadmap.md` and `docs/source-operations.md` still contain pre-deployment and
  pre-receipt wording. #120–#125 deployment and the owner's iPhone receipt close those specific
  items. This report reconciles status without silently rewriting historical observations.

No production records, settings, subscriptions or public messages were changed by this audit.
Only this report was added locally; no application fix or new deployment is included.
