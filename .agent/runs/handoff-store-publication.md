# Handoff — Nadhir store publication (App Store + Google Play)

## 1. Ground truth

- Worktree `.claude/worktrees/native-app`, branch `feat/play-release` (PR #194, green, unmerged).
- Run first: `git fetch -q && gh pr view 194 --json state,mergeStateStatus && gh pr checks 194`
  Expect OPEN / CLEAN / all pass. If merged, work from `origin/main`.
- Store state lives in the consoles, not the repo: Play Console app `4975356317850170807`,
  App Store Connect app `6817109277`.

## 2. In flight

2026-09-29 evening: BOTH SUBMITTED. App Store 1.0 (6) Waiting for Review (manual release). Play: 17 changes sent
for review, closed test Alpha (all countries, list 'Team', versionCode 2). #194 merged + deployed. The notes below
are the pre-submission state, kept for the traps.


- Play Console → App content: done except **App access**, **Target audience**, **Background location
  permissions**. Play refuses the last two until App access (sign-in details) is saved.
- Play listing (ar default, en-US, fr-FR), graphics, category Weather, contact: saved, not sent for review.
- Play closed test: not created. Needs 12 testers (owner) and the three declarations above.
- iOS: build 1.0 (5) uploaded (iPhone-only). App Store Connect listing, privacy label, age rating,
  App Review info: not filled — the ASC session expired before starting.

## 3. Next action

Once the owner has (a) signed in to App Store Connect in Chrome and (b) saved a demo review account in
Play → App content → App access: fill Play Target audience (18+, not designed for children) and the
Background location declaration (feature: "Also follow where I am"; video = owner's unlisted YouTube upload of
`~/Downloads/nadhir-store/nadhir-background-location.mp4`), then the ASC version page from
`docs/store-listing.md`, privacy label = `ios/App/App/PrivacyInfo.xcprivacy`, then submit build 5.

## 4. Constraints already decided

- EU trader status: not a trader (owner, 2026-09-29).
- Public contact: mehdibrhl4@gmail.com; support + privacy URL https://nadhir.app/privacy (contact section, PR #194).
- iPhone-only for v1. Category Weather (ASC secondary Utilities). Free.
- Location wording: "following never sends your exact position" — never an absolute claim (PR #194 review).
- IARC answers: only Q3 (online content) and Q9 (location shared via report pins) are Yes.
- Data safety / privacy label: 9 types, collected, not shared, optional, app functionality (+ account
  management for name/email/user ID/phone); coarse location is linked.

## 5. Traps

- Play Console: side panels are fixed, `offsetParent` is null — filter with `getBoundingClientRect().width`;
  `scrollIntoView` must use `behavior:'instant'` before coordinate clicks; "Start declaration" needs JS `.click()`;
  a hidden "Leave page?" dialog silently swallows clicks.
- Play asset library: Upload is hidden while an asset is selected; one file per chooser (`selectSingle`).
- Play requires 16:9-ish screenshots; ours are 1:2 (phone) and 16:10 (tablet) and were accepted.
- Never type passwords or the demo account into consoles — owner does it.
- Upload key: `~/.nadhir/nadhir-upload.jks`, password in Keychain `nadhir-android-upload`.

## 6. Pointers

- Store texts: `docs/store-listing.md`
- Store images + video: `~/Downloads/nadhir-store/`
- Memory: `~/.claude/projects/-Users-mehdibourahla-Documents-Workspace-Personal-fire-watcher-pro/memory/native-app-state.md`
