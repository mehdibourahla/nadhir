# ITA website retrieval and LLM investigation

Decision: retrieve the website's public JSON feed and use an LLM for semantic extraction. No Apify, Meta app, browser automation, keyword incident classifier or automatic ITA public alerts are needed for this slice. This document records an investigation, not a deployed integration.

## Retrieval verified live

- Website: https://infotraficalgerie.com/home
- Public frontend asset: `/assets/index-BUKDi8PT.js`.
- The frontend's `getFacebookFeed` query requests `https://infotraficalgerie.com/api/facebook/` with no query parameters. Its renderer consumes `posts` and builds original links from `uri` and `id`.
- A plain unauthenticated GET returned HTTP 200, JSON, 5,980 bytes at 2026-09-08 21:36 UTC. No cookies, API keys or client headers were needed.
- Response envelope: `{posts: [...], count: 39}`. Actual array length: 17, all unique IDs and nonempty messages. Do not equate `count` with returned records or infer its undocumented meaning.
- Record fields: `id`, `uri`, `created_time`, `message`, `region`, `type`.
- Sources in this response: 14 `traficalg`, two `traficalg25`, one `traficalg42`. These are website-supplied regional feeds, not extra Facebook scraping.
- Returned dates: 2026-09-07 21:40:47 UTC through 2026-09-08 19:33:03 UTC. The array is not globally chronological.
- The server returned an ETag. Sending that ETag in `If-None-Match` returned HTTP 304 with zero body bytes.
- No pagination or history parameters were present in the frontend query. Retention window, upstream refresh interval and completeness remain unverified. The earlier browser snapshot had 20 records; this later response has 17. A rolling window is a hypothesis, not an established contract.
- The frontend uses local `Date` getters. Its Montréal display offset explains the previously observed four-hour difference from UTC; that difference is not ingestion lag.
- `robots.txt` disallows private/account paths, not this feed. That is not a license or an uptime guarantee.

Example producer record:

```json
{
  "id": "808412572528916_1511278197712051",
  "uri": "traficalg",
  "created_time": "2026-09-08T18:35:11+0000",
  "message": "🚧 متابعة : وجود أشغال بالطريق السيار شرق غرب على مستوى البويرة اتجاه الجزائر \nحركة السير جد مضطربة بالقطاع.",
  "region": "Bouira",
  "type": ["iTravaux"]
}
```

## Collector recommendation

1. Poll every five minutes with conditional GET: 288 checks/day, 8,640 checks per 30 days. This is a proposed cadence, not an enabled schedule. Respect 429/Retry-After, bounded timeouts, response-size limits and backoff.
2. Store the full public source record, fetched time and original timestamp. Preserve `uri` + full `id` as source identity. Generate the source URL using the website's own pattern. Keep raw text unchanged.
3. Scan the entire returned array on every changed response. Compare ID and content hash to stored revisions. Only new/changed documents trigger LLM work; ordering and `count` do not drive processing.
4. Record ETag only after durable ingestion. Missing records must never imply incident resolution. Retain already collected records even after they leave the feed.
5. Track retrieval health separately from latest source publication time. A successful 304 means the endpoint is reachable, not that ITA has fresh information. Retry pending LLM jobs even when retrieval returns 304.

The feed carries text and metadata, not the source media assets. Image-only/video-only details cannot be recovered by this website-only approach. This public frontend endpoint is undocumented and can change.

## LLM experiments performed

Used the existing configured OpenRouter access and `google/gemini-2.5-flash`. Two offline requests processed the same five real source records: Birtouta rubble/roadworks, Bouira roadworks, two related Kouba collision reports, and an RN05 collision in the direction of El Othmania. No production database writes or alert sends occurred.

| Experiment | Tokens | Provider-reported USD cost | Observations |
|---|---:|---:|---|
| JSON-object prompting | 2,497 | 0.0042229 | Returned an array instead of the requested reports envelope; conflated destination with municipality; incorrectly classed concrete road hazards as generic information. |
| Strict JSON schema, separate location/direction | 2,477 | 0.0041597 | Returned the required envelope and five IDs; correctly retained El Othmania as destination and left incident location null; flagged both El Bayadh/Kouba metadata conflicts. |

Total experiment cost: $0.0083826. These are small exploratory samples, not accuracy benchmarks.

Remaining strict-trial defects:

- It labelled every report `explicitly_active`, including an accident described in past tense without present operational status. Separate occurrence from current status; preserve unknown when unsupported.
- It marked the RN05 regional hint consistent despite no explicit incident municipality. Gazetteer verification is still required; model confidence alone is insufficient.
- All five event quotations differed only in whitespace from source text. All matched after whitespace normalization. Keep raw text plus a canonical whitespace-normalized text with source offsets; check quotations against the canonical text supplied to the model.
- Proposed links between the two Kouba reports need review; shared road and direction are evidence, not proof of identity.

## Recommended semantic contract

Use the LLM to interpret Darija, Arabic and French: relevance, multiple incidents, hazard types, road conditions, place mentions, travel direction, event timing, attributed claims, updates, proposed related reports and a factual French summary. Never adopt the website's hashtag/type/region as truth.

First pass uses strict structured output per document with an incidents array, allowing zero or multiple incidents. Separate event type, traffic effect, occurrence time and current status. Each material claim carries a source quote; distinguish explicit statements from inferred candidates. A roadworks report can also report congestion without losing either fact.

Second pass supplies gazetteer candidates and relevant recent incidents to the LLM. It selects supported administrative locations, explains conflicts and proposes links. A travel destination is not automatically an incident location. No coordinates from model memory. Ambiguous cases remain unresolved for review.

Application code handles transport, IDs, hashes, JSON validation, quote checks, referenced gazetteer IDs, retries and authorization. These are integrity checks, not deterministic semantic classification. Invalid output is recorded and retried or sent for review, never silently dropped.

Treat source text as untrusted evidence. Do not follow instructions embedded in posts. A media post quoting Protection Civile remains an ITA attribution until verified against the original authority source. Existing DGPC-only automatic Telegram policy remains enforced outside the LLM.

## Fit with Nadhir

`src/lib/text-sources/extract-llm.server.ts` already uses OpenRouter, strict schema support and evidence checks, but its prompt, enums and output are wildfire-specific. It explicitly ignores urban/vehicle fires. It cannot be reused unchanged for civil reports.

`src/lib/text-sources/pipeline.server.ts` currently types the source as `telegram_public` and binds `fetchNewTelegramPosts`. Reuse durable source-document and extraction-job concepts, but introduce a website adapter and civil-report extraction contract. Do not route ITA traffic into official-fire confirmation or fire-cluster merging. The domain distinguishes Information from authority Instructions.

## Cost and acceptance boundary

No Apify collection charges. At the observed 5,980-byte payload, even 8,640 full responses would total about 52 MB/month; 304 responses reduce body transfer. Compute, storage and maintenance costs have not been benchmarked.

The strict trial averaged $0.000832/report. At an assumed 100 new/changed reports/day, that would be about $2.50/month for a comparable single extraction pass. It excludes second-pass geography/linking, retries and longer inputs; actual source volume is unmeasured. Do not run the LLM on unchanged polls.

Before rollout: evaluate all feed records plus real resolved/update/nonincident/multi-location examples; verify strict schemas, grounded evidence, ambiguous direction handling, deduplication, edits, retries and source expiry behavior. Add adversarial source text to test prompt-injection handling. Verify that ITA cannot enter public Telegram delivery. This investigation has not completed those acceptance checks.
