# Tariki: Gendarmerie road information as an official text source

Read the Gendarmerie Nationale's road-information page (`facebook.com/tariki.GN`) and turn the
dangers it reports into Official Incidents. Measurements of 2026-10-02 decided the design.

## What the measurements showed

- ITA covers the centre: of 147 Civil Publications since 2026-09-18, 82% are in Algiers, Tipaza,
  Boumerdès, Bouira, Blida and Médéa; 38 wilayas have none. Its Facebook bridge does not change that.
- Tariki, 2026-09-25 to 10-02: 44 posts, 12 actionable, 8 wilayas, mostly the south and interior
  (Illizi, Tamanrasset, Laghouat, El M'Ghair, Aïn Témouchent). The rest is prevention, radio
  appearances, greetings and advice. Posts follow a fixed shape: `[#ولاية] #تنبيه`, road number,
  commune, cause.
- Waze carries almost nothing in Algeria (one snapshot, 14:20 local: 22 Algerian records, no
  accident, no closure). TomTom and HERE have no traffic incidents for Algeria.
- Prompt test on the 44 posts: `google/gemini-2.5-flash` drops letter dots and garbles Arabic in
  its evidence, loops on tatweel, and keeps works as hazards. `google/gemini-2.5-pro` returned the
  5 dangers (RN1 and RN22 and wilaya road 112 closed, RN3 flooding, RN3 collapsed edge), no false
  positive, no rejected evidence; two transient non-JSON replies across runs.

## Decisions

- Dangers only (owner, 2026-10-02): a road closed whatever the cause, a road made difficult by its
  condition (flooding, collapse, snow, rockfall), flooding, collapses. Works, exceptional loads
  and convoys on a road that stays open are ignored. A road closed to heavy trucks only is not a
  closure.
- Tariki is an official source: its dangers are Official Incidents (`official_incidents`,
  `kind` road/flood/structure/storm/other), never Civil Publications. Tariki never confirms a fire.
- Rejected: the ITA path (Civil Publications are media items, `source_name` is ITA-only); a
  dedicated Tariki pipeline (duplicates the official one); Waze scrapers (no data, terms).

## Collector

- Contract `tariki_facebook`: family `official_text`, criticality `supporting`, cadence 60 min,
  overlap 10 min, warning 3 h, stale 6 h, execution target `cloudflare`, `replay_capability` `none`.
- `text_sources` row: key `tariki_facebook`, kind `facebook` (new), url
  `https://www.facebook.com/tariki.GN`, `authority_tier` `national`, label
  `Gendarmerie Nationale (Tariki)`, language `ar`, template null.
- Fetch: a new Apify task on `apify/facebook-posts-scraper` (actor `KoJrdxJCTtpon81KY`), task id
  in the worker secret `APIFY_TARIKI_TASK_ID`, token `APIFY_TOKEN`. Same call shape, caps and
  failure mapping as `ita_facebook` (`run-sync-get-dataset-items`, `maxTotalChargeUsd`, a capped
  account's 403 is `upstream_unreachable`). Lookback = minutes since `data_from` + 5, clamped to
  60–180; `resultsLimit` 20; a full page or a capped lookback is `partial`.
- Each post becomes a `source_documents` row: external id = `postId`, url = post url, published
  at = `time`, body = `text` unchanged. Posts without text are skipped.

## Extraction

- Every Tariki document goes to the situation reader, never to the fire extractor.
- The reader prompt names its source (`readSituation(post, deps, source)`); the DGPC default keeps
  its sentence. The `road` hazard definition carries the dangers-only rule.
- Tatweel (U+0640) is removed from the text sent to the model. The verbatim-evidence check
  compares after removing tatweel, `#`, `_` and emoji on both sides; words and order must match.
- Tariki reads with `google/gemini-2.5-pro`; DGPC keeps the default model.
- A failed or non-JSON read records an extraction failure and the document is retried by the
  existing retry path.

## Attribution

Official Incidents carry their source's label to every surface. Today "Protection Civile" is
hard-coded in: the zone alert titles and bodies (`src/lib/zone-hazard-alerts.ts`, 4 locales), the
official incident detail ("Relayed from Protection Civile"), and the notification setting
"Official warnings (Protection Civile)". These take the label of the text source behind the
incident. "Confirmed by Protection Civile" stays: only DGPC confirms fires.

## Budget

About $6/month at 60 min on top of ITA's ~$19; the owner raises the Apify hard limit to $30.

## Tests

- Fixtures cut from the 2026-10-02 pull (`src/lib/__tests__/fixtures/tariki-posts.json`): RN1
  closure, RN3 collapsed edge, RN3 flooding, motorway works, a greeting, a trucks-only closure.
- Unit: Apify item → document mapping; lookback clamp; capped 403; the evidence comparison
  (hashtags, emoji, tatweel) accepts a faithful quote and rejects a garbled one.
- pgTAP: the source and contract register; a Tariki road mention becomes an Official Incident that
  never confirms a fire.
- Attribution: a Tariki incident's zone alert and detail name the Gendarmerie; a DGPC one still
  names Protection Civile.

## Out of scope

Works and convoys; comments; Graph API (with Meta PPCA, as for ITA).
