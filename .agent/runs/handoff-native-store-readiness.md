# Handoff — Nadhir native app, part 4 (store readiness)

## 1. Ground truth

- Worktree: `/Users/mehdibourahla/Documents/Workspace/Personal/fire-watcher-pro/.claude/worktrees/native-app`
- Branch: `feat/store-readiness`, created from `origin/main` at `5799ad8` (#190). No commits yet, tree clean.
- Run first, from the worktree:
  `git fetch -q && git log --oneline -1 origin/main && bunx tsc --noEmit && bun run test`
  Expect: tsc silent, `Tests 1337 passed`. If `origin/main` moved past `5799ad8`, rebase/branch again before editing.
- Native gates (Android toolchain is not on PATH; export first):
  `export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`
  `bun run cap:sync && (cd android && ./gradlew assembleDebug :app:testDebugUnitTest)` → BUILD SUCCESSFUL, 13 JUnit tests.
  `cd ios/App && xcodebuild -project App.xcodeproj -scheme App -destination "id=52EE7D35-5F92-49E8-A4CF-3D10B5120176" -derivedDataPath /tmp/nadhir-ios-dd build` → BUILD SUCCEEDED (iPhone 17 simulator, iOS 27).

## 2. In flight

Nothing half-done. Parts 1–3 (#187 shell, #188 push, #190 Current Commune) are merged, deployed and prod-verified.

## 3. Next action

Write the part 4 plan at `docs/superpowers/plans/2026-09-XX-store-readiness.md` from spec §4
(`docs/superpowers/specs/2026-09-28-native-app-design.md`), then execute. Scope that needs no owner:
1. App icon + splash from `public/logo.png` / `public/icon-512.png` on `#03332c` (Android mipmaps, iOS AppIcon set). The app still ships Capacitor's placeholder icon.
2. iOS permission strings localised (ar, fr, en; `InfoPlist.strings` per locale) — current English-only keys in `ios/App/App/Info.plist`: `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`.
3. `ios/App/App/PrivacyInfo.xcprivacy` (UserDefaults used by `ios/App/App/Commune/CommuneTracker.swift`; location is not collected — it never leaves the device).
4. Privacy page `src/routes/privacy.tsx` + 4 locales: the app, push token, Current Commune (location stays on device, only an FCM topic changes).
5. Play Console text: data-safety answers + background-location declaration (docs file), for the owner to paste.

## 4. Constraints already decided

- Capacitor shell around the bundled SPA, not Expo / live URL — `docs/adr/0005-*.md`.
- Location and commune never leave the device; only the FCM topic changes — `docs/adr/0006-*.md`, `CONTEXT.md` "Current Commune".
- Sources stay national; no per-wilaya channels — memory `national-sources-only.md`.
- Kabyle stays withheld from pickers until a speaker reviews it (`src/i18n/locales-list.ts`); kab strings still required for key parity.
- Native branches are gated by build-time `NATIVE` (`src/lib/platform.ts`); SPA shell is prerendered server-side with NATIVE=true, so native code must also check `typeof window`.
- Website hand-offs from native use `openOnWeb()` (top-level navigation), never `window.open` (iOS blocks it without a gesture).
- Merges need an OK naming the PR; push/deploy need a fresh OK (`~/.config/agents/core.md`).

## 5. Traps

- `db-tests` in CI fails with `toomanyrequests` (registry rate/data limit) — not code; `gh run rerun <id> --failed`. On `main` it blocks the deploy job until re-run.
- `.env.local` `FIREBASE_SERVICE_ACCOUNT` is double-escaped for Bun: unescape `\\` then `\"` before `JSON.parse` in local scripts; production reads it fine.
- Never test-send FCM to `v1.commune.*` / `v1.user.*` topics (real people). Use a device token or `validate_only: true`.
- `BU_CDP_URL=127.0.0.1:9333` is set in the shell profile for browser-harness; Chrome's own remote debugging is on 9222. Use other ports for adb/iOS inspector forwards (9444 adb, 9400 `ios_webkit_debug_proxy`).
- Emulator location: Play Services fused location ignores a mocked framework `network` provider; add a test `gps` provider (`adb shell cmd location providers add-test-provider gps` + `set-test-provider-location`). Tracker requests arrive every 15 min; `am force-stop` cancels them, `run-as app.nadhir kill <pid>` simulates OS process death.
- `@capacitor/local-notifications`: always pass `isExactNotification: false` for immediate notifications, or it opens the Alarms & reminders settings screen.
- Apple Developer enrollment failed from Algeria (payment region); owner retries from Canada ~2026-10-12. Until then: no APNs key, no device signing, no iOS push — do not re-attempt.

## 6. Pointers

- Spec: `docs/superpowers/specs/2026-09-28-native-app-design.md` (§4 = this part)
- Plans done: `docs/superpowers/plans/2026-09-28-native-shell.md`, `…-native-push.md`, `…-current-commune.md`
- ADRs: `docs/adr/0005-native-apps-are-a-capacitor-shell-around-the-bundled-web-build.md`, `docs/adr/0006-current-commune-is-resolved-on-the-device.md`
- PRs: #187, #188, #190 (merged)
- Memory: `~/.claude/projects/-Users-mehdibourahla-Documents-Workspace-Personal-fire-watcher-pro/memory/native-app-state.md`
- Firebase project `nadhir-dz`; apps `app.nadhir` (Android + iOS) registered 2026-09-28.
