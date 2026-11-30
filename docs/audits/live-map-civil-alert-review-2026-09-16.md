# Live map: civil-alert UI/UX review

Reviewed production at https://nadhir.app against deployed commit `d4c7f56`. This is an audit and proposed direction, not an implementation. Live numbers are observations at review time, not continuing claims about source health.

## Verdict

The map remains a fire-monitoring interface inside broader civil-alert branding. Its strongest capabilities are provenance in official incident details, multilingual layout, familiar navigation and explicit stale-data copy. The primary experience does not yet answer: what affects my area, how trustworthy/current is it, and what can I do next?

Audiences: citizens checking an area; subscribers tracking chosen areas; people facing immediate danger; analysts/operators inspecting evidence. The citizen journey should lead. Technical layers remain available through progressive disclosure.

## Evidence and coverage

- Production desktop, 1440×1000; mobile viewport, 390×844; signed-in and fresh anonymous contexts.
- English and Arabic/RTL; first-visit subscription invitation; layers; grouped list; search; incident selection; Escape dismissal; focus position; public metadata.
- Source review of `src/routes/index.tsx`, `FireMap.tsx`, `map-layers.ts`, `LayerToggle.tsx`, `DetailSheet.tsx`, `BroadcastBanner.tsx`, `OfficialIncidentDetail.tsx`, `HazardReportDetail.tsx`, query definitions and canonical `CONTEXT.md` at the deployed commit.
- No public reports, subscriptions, notifications or account changes submitted.
- Not a physical iPhone/Safari test, full screen-reader audit, contrast certification, or measured network/performance audit. Offline and active official-warning scenarios need controlled fixtures; their recommendations below are acceptance requirements, not claimed production reproductions.

Screenshots in the repository's `.playwright-mcp/`: `map-review-desktop.png`, `map-review-mobile.png`, `map-review-new-visitor-ar.png`, `map-review-ar-layers.png`.

## Findings

### P1 — Conflicting counts and urgency

Observed: “0 / No active fires,” grouped entries labelled “fires,” and prominent red map clusters including 54 and 15. The opened entry was “Likely contained,” with its last satellite pass nine hours old.

Code: the headline counts `state === active`; the sidebar includes `active`, `unconfirmed`, `contained_guess`; the map receives every non-false-positive cluster in the last 72 hours. Cluster bubbles use a fixed red color and count all supplied points. Candidate filtering occurs after clustering. The selected detail is looked up only in the sidebar's live subset, even though the map accepts selection from its broader dataset.

Change: one explicit state/time filter must govern map, list and counts. Separate current incidents, uncertain observations and ended events. Aggregate numbers mean records, not severity; reserve emergency emphasis for qualifying urgent information. Do not imply containment from satellite silence without explaining uncertainty.

Acceptance: the same filter produces the same record set on both surfaces; every selectable marker has an accessible detail; a zero count under degraded coverage never implies an all-clear.

### P1 — Multi-hazard direction is absent from the main structure

Observed: national FWI dominates the summary; the list, search, emergency entry and layers remain fire-oriented. Page title still says “Live wildfire map for Algeria.”

Code: the map consumes fire clusters, official fire incidents and citizen hazard reports. ITA is exposed through admin reports, not this citizen map. Open-Meteo rain/thunderstorm evidence is not part of this map composition. ONM/authority broadcasts can appear in a separate subscription-dependent banner, which is not a general warning layer.

Change: make the selected area's situation the primary object. Offer hazard filters for available, supported categories: fires, weather, road disruption and other official civil warnings. Missing-person/public-safety categories require an authorized source and workflow before release. Do not present unsupported categories as operational coverage.

Acceptance: a visitor can find official warnings for an area without first enabling push; absent coverage is distinguishable from no current warning.

### P1 — No general place-finding journey

Observed: searching “Alger” produced “No commune matches that search,” while the map remained unchanged. The control actually searches fire records, not the commune catalog. No user-facing locate/recenter control was present.

Change: persistent commune/wilaya search, optional “Use my location,” saved places and “Search this area” after panning. Request location only on explicit use; provide manual selection when denied. Show distance only when grounded in a chosen or known location.

Acceptance: an area with no incident can still be found, inspected and followed. Searching and panning have clear, predictable effects on the map and list.

### P1 — Collection limits are too far from the safety claim

Observed: stale FWI is explicitly labelled, which is good, but a generic red degraded-source banner appears after the summary and below the initial mobile viewport. It does not identify which hazard or source is affected. “No active fires” remains unqualified at its point of display.

Change: compact freshness/coverage status beside the area summary and each affected card. Distinguish source fetched time, event observation time and warning validity. Link to source status. Use amber for limited coverage and reserve emergency red for urgent events.

Acceptance: “No current reports in available sources” is distinct from “Data unavailable”; a recent fetch of an old post never becomes a fresh event.

### P1 — “Live” lacks an explicit refresh contract

Code: the map updates its local clock every minute, but the mapped queries have no polling interval or realtime subscription in this flow. Global `staleTime: 30_000` marks data stale; it does not itself fetch new data while the tab stays open.

Change: visible last update, bounded refresh while visible, reconnect behavior and manual refresh. Retain dated information during failures and show the failure alongside it. Do not animate old evidence to suggest new activity.

Acceptance: a new published record appears on an already-open map within the documented refresh budget; lost connectivity changes freshness status without showing an all-clear.

### P1 — Official and citizen records lack list parity

Code: the list exposes only satellite fire clusters; official incidents and citizen hazards have map click handlers and details but no corresponding list in this page. Map selection is pointer-driven. The detail dialog uses the generic accessible name “Fire detail” even when displaying another record type.

Observed: opening a detail leaves focus on the originating list button; Escape closes it successfully.

Change: one accessible situation list covering every visible record type. Label details by hazard and place; provide deliberate focus movement and return. Use a coherent nonmodal panel or a correctly implemented modal sheet, rather than mixing expectations.

Acceptance: every visible record and action is reachable without operating the map canvas; keyboard users can move into and out of details predictably.

### P2 — Mobile prioritizes an unexplained map over local context

Observed: a 55vh map sits above the area summary; source status, search and list require scrolling. A new anonymous visitor also gets the subscription invitation between map and summary. No horizontal overflow was observed in tested English or Arabic layouts.

Change: top place selector and compact situation/coverage strip, map filling the remaining space, and a bottom sheet with collapsed/half/full list states. Keep emergency help and current selection visible without fighting bottom navigation. Offer a full list view for low bandwidth or map-unavailable use.

Acceptance: area, urgent status, data freshness and list entry are discoverable on the first mobile screen. Opening a card retains map context and does not hide essential controls.

### P2 — Layers mix hazard, source and technical concepts

Observed: “Active fires,” official reports, citizen reports, unverified detections and industrial heat sources coexist in one small menu. The hint says unverified detections appear automatically from zoom 9.

Code: when the unverified toggle is false, the layer is set to `visibility: none`; changing its minimum zoom cannot override that. Candidate points also contribute to clusters before individual-marker filtering.

Change: primary hazard filters; separate information-source and status filters; advanced satellite/industrial layers in an expert panel. Add a marker legend explaining authority, uncertainty, age and cluster counts. Make zoom behavior and toggle wording agree.

Acceptance: hidden evidence does not inflate displayed cluster counts; turning off a category updates map, list and count together.

### P2 — Details lead with analysis measurements

Observed: selected fire detail foregrounds hectares, detection count and radiative power. Official details already show source, age, quoted evidence and original-post link; keep these strengths.

Change: hazard/title, affected area and precision, current status, source/authority, observed/issued time, validity, then any relayed official instruction. Place technical measurements in “Evidence.” Show related reports without silently promoting media/citizen information to official authority.

Acceptance: a card answers what/where/who/when before technical data. Unresolved geography remains area-level or unplaced, never a fabricated pin. Weather forecasts, official ONM warnings and observed incidents remain distinct.

### P2 — Navigation does not preserve map context

Code/observation: selection, search and layers live in component state; opening a selection leaves the URL at `/`. The page offers a full fire-detail link, but no shared multi-hazard selection URL.

Change: URL-backed area, selected event and relevant filters. Preserve view on Back and provide a shareable link. Decide which transient gestures should avoid history entries.

Acceptance: refresh, sharing a card, opening its full detail and returning do not lose the selected place or filter unexpectedly.

### P2 — Touch controls are cramped

Measured mobile targets: menu 32×32, zoom 29×29, area-alert bell 30×30, language controls about 28×24, Layers 95×38. Account control is 44×44; bottom navigation is approximately 94×55.

Change: use at least 44×44 for primary emergency-context controls, with adequate spacing. This is a usability recommendation, not a blanket assertion that all these controls fail WCAG AA: WCAG 2.2 minimum target size is 24×24 with exceptions.

### P2 — Alert discovery depends too heavily on subscription state

Code: `BroadcastBanner` returns nothing without locally stored subscribed communes. The invitation is intentionally dismissible and the header bell remains available, but the map lacks a persistent “Follow this area” action tied to what is being viewed.

Change: public warning discovery independent of push permission; area-follow action in the selected-place header; clear saved-area and notification status. Viewing a warning, saving a place and enabling device delivery are separate actions.

### P2 — Fire-specific help must not silently become universal

Observed: “Near a fire?” is the map's strongest action. The canonical survival content is explicitly fire-specific.

Change: retain the fire-specific entry where relevant and add general emergency-contact access separately. Additional hazards need their own reviewed help flows; do not relabel fire survival instructions as flood or thunderstorm guidance. Only relay authority-issued protective instructions with attribution and validity.

## Recommended composition

Desktop: place search and saved places above a situation summary; a left situation list synchronized with the map; selected detail in a right panel. Hazard filters remain visible. Technical layers and source diagnostics are secondary.

Mobile: place search → local situation/freshness strip → map with collapsible situation sheet → stable bottom navigation. The current Map/Forecast/Alerts/Settings navigation can remain initially; make Forecast multi-hazard before changing labels.

Common card: hazard icon/title → location and geographic precision → authority/source class → observed/issued time and current status → official instruction when present → follow/share/source actions → expandable evidence.

Keep hazard type, severity, certainty, source authority and freshness as separate concepts. A red traffic icon does not prove official authority, and a model storm forecast is not an observed thunderstorm. Use severity color plus icon/text, not color alone.

## Delivery order

1. Correct count/filter consistency, misleading state wording, unverified layer behavior, freshness and the live refresh contract.
2. Build the shared area-first map/list/detail experience and accessible mobile sheet.
3. Connect supported civil information: attributed ITA road reports, ONM warning geography and validity, and explicitly labelled Open-Meteo supporting weather evidence.
4. Add area-follow state, shareable navigation, detailed Arabic/RTL/device QA and fault-state journeys.

The release gate should include delayed sources, a resolved/cancelled warning, missing location, conflicting reports, no reports, no coverage, denied geolocation, unavailable map tiles, reconnect, keyboard-only operation and a real iPhone check. Keep public broadcast authorization unchanged during this UI redesign.

## Reference basis

- [FEMA IPAWS message guidance](https://www.fema.gov/sites/default/files/documents/fema_ipaws-tip-44-best-practices-wea.pdf): source, hazard, location, protective action and time are useful information priorities. This is a design reference, not a claim that Nadhir has IPAWS or state alerting authority.
- [W3C target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html): distinguishes the 24px AA minimum and spacing exceptions from the larger controls recommended here.
