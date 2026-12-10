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

## [Unreleased]

- Pending: MERCURY C++ browser host, UI shell, and subsequent milestones.
