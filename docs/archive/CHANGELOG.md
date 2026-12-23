# MERCURY — Changelog

All notable changes to the MERCURY engineering documentation and research deliverables are recorded in this file.

## [0.1.0] — 2026-12-07

### Added

- Initial engineering documentation set for MERCURY (Milestone 1 — Architecture research and validation).
- `README.md` — project entry point and phase status.
- `TECHNICAL_RESEARCH.md` — technical research: local environment assessment, engine embedding comparison (CEF, Tauri/WebView2, Electron, direct Chromium), feature feasibility, dependency requirements, security/maintenance risks, open questions.
- `ARCHITECTURE.md` — proposed architecture: CEF-based browser core, layered design, process topology, threading model, integration points.
- `ARCHITECTURE_DECISIONS.md` — ADR-0001 (browser engine embedding, proposed), ADR-0002 (UI technology, proposed), ADR-0003 (history storage, proposed).
- `FEATURE_SPECIFICATION.md` — product pillars mapped to functional requirements and research notes.
- `DEVELOPMENT_ROADMAP.md` — milestones and phased implementation roadmap.
- `BUILD.md` — build prerequisites and manual setup actions.
- Initial environment findings (Windows 11 build 26300, 16 GB RAM, Ryzen 7 5700X, no C++ toolchain present, internet access confirmed).

### Status

- Milestone 1 complete pending architecture approval.
- No implementation code committed.

## [0.2.0] — 2026-12-10

### Added / validated

- **Milestone 2 browser-foundation validation:** MSVC 14.44.35207 (`X:\VSBuildTools`), CMake 4.4.4, Ninja 1.13.2, Windows SDK 10.0.26100.0.
- CEF binary distribution `150.0.25+g326fdac+chromium-150.0.7871.290` (branch `7871`, stable) downloaded, SHA1 verified, extracted to `X:\cef`.
- `cefsimple` built from the CEF binary distribution: 220/220 build steps, `BUILD_OK`.
- Runtime smoke test: `cefsimple.exe` started with multi-process topology — browser, 2 renderers, GPU, 2 utility processes. Test processes terminated after validation.
- Build helper script: `X:\cef\build_cefsimple.bat` (MSVC vcvars64 → CMake/Ninja → cefsimple).
- **MERCURY browser host implemented** in `src/app/` (Windows entry point, `MercuryApp`, `MercuryClient`) with CEF Views window, life span/display handlers and MERCURY-branded title.
- CMake project (`CMakeLists.txt`), Windows manifests, and `tools/build_mercury.bat`; build succeeded (`MERCURY_BUILD_OK`) at `X:\mercury_build\Release\mercury.exe`.
- Runtime smoke test: 6 processes (browser, 2 renderers, GPU, 2 utility), window title "MERCURY - Example Domain" after navigating to `example.com`; test processes terminated.

### Status

- **Milestone 2 (Browser foundation) complete.** Milestone 3 (Interface and design system) is next.

## [0.3.0] — 2026-12-10

### Added

- `docs/VIEWS_STYLING_RESEARCH.md` — CEF Views styling capability/limitation research.
- `docs/DESIGN.md` — ASCII / retro-computing design system: color, type, spacing, component-state and glyph tokens.
- `src/ui/` — modular native Views chrome: `theme`, `ChromeView`, `TabStripView`, `ToolbarView`, `StatusView`.
- Navigation commands routed through `MercuryClient` (`GoBack`, `GoForward`, `Reload`, `StopLoad`, `LoadURL`) — UI/browser subsystem separation.
- Screenshot verification: full chrome renders (brand, group marker, tabs, navigation, address, privacy/ad indicators, bookmarks/downloads/menu, status counters).

### Fixed during validation

- CEF assertion caused by invalid quoted multi-family font lists; valid `"Consolas, 12px"` tokens adopted.
- Toolbar indicator clipping caused by a flexing address panel; address panel now has a fixed size.

### Status

- **Milestone 3 (Interface and design system) complete.** Milestone 4 (Tab and group management) is next.

## [0.4.0] — 2026-12-10

### Added

- `src/tabs/TabManager` — browser-side tab lifecycle, persistent groups (name/color/collapse), active-tab routing and session save/load.
- Per-tab `MercuryClient` instances; each tab owns one `CefBrowserView`, hidden/shown on activation.
- Dynamic Views tab strip: new/activate/close tab, new group, group color cycling, collapse toggle, close-all-tabs-in-group (group metadata preserved).
- Toolbar address/indicator synchronization with the active tab.
- Provisional text-format session persistence (`session.txt`), pending Milestone 9 SQLite migration.

### Verified

- UI Automation invoked group/tab actions; `session.txt` confirmed group creation, grouped tabs, collapse flag, color change, and close-group-tabs preserving the group.
- Restart test: groups/tabs restored with metadata.
- Screenshot: active tab, group header/controls, `[INSECURE]` indicator and status counters render correctly.

### Status

- **Milestone 4 (Tab and group management) complete.** Milestone 5 (Ad and tracker blocking) is next.

## [0.5.0] — 2026-12-10

### Added

- `src/adblock/AdBlockService` — built-in ad/tracker rules, ABP-style filter lists, `@@` exceptions, cosmetic rules, per-site exceptions, malicious-domain protection, stats and top-blocked domains.
- Network-level blocking in `MercuryClient` via `CefRequestHandler`/`CefResourceRequestHandler::OnBeforeResourceLoad` (`RV_CANCEL`), with `request_initiator`/page URL context.
- Cosmetic CSS injection on main-frame load completion.
- Live `[ADS:n]` toolbar and `TRACKERS:n ADS:n` status counters (UI-thread updates via `CefPostTask`).
- `config/` filter files deployed beside the executable.

### Fixed during validation

- Default rules stored ABP `||domain^` syntax while the matcher expected a bare domain, so nothing matched; default rules now store the bare domain with domain anchoring.

### Verified

- Local test page requesting `doubleclick.net`, `adsrvr.org`, `google-analytics.com`, `hotjar.com`: all requests canceled; counters updated (`[ADS:6]`, `TRACKERS:3 ADS:3`); hotjar redirect suppressed.

### Status

- **Milestone 5 (Ad and tracker blocking) complete.** Milestone 6 (History Rules Engine) is next.

## [0.6.0] — 2026-12-10

### Added

- `src/history/` history rules engine:
  - `RuleSet` with domain/subdomain matching, optional path-prefix rules and `block`/`autodelete` actions.
  - `HistoryService` singleton: records main-frame navigations, permanent and temporary pause, auto-delete purge, per-domain clear, clear-all, entry cap and persistent state.
- Status-bar history controls (`[HIST:ON]`, `[HIST:PAUSED]`, `[HIST:PAUSED 15m]`, `[HIST:15m]`, `[HIST:RESUME]`).
- `history_rules.txt` user-editable rules format (`block`/`autodelete` + domain + path).

### Verified

- Recording writes entries with title/time.
- Paused and blocked-rule navigations are not recorded; blocked counter increments.
- Auto-delete rule removes existing entries for the matching site only.
- Temporary pause persists `temp_until` and renders in the UI.

### Privacy note

Pausing history never clears cookies or login state; the engine only manages MERCURY's own history store.

### Status

- **Milestone 6 (History Rules Engine) complete.** Milestone 7 (Privacy and security engine) is next.

## [0.7.0] — 2026-12-10

### Added

- `src/privacy/PrivacyEngine` policy engine:
  - HTTPS-first navigation upgrade with one-shot plain-http fallback (loop-safe).
  - Third-party cookie filtering via `CefCookieAccessFilter` (cross-site sub-resources only).
  - Render-process fingerprinting mitigation injected at document start (canvas readback noise).
  - DoH configuration through Chromium command-line switches.
  - Deny-by-default permission policy (`CefPermissionHandler`) with host allow-list.
- Private tabs: off-the-record in-memory request context, `(private)` accessibility label, excluded from session persistence.
- `config/privacy.txt` and `config/permissions.txt`.

### Verified

- HTTPS-first: `http://example.com` loaded as `https://example.com/`.
- Private tab: created via `[PRIV]`, labelled, and absent from `session.txt`.
- Third-party cookie isolation: cross-site iframe cookie neither saved nor sent. (Chromium's default policy also restricts these, so the CEF filter's marginal effect was not isolated.)

### Notes

- Fingerprinting mitigation and DoH are implemented but not behaviorally asserted in automated tests.
- Sandboxing remains enabled; no telemetry or accounts.

### Status

- **Milestone 7 (Privacy and security engine) complete.** Milestone 8 (Performance manager) is next.

## [0.8.0] — 2026-12-10

### Added

- `src/performance/PerformanceManager` with `config/performance.txt` (`tab_suspension`, `suspend_after_seconds`, `max_live_tabs`).
- Progressive session restore: tab browsers are created lazily on first activation.
- Tab suspension: hidden tabs past the idle threshold or over the live-tab budget are closed and detached; metadata survives and the tab reloads on activation.
- `[TABS:live/total]` status indicator.

### Fixed during validation

- Removing a live browser view from the Views hierarchy asserts (API wrappers are not pointer-identical); attachment is now tracked with MERCURY-owned references.
- Forced `CloseBrowser(true)` on a Views-hosted browser crashes; suspension now uses a deferred graceful `TryCloseBrowser`.

### Verified

- Trace-instrumented runs: suspension closes the hidden browser, detaches the view, preserves the tab and keeps the app alive.
- Final build starts cleanly with lazy restore.

### Status

- **Milestone 8 (Performance manager) complete.** Milestone 9 (Database and session persistence) is next.

## [0.9.0] — 2026-12-11

### Added

- SQLite persistence layer: vendored SQLite amalgamation (`third_party/sqlite/sqlite3.c`) and new `src/storage/database.{h,cc}` singleton owning `mercury.db` in the data directory.
- Schema tables: `settings`, `tabs`, `groups`, `history_entries`, `history_rules`, `history_state`, `permissions`.
- TabManager, HistoryService, PerformanceManager and PrivacyEngine now persist through the database instead of the provisional text files.
- Legacy text files (`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`, `performance.txt`, `privacy.txt`, `permissions.txt`) are imported on first run; the database then becomes the source of truth.
- `TabManager::Initialize` now takes a data directory instead of a session file path.

### Changed

- History entries, rules and pause/blocked state moved from `history.txt`, `history_rules.txt`, `history_state.txt` to the database.
- Performance policy keys and privacy policy keys/permissions are stored in the database `settings` and `permissions` tables.
- Private tabs remain excluded from persistence.

### Verified

- Build succeeds (MSVC 14.44.35207, CEF 150 baseline).
- App run in a directory containing the legacy files: `mercury.db` created; `session.txt` imported into `tabs`/`groups`, `history.txt` into `history_entries`, `history_state.txt` into `history_state`, `performance.txt`/`privacy.txt` into `settings`/`permissions`.

### Status

- **Milestone 9 (Database and session persistence) complete.**

## [Unreleased]

- `UX_AUDIT.md` — UX audit of the existing chrome: problems, severity, and proposed improvements (Phase 1). Verified against source and a clean-directory runtime run.
- `UX_DESIGN.md` — UX design system: palette, typography, spacing, component dimensions, button/tab/menu states, input fields, and interaction model (Phase 2).
- `README.md` — indexed the new UX documents in the documentation map.
- `docs/VIEWS_STYLING_RESEARCH.md` / `docs/DESIGN.md` — correction: Enter in a `CefTextfield` is supported (`CefTextfieldDelegate::OnKeyEvent`), and right-click context menus are supported (`CefContextMenuHandler`); glyph vocabulary extended.
- `UX_AUDIT.md` / `UX_DESIGN.md` — corrections from verification: collapse-marker semantics, glyph vocabulary, download handler API names, and technical feasibility notes for Enter, context menu, downloads, and keyboard shortcuts.
- UX overhaul Phase 3 (in progress): flexible address bar with Enter submit and URL/search resolution (— `src/ui/search_engine.*`), wired [BM]/[DL]/[MENU] overlay panel (menu, bookmarks, downloads, history, settings), flexible tab pills with inline close, built-in `mercury://home` new-tab page, keyboard shortcuts, page context menu additions, and download handling to the user Downloads folder.
- Bookmarks persisted in a new SQLite `bookmarks` table (created with IF NOT EXISTS; existing data untouched).
- PrivacyEngine/PerformanceManager runtime setters used by the Settings panel; changes persist to the database settings table immediately.
- Fix: chrome refreshes and overlay rebuilds are deferred to posted UI tasks so button-press callbacks never destroy the pressed button (click-crash fix).
- `UX_DESIGN.md`: group markers keep tree convention ([+] collapsed, [-] expanded); supersedes the inverse mapping proposed during the audit.
- Fix: closing a single tab closed the whole browser. `TabManager::CloseTab` erased the tab while the browser teardown (which also removes it in `OnBrowserClosing`) could run synchronously inside `TryCloseBrowser`, double-erasing an invalidated iterator. The tab is now removed only by the close callback, and closing the last tab opens a fresh home tab instead of quitting the app.
- Fix: private tabs were recorded in history. `MercuryClient::OnLoadEnd` now skips `HistoryService::RecordNavigation` for private tabs (ad blocking and cosmetic filtering still apply).
- Session restore: closing the browser window now keeps the open tabs in the persisted session (previously each tab was erased as its browser shut down, so a normal close wiped the session). New "Restore tabs on startup" toggle in Settings (`restore_session` setting; when off, the saved session is discarded at launch).
- Fix: address-bar search/navigation dead on any tab after the first ("can only search once"). Root cause: the window and its `CefBrowserView`s used the default (Chrome) runtime style, under which CEF creates only the FIRST child `BrowserView` in a window — every later tab's view was attached and laid out but its `CefBrowser` was never created, so `MercuryClient::LoadURL` recorded the URL without ever navigating. Verified live with trace logging before/after. Fix: force Alloy runtime style (`MercuryWindowDelegate::GetWindowRuntimeStyle` + an Alloy `CefBrowserViewDelegate` in `TabManager::EnsureView`, mirroring CEF's multi-BrowserView tests where multiple child views are Alloy-only), use a vertical stretch `CefBoxLayout` for the page panel instead of one-child `CefFillLayout`, force the detached→attached visibility transition, and explicitly bound the active `BrowserView` on refresh/resize. Also: submitted URLs are no longer dropped when the browser does not exist yet (pending URL applied in `OnAfterCreated`), new tabs focus the address bar, and only the active tab drives the window title.
