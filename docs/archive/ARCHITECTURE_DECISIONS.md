# MERCUY — Architecture Decision Records

**Status:** ADRs in this file record decisions; superseding or new ADRs are added as work proceeds.

---

## ADR-0001 — Browser engine embedding approach

| Field | Value |
|-------|-------|
| Status | **ACCEPTED** (2026-12-07) — subject to build validation before implementation; see §7 |
| Date | 2026-12-07 |
| Deciders | MERCURY architecture review (user + principal architect) |
| Related docs | [TECHNICAL_RESEARCH.md](TECHNICAL_RESEARCH.md), [ARCHITECTURE.md](ARCHITECTURE.md) |

### Context

MERCURY requires a genuine Windows desktop browser with native C++ core, built-in network-level ad/tracker blocking, strict privacy controls, tab groups, history controls, and high performance — on Chromium.

Three viable implementation strategies exist:

1. **CEF** (Chromium Embedded Framework) — C/C++ embedding of Chromium; multi-process; first-class request interception.
2. **Tauri v2 + OS WebView2** — Rust backend; OS-managed Chromium-based WebView2; minimal footprint.
3. **Electron** — bundled Chromium + Node; MV3 constraints.

### Decision (proposed)

Adopt **CEF release branch `7871` (CEF 150 / Chromium 150 LTS)** as the initial embedding and browser-core foundation, subject to successful build validation.

### Alternatives considered

| Option | Assessment |
|--------|------------|
| CEF (`7871` / `8127`) | **Recommended.** Only option combining native C++ core, multi-process isolation, and network-layer blocking capability. Build complexity is high but well-documented. |
| Tauri v2 + WebView2 | Attractive footprint (3–15 MB binary, <200 ms cold start, 20–100 MB idle RAM). Rejected as primary pending WebView2 network-interception feasibility; strong fallback. |
| Electron | Rejected. MV3 `webRequest` limitations conflict with mandatory built-in ad blocking; footprint/perf misalignment. |
| Direct Chromium | Rejected for current phase (multi-month effort). |

### Consequences

- Requires Visual Studio 2022 C++ workload, Windows SDK, CMake, Ninja, Python 3, and CEF automated build tooling (manual installs).
- Browser core must be authored in C++ (libcef host side).
- UI layer (React/TS) communicates with C++ via CEF IPC/bridge.

### Validation criteria before approval

- [ ] VS2022 Build Tools + C++ workload installed.
- [ ] Windows SDK band installed.
- [ ] CEF branch build (`7871`) produces a running browser (CEF simple / cefsimple adaptation).
- [ ] Memory and startup baselines captured.

### Approval

**Accepted 2026-12-07** following milestone-1 research review ("lets go"). Baseline engine target: **CEF release branch `7871` (CEF 150 / Chromium 150 LTS)**, pending build validation.

---

## ADR-0002 — UI technology (proposed, pending validation)

| Field | Value |
|-------|-------|
| Status | **SUPERSEDED 2026-12-10** — stakeholder chose Native CEF Views for MERCURY's browser chrome. |
| Previous decision | React + TypeScript for the MERCURY browser chrome UI. |
| Rationale (old) | TypeScript safety, large ecosystem, design-system compatibility. |
| Superseding rationale | Keep the browser lightweight; no separate frontend runtime for styling. Native Views composes the retro ASCII design with tokens and glyphs (see `docs/DESIGN.md` and `docs/VIEWS_STYLING_RESEARCH.md`). |

---

## ADR-0003 — History storage (proposed, pending validation)

| Field | Value |
|-------|-------|
| Status | **PROPOSED** (research conclusion) |
| Decision | MERCURY-owned SQLite history store with granular domain/subdomain/path rules; not dependent on Chromium's built-in history service. |
| Rationale | Required feature granularity (pause, temporary pause, auto-delete, per-site rules) not cleanly exposed through CEF. |

---

## ADR-0004 — SQLite database for all persisted state (accepted 2026-12-11)

| Field | Value |
|-------|-------|
| Status | **ACCEPTED** (2026-12-11) |
| Decision | All persisted MERCURY state (tabs, groups, history entries, history rules, history state, settings, permissions) lives in a single SQLite database (`mercury.db` in the data directory), owned by the new `src/storage/database.{h,cc}` layer. The SQLite amalgamation is vendored under `third_party/sqlite`. |
| Rationale | One file, transactional bulk rewrites for the small tab/group sets, and a documented schema; the previous provisional text files (`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`) are imported on first run and then ignored. |
| Notes | Private tabs stay excluded from persistence; bulk saves run in `BEGIN IMMEDIATE`/`COMMIT` transactions. |

---

## Change log for ADRs

- 2026-12-07: ADR-0001 and ADR-0002 and ADR-0003 added from Milestone 1 research. All pending approval.
- 2026-12-07: ADR-0001 accepted (CEF branch 7871 / CEF 150 LTS baseline).
- 2026-12-10: ADR-0002 superseded — Native CEF Views chosen for browser chrome (ASCII/retro design system), no React/TS runtime.
- 2026-12-11: ADR-0004 accepted — SQLite database for all persisted state (Milestone 9).
