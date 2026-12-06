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

## [Unreleased]

- 2026-12-07: Architecture approved (ADR-0001 accepted); Milestone 1 research deliverables finalized. Milestone 2 (Browser foundation) preparation started.
