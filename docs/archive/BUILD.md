# MERCURY — Build and Development Environment

**Status:** Draft (Milestone 2 — in progress; install actions updated 2026-12-07)
**Date:** 2026-12-07

---

## 1. Overview

This document lists the build prerequisites for the CEF-based MERCURY browser foundation and the manual actions required before a first build can be attempted.

For the full research context see [TECHNICAL_RESEARCH.md](TECHNICAL_RESEARCH.md).

## 2. Prerequisites

| Requirement | Version / band | Notes |
|-------------|----------------|-------|
| OS | Windows 11 Pro 64-bit (10.0.26300) | Windows 10+ supported per CEF |
| RAM | ≥ 8 GB (16 GB installed) | CEF build requires ≥ 8 GB |
| Disk | ≥ 60 GB free for source builds | C: has ~4.9 GB free — may need relocation |
| Visual Studio | 2022 Build Tools 17.14.45 with C++ workload | ✅ **Installed at `X:\VSBuildTools`** — MSVC 14.44.35207 / `cl.exe` 19.44.35230.0 confirmed 2026-12-10 (winget chose X: due to low C: space) |
| Windows SDK | 10.0.26100.7705 (CEF branch 7871) / 10.0.28000.2270 (branches ≥ 8037) | Via Visual Studio installer or standalone |
| CMake | ≥ 3.25 | ✅ **Installed 2026-12-07** — CMake 4.4.4 (`C:\Program Files\CMake\bin\cmake.exe`) |
| Ninja | latest | ✅ **Installed 2026-12-07** — Ninja 1.13.2 |
| Python | Python 3.x | ✅ **Installed 2026-12-07** — Python 3.12.10 (`C:\Users\souli\AppData\Local\Programs\Python\Python312\python.exe`); WindowsApps aliases were broken |
| Git | ≥ 2.51 | Checkout CEF repo |
| Node.js | 24.x | Future UI layer (not required for C++ core) |

## 3. Manual installation actions (user-executed)

Completed during Milestone 2 preparation (2026-12-07):

1. Install **Visual Studio 2022 Build Tools** with the **Desktop development with C++** workload — ✅ **Installed** at `X:\VSBuildTools` (confirmed via `vswhere.exe`: instance `e852851a`, version 17.14.37906.3).

2. Install/verify the **Windows 10/11 SDK** component.

3. Install **CMake** (3.25+) — ✅ installed (CMake 4.4.4).
4. Install **Ninja** — ✅ installed (Ninja 1.13.2).
5. Install a functioning **Python 3** installation — ✅ installed (Python 3.12.10; use `C:\Users\souli\AppData\Local\Programs\Python\Python312\python.exe`).
6. Free disk space on a drive with ≥ 60 GB available (C: currently ~4.3 GB free).

Installers can be invoked via winget or the Microsoft Visual Studio Installer (`vs_installer.exe`).

## 4. Engine acquisition (validated path)

- CEF baseline: branch `7871`, version `150.0.25+g326fdac+chromium-150.0.7871.290`, stable channel.
- Prebuilt "standard" binary distribution downloaded from `cef-builds.spotifycdn.com` to `X:\cef\cef_binary_150_windows64.tar.bz2` (347,147,113 bytes).
- SHA1 verified: `d1da77c9b6675dde032d15b3b28748c1f2117d6a` (exact match to the CEF build index).
- Extracted to `X:\cef\cef_binary_150.0.25+g326fdac+chromium-150.0.7871.290_windows64`.
- Full source-build path via `automate-git.py --download-dir=<path> --branch=7871 --x64-build` remains available for future engine patching.

## 5. Build commands (validated)

Validated helper script: `X:\cef\build_cefsimple.bat` — sets up MSVC x64 via `vcvars64.bat`, configures CMake with Ninja, builds `cefsimple`.

```bat
cmd.exe /c "X:\cef\build_cefsimple.bat"
```

Equivalent manual commands:

```bat
call X:\VSBuildTools\VC\Auxiliary\Build\vcvars64.bat
"C:\Program Files\CMake\bin\cmake.exe" -S "X:\cef\cef_binary_150.0.25+g326fdac+chromium-150.0.7871.290_windows64" -B "X:\cef\build_cefsimple" -G Ninja -DCMAKE_BUILD_TYPE=Release
"C:\Program Files\CMake\bin\cmake.exe" --build "X:\cef\build_cefsimple" --target cefsimple
```

Result 2026-12-10: **220/220 build steps succeeded, `BUILD_OK`**. Warnings observed (non-fatal): ATL not supported by VC install; Doxygen not installed.

## 6. First milestone verification (validated 2026-12-10)

- `cefsimple.exe` built at `X:\cef\build_cefsimple\tests\cefsimple\Release\cefsimple.exe` with all CEF runtime resources (libcef.dll, .pak files, locales).
- Runtime smoke test: process launched with `https://example.com`; **6 processes** observed via Win32_Process:
  - browser (`cefsimple.exe`, PID 2204)
  - 2 renderers (`--type=renderer`)
  - GPU (`--type=gpu-process`)
  - 2 utility (`--type=utility`)
- Test processes terminated after validation.
- This confirms CEF's multi-process topology is functional on the target machine.

### MERCURY host build (Milestone 2 deliverable)

```bat
cmd.exe /c "X:\mercury\tools\build_mercury.bat"
```

- Output: `X:\mercury_build\Release\mercury.exe` (+ CEF runtime files copied next to it).
- Build succeeded 2026-12-10: `MERCURY_BUILD_OK`, manifest embedded via `mt.exe`, LPAC ACLs applied for sandbox.
- Run: `mercury.exe --url=https://example.com`.
- Verified: 6-process topology; window title “MERCURY - Example Domain”.

## 7. Out of scope for Milestone 2

- Ad-blocking logic (Milestone 5).
- Installer (Milestone 11).
- Code signing (Milestone 11).

## 8. SQLite persistence layer (Milestone 9)

- The SQLite amalgamation (`sqlite3.c`, `sqlite3.h`) is vendored under `third_party/sqlite/` and compiled into the `mercury.exe` target via `CMakeLists.txt`.
- No system SQLite installation is required; the build is self-contained.
- All persisted state (tabs, groups, history entries, history rules, history state, settings, permissions) lives in `<data_directory>/mercury.db`.
- The legacy text files (`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`, `performance.txt`, `privacy.txt`, `permissions.txt`) are imported on first run; afterwards the database is the source of truth.
- Validation: run `mercury.exe` from a directory containing the legacy files; inspect `mercury.db` with any SQLite viewer (e.g., Python `sqlite3` module).

## 9. Troubleshooting notes (research)

- Build requires ≥ 8 GB RAM and Ninja.
- Newer branches default to Clang on Windows; GN for branches ≥ 2840.
- CEF Windows deployment target: Windows 10+.
- 2026-12-07: VS 2022 Build Tools automated install attempts (winget `--force`, bootstrapper, installer) inconclusive — no install artifacts verified on disk; treat C++ toolchain setup as pending until manually confirmed.

## 10. Changelog

- 2026-12-07: Initial document created from Milestone 1 research.
- 2026-12-07: Updated during Milestone 2 preparation — CMake 4.4.4, Ninja 1.13.2, Python 3.12 installed; VS 2022 BuildTools (VCTools) install attempted via winget 2026-12-07 (reported success, unverified).
- 2026-12-10: Toolchain confirmed at `X:\VSBuildTools` (MSVC 14.44.35207). CEF 150.0.25 standard binary verified and extracted; `cefsimple` built (220/220) and runtime smoke test passed with multi-process topology. Validated setup/build commands documented.
- 2026-12-10: MERCURY C++ host implemented (`src/app/`, `CMakeLists.txt`, manifests, `tools/build_mercury.bat`); build and runtime smoke test passed.
- 2026-12-11: SQLite persistence layer documented (vendored amalgamation under `third_party/sqlite/`, `mercury.db` schema, legacy file import).
