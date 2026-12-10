# MERCURY

**Speed without compromise.**

A standalone, speed-first, privacy-first Windows desktop browser built on Chromium.

> **Status: Milestone 6 — History Rules Engine COMPLETE.**
> MERCURY-owned history store with record/pause/temporary pause, domain/subdomain and path-prefix rules (block or auto-delete), and status-bar controls. Pausing history never touches cookies or login state.
> Next: Milestone 7 — Privacy and security engine.

---

## 1. Product identity (summary)

- **Name:** MERCURY (internal/branding namespace: `Mercury`, window titles, installer, metadata).
- **Tagline:** Speed without compromise.
- **Platform:** Windows 10/11 (64-bit).
- **Engine:** Chromium via CEF (baseline: release branch `7871` / CEF 150, accepted architecture).
- **Philosophy:** Fast by default · Private by default · Minimal by design · Efficient resource consumption · Excellent compatibility · User-controlled browsing.

Visual direction: minimalist, white-first, clean typography, restrained color, subtle borders/shadows, compact controls, minimal animations. Avoids decorative Roman imagery; only a subtle, abstract wing-inspired mark may be explored later.

## 2. Current phase: Milestone 7 — Privacy and security engine (next)

Milestone 6 (History Rules Engine) is **complete** (2026-12-10).

**Delivered in Milestone 6:**

- `src/history/`:
  - `history_rules` — domain/subdomain matching with optional path-prefix rules; actions `block` (never record) and `autodelete` (purge on visit).
  - `history_service` — MERCURY-owned store (`history.txt`), pause state (`history_state.txt`), rules (`history_rules.txt`), capped at 20,000 entries.
- Record / pause / resume / 15-minute temporary pause; the status bar exposes `[HIST:ON]`, `[HIST:PAUSED]`, `[HIST:PAUSED 15m]` and `[HIST:RESUME]` controls.
- Main-frame navigations are recorded from `MercuryClient::OnLoadEnd` with page titles.
- **Pause never clears cookies or logs users out** — the engine only manages MERCURY's own history store and never calls cookie APIs.
- Rules are user-editable in `history_rules.txt` (`block<TAB>domain<TAB>path`, `autodelete<TAB>domain<TAB>path`) and via `HistoryService::AddRule`.
- Verified: recording; paused → no entry + blocked count; block rule → no entry; auto-delete rule purged existing entries for that site only; UI toggles and persisted state.

**Next step:** privacy and security engine (DoH, cookie controls, fingerprinting mitigations, permissions).

| # | Deliverable | Status |
|---|-------------|--------|
| 1 | Technical research | ✅ Complete — approved 2026-12-07 (ADR-0001 accepted) |
| 2 | Architecture comparison | ✅ Complete — approved 2026-12-07 |
| 3 | Recommended architecture | ✅ Complete — approved 2026-12-07 |
| 4 | Dependency and SDK requirements | ✅ Complete — approved 2026-12-07 |
| 5 | Development environment assessment | ✅ Complete — approved 2026-12-07 |
| 6 | Project structure | ✅ Complete — approved 2026-12-07 |
| 7 | Security and maintenance risks | ✅ Complete — approved 2026-12-07 |
| 8 | Phased implementation roadmap | ✅ Complete — approved 2026-12-07 |

**Next step:** create MERCURY's own C++ browser host on top of this validated engine baseline.

## 3. Repository documentation map

| Document | Purpose |
|----------|---------|
| [README.md](README.md) | This file — product and repository entry point. |
| [TECHNICAL_RESEARCH.md](TECHNICAL_RESEARCH.md) | Deep technical research, environment assessment, comparisons, requirements, risks, open questions. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Proposed target architecture for the browser engine integration and internal layers. |
| [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) | Architecture Decision Records (ADRs) with status and validation criteria. |
| [FEATURE_SPECIFICATION.md](FEATURE_SPECIFICATION.md) | Product pillar → functional requirements → milestone mapping. |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | The 11-milestone plan and phased implementation roadmap. |
| [CHANGELOG.md](CHANGELOG.md) | Change log for documentation and research milestones. |
| [BUILD.md](BUILD.md) | Build and development environment setup instructions. |

## 4. Working agreements for this project

- **Research before implementation.** No browser engine commitment is final until validation is complete.
- **Never fabricate functionality.** Engineering documentation must reflect verifiable facts only.
- **Keep the app runnable throughout development.** Architecture milestones must not block on later milestones.
- **Incremental delivery.** One working, testable artifact per milestone.
- **Measure, don't claim.** Performance claims in documentation require benchmarks.

## 5. Quick facts (development machine, 2026-12-07)

| Item | Value |
|------|-------|
| OS | Windows 11 Pro, 64-bit, build 26300 (10.0.26300) |
| CPU | AMD Ryzen 7 5700X — 8 cores / 16 threads |
| RAM | ~16.25 GB |
| Disk (C:) | ~114 GB used / ~4.9 GB free (tight) |
| Engine candidate | CEF (baseline: branch `7871` / CEF 150 LTS — accepted) |
| CEF baseline under evaluation | Release branch `7871` (CEF 150 / Chromium 150 LTS) |
| Toolchain status | CMake install in progress; C++ toolchain + SDK pending (see [BUILD.md](BUILD.md)) |
