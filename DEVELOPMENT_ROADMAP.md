# MERCURY — Development Roadmap

**Status:** Draft
**Phase:** Milestone 9 — database and session persistence (complete); Milestone 10 next

---

## 1. Milestones (as defined by the master project prompt)

| # | Milestone | Focus | Gate |
|---|-----------|-------|------|
| 1 | Architecture research and validation | Deliver this documentation set; no code committed | ✅ Complete — approved 2026-12-07 (ADR-0001 accepted) |
| 2 | Browser foundation | Minimal CEF host (C++), navigation, UI shell | ✅ Complete 2026-12-10 (MERCURY host builds and runs) |
| 3 | Interface and design system | Visual language, components | ✅ Complete 2026-12-10 (native Views ASCII/retro chrome) |
| 4 | Tab and group management | Groups, persistence | ✅ Complete 2026-12-10 (persistent groups + session restore) |
| 5 | Ad and tracker blocking | Network + cosmetic + stats | ✅ Complete 2026-12-10 (RV_CANCEL network filtering, live counters) |
| 6 | History Rules Engine | Pause/delete/rules | ✅ Complete 2026-12-10 (own store, domain/path rules, pause controls) |
| 7 | Privacy and security engine | DoH, cookies, fingerprinting, permissions | ✅ Complete 2026-12-10 (HTTPS-first, cookie filter, fingerprint mitigation, permissions, private tabs) |
| 8 | Performance manager | Suspension, throttling, restore | ✅ Complete 2026-12-10 (lazy restore, tab suspension, live-tab budget) |
| 9 | Database and session persistence | SQLite schema, sessions | ✅ Complete 2026-12-11 (mercury.db; tabs, groups, history, rules, settings; legacy files imported) |
| 10 | Testing and optimization | Automated tests, benchmarks | Working testable app |
| 11 | Windows packaging and distribution | Installer, signing, update | Release candidate |

## 2. Phased implementation roadmap (derived mapping)

### Phase 0 — Research and validation (complete)

- Environment assessment, engine comparison, recommendations, documentation. ✅ (this phase)

### Phase 1 — Browser foundation (complete)

- CEF integration baseline: branch `7871` (CEF 150.0.25 / Chromium 150.0.7871.290). ✅
- Toolchain: MSVC 14.44.35207 (`X:\VSBuildTools`), Windows SDK 10.0.26100.0, CMake 4.4.4, Ninja 1.13.2. ✅
- `cefsimple` build + multi-process runtime smoke test. ✅ (2026-12-10)
- MERCURY C++ browser host (`src/app/`), CMake project, Windows manifests, build script. ✅
- Runtime: 6-process topology, branded window title, successful navigation. ✅

### Phase 2 — Interface and design system (complete)

- Design system: `docs/DESIGN.md` (tokens, states, glyphs) + `docs/VIEWS_STYLING_RESEARCH.md`.
- Native CEF Views chrome: tab strip, toolbar, address bar, nav controls, privacy/ad indicators, menu, status bar.
- Modular `src/ui/` components; no frontend runtime introduced.
- Screenshot-verified: all chrome controls visible, MERCURY branding applied.

### Phase 3 — Tab and group management (complete)

- `TabManager` with multi-tab lifecycle, grouped tabs, colors, collapse, group-level close preserving metadata.
- Dynamic chrome rebuilds from browser-side state; session restored on restart.
- SQLite migration completed in Milestone 9: tabs, groups and settings persist in `mercury.db`; legacy `session.txt` is imported on first run.

### Phase 4 — Ad and tracker blocking (complete)

- `AdBlockService` with built-in rules, custom lists, exceptions, cosmetic rules, malicious domains, stats.
- Browser-side request cancellation before renderer delivery; live UI counters.
- Verified against a local test page with known ad/tracker domains.

### Phase 5 — History Rules Engine (complete)

- MERCURY-owned history store with record/pause/temporary pause.
- Domain/subdomain and path-prefix rules with block and auto-delete actions.
- Status-bar controls; pause never touches cookies or logins.
- Text persistence migrated to the SQLite database in Milestone 9.

### Phase 6 — Privacy and security engine (complete)

- PrivacyEngine policy: HTTPS-first, third-party cookie filter, fingerprint mitigation, DoH switches, permission policy.
- Private tabs with off-the-record contexts, excluded from persistence.
- Config files `privacy.txt` / `permissions.txt`.
- Verified HTTPS-first and private tabs end-to-end; cookie isolation verified (with the Chromium-default caveat documented).

### Phase 7 — Performance manager (complete)

- Progressive restore and tab suspension with configurable policy.
- Verified via trace instrumentation; forced-close and view-detach asserts resolved.
- Remaining: explicit background throttling hints, benchmark suite (Milestone 10).

### Phase 8 — Database and session persistence (complete)

- Single SQLite database (`mercury.db`) in the data directory, owned by `src/storage/database.{h,cc}` (vendored SQLite amalgamation).
- Tables: `settings`, `tabs`, `groups`, `history_entries`, `history_rules`, `history_state`, `permissions`.
- TabManager, HistoryService, PerformanceManager and PrivacyEngine persist through the database; legacy text files are imported on first run.
- Verified: app run with legacy files in the working directory produced a `mercury.db` with imported tabs, groups, history, rules, state and settings.

### Phase 9 — Testing and optimization

- Unit/integration/E2E, performance measurement.

### Phase 10 — Windows packaging and distribution

- Installer, signing, update.

## 3. Phase gates

Each phase must produce a **working, testable application** before proceeding.

## 4. Current status

- Milestone 1: **Research deliverables complete — awaiting architecture approval.**
- Milestone 2: **Not started.**

## 5. Change log

- 2026-12-07: Initial roadmap created from master prompt + research.
- 2026-12-07: Architecture approved by stakeholder; ADR-0001 accepted; proceeding to Milestone 2 (browser foundation).
