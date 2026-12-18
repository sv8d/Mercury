# Foundation Validation — Status

Updated: 2026-12-18 (second pass)
Exit condition: we can build it, customize it, implement the defining feature,
and demonstrate acceptable performance.

## Decision (approved by user, 2026-12-18)

**Foundation: Firefox/Zen.** The Chromium/Brave path is abandoned per the
user's two criteria — (1) speed in use and RAM, (2) per-tab/per-site history
pause — with the bake-off condition retained: if measured Firefox performance
is materially worse (startup/navigation >15% slower, 20-tab RAM >25% heavier),
the decision is revisited. Brave/Chromium artifacts were deleted after the
decision (see `ENVIRONMENT_CHANGES.md`).

## Checklist

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Build validation — Firefox (Zen) | DONE | Full source build succeeded (`BUILD_EXIT=0`, binary at `obj-x86_64-pc-windows-msvc\dist\bin\zen.exe`); it launches (12 processes, 0% idle CPU). Built on the `zen_browser` branch (287 upstream patches) with the MERCURY history gate applied. |
| 2 | Build validation — Chromium (Brave) | ABANDONED (user decision 2026-12-18) | Shallow fetch succeeded; sync then hit a Brave CRLF parser bug (worked around). Path deleted before a compile was attempted; the decision no longer depends on it. Brave/Chromium trees (`E:\b\brave`, `E:\b\depot_tools`) and the run scripts/logs have been removed. |
| 3 | Performance bake-off | PARTIAL (absolute Zen numbers recorded) | Zen source build: ~931 MB WS cold / ~863 MB warm across 12 processes, 0% idle CPU (30s), Marionette-ready 761 ms cold / 615 ms warm. Window-handle timing is unavailable in this non-interactive session, so Marionette-ready is the startup proxy. The comparative bake-off is moot: the Brave path was deleted by user decision. Dev build is non-PGO, so numbers are a floor, not the release ceiling. |
| 4 | History-control prototype | DONE (verified end-to-end, user-confirmed) | Gate lives in `History::VisitURI` (the verified single choke point; ordinary navigations record in the parent via `nsDocShell::InternalAddURIVisit`, bypassing `BrowserParent::RecvVisitURI`). Shared policy: `toolkit/components/places/MercuryHistoryPolicy.h` (`mozilla/places/MercuryHistoryPolicy.h`); `BrowserParent` keeps a short-circuit with `BrowsingContext::IsPrivateBrowsing()`. Tab context menu: Pause History for This Tab / Site; per-tab attribute persisted by SessionStore. Test suite `firefox/test-history.js` on the built Zen: **ALL_PASS** (record; tab-pause excludes; cookie/localStorage/IndexedDB intact while paused; resume records; site-pause excludes; site resume records); the user confirmed the feature works in the running build. |
| 5 | UI customization prototype | DONE (Zen release binary) | MERCURY ivory/monochrome theme via `userChrome.css` on installed Zen; verified by chrome-context evaluation (`rgb(239,236,227)` surfaces) and screenshots in `ui-prototype/`. |
| 6 | Maintenance assessment | DONE | `validation/MAINTENANCE_ASSESSMENT.md`. |

## Build blockers found and resolved

1. **ATL/MFC missing** in the pre-existing `E:\VSBuildTools` (not a registered VS
   instance; the installer refuses to modify it). Resolved by installing a clean
   Build Tools at `E:\VSBuildTools2` with the C++ workload + ATL/MFC components.
2. **Broken mach venv** when `C:\Users\souli\bin\python3.exe` (a copy of
   `python.exe`, created so scripts calling `python3` resolve on Windows) is
   first on PATH. Resolved by building inside the MozillaBuild shell, whose
   bundled Python 3.12 creates a working mach site. A `pyyaml` pip constraint
   conflict (6.0.3 requested vs 6.0.5 constrained) is non-fatal.
3. **Chromium fetch reset** at ~77% of a 69.5 GiB full-history clone, after
   which gclient's recovery tried to move the existing `src/` tree and failed
   on over-long pnpm paths. Resolved by retrying with `--no-history`, which
   fetches only the pinned tag at depth 1 directly into `src/`.

## Environment note

Everything installed for this validation is inventoried in
`ENVIRONMENT_CHANGES.md`. Nothing is deleted until an architecture is chosen
and the user approves cleanup.

## Localization note (2026-12-18)

The first source build had no browser chrome labels: `document.l10n`
resolved every message to null. Cause: `browser.xhtml` links Zen FTL files
(`browser/zen-*.ftl`) that are not shipped in the engine tree; the en-US
strings live in the separate l10n checkout at `E:\browsers\zen\locales`.
One missing resource makes L10nRegistry drop the whole bundle, so all
labels disappeared, including the tab context menu. Fix: copy
`locales\en-US\browser\browser\*.ftl` into
`engine\browser\locales\en-US\browser\` and rebuild. Diagnostics:
`history-prototype/firefox/menu-debug.js` + `run-marionette-eval.ps1`.
