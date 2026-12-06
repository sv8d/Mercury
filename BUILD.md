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
| Visual Studio | 2022 (17.13.4) with C++ workload | Build Tools sufficient; **VS 2022 BuildTools 17.14 install attempted 2026-12-07** (winget `--force` reported "Successfully installed") — filesystem verification inconclusive; not yet confirmed present |
| Windows SDK | 10.0.26100.7705 (CEF branch 7871) / 10.0.28000.2270 (branches ≥ 8037) | Via Visual Studio installer or standalone |
| CMake | ≥ 3.25 | ✅ **Installed 2026-12-07** — CMake 4.4.4 (`C:\Program Files\CMake\bin\cmake.exe`) |
| Ninja | latest | ✅ **Installed 2026-12-07** — Ninja 1.13.2 |
| Python | Python 3.x | ✅ **Installed 2026-12-07** — Python 3.12.10 (`C:\Users\souli\AppData\Local\Programs\Python\Python312\python.exe`); WindowsApps aliases were broken |
| Git | ≥ 2.51 | Checkout CEF repo |
| Node.js | 24.x | Future UI layer (not required for C++ core) |

## 3. Manual installation actions (user-executed)

Completed during Milestone 2 preparation (2026-12-07):

1. Install **Visual Studio 2022 Build Tools** (or Visual Studio 2022) with the **Desktop development with C++** workload. *(Attempted via winget 2026-12-07 — reported success, install location unconfirmed; not yet verified)*

2. Install/verify the **Windows 10/11 SDK** component.

3. Install **CMake** (3.25+) — ✅ installed (CMake 4.4.4).
4. Install **Ninja** — ✅ installed (Ninja 1.13.2).
5. Install a functioning **Python 3** installation — ✅ installed (Python 3.12.10; use `C:\Users\souli\AppData\Local\Programs\Python\Python312\python.exe`).
6. Free disk space on a drive with ≥ 60 GB available (C: currently ~4.3 GB free).

Installers can be invoked via winget or the Microsoft Visual Studio Installer (`vs_installer.exe`).

## 4. Engine acquisition (proposed)

- CEF release branch: `7871` (CEF 150 / Chromium 150 LTS) — proposed baseline.
- Tool: `cef-builds.spotifycdn.com` automated builder (`automate-git.py`):

```bash
python automate-git.py --download-dir=<path> --branch=7871 --x64-build --no-update
```

- Packaging: `make_distrib` (bat/sh), then CMake packaging.

## 5. Build commands (proposed)

```bash
# after installs
python automate-git.py --download-dir=C:\cef-builds --branch=7871 --x64-build
cd C:\cef-builds\chromium\src\cef
.\Release\make_distrib.bat   # or ./make_distrib.sh --ninja-build
```

## 6. First milestone verification

- Build produces a minimal CEF browser window (adapted from CEF simple browser).
- Navigation works (about:blank, a test site).
- No ad-blocking logic yet (Milestone 5).

## 7. Out of scope for Milestone 2

- Ad-blocking logic (Milestone 5).
- Installer (Milestone 11).
- Code signing (Milestone 11).

## 8. Troubleshooting notes (research)

- Build requires ≥ 8 GB RAM and Ninja.
- Newer branches default to Clang on Windows; GN for branches ≥ 2840.
- CEF Windows deployment target: Windows 10+.
- 2026-12-07: VS 2022 Build Tools automated install attempts (winget `--force`, bootstrapper, installer) inconclusive — no install artifacts verified on disk; treat C++ toolchain setup as pending until manually confirmed.

## 9. Changelog

- 2026-12-07: Initial document created from Milestone 1 research.
- 2026-12-07: Updated during Milestone 2 preparation — CMake 4.4.4, Ninja 1.13.2, Python 3.12 installed; VS 2022 BuildTools (VCTools) install attempted via winget 2026-12-07 (reported success, unverified).
