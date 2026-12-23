# MERCURY — Technical Research

**Document owner:** Principal Software Architect
**Phase:** Milestone 1 — Architecture research and validation
**Date:** 2026-12-07
**Status:** Research complete — pending architecture approval

---

## 1. Purpose and method

This document is the first deliverable of the MERCURY engineering process. Its purpose is to:

1. Inspect the Windows development environment and available tooling.
2. Conduct technical research into browser-engine embedding options.
3. Produce an architecture comparison.
4. Recommend an architecture (candidate).
5. Specify dependency and SDK requirements.
6. Identify security and maintenance risks.
7. Produce the phased implementation roadmap.

**Method notes:**

- Official documentation was used as the primary source for all technical claims (Chromium, CEF, Tauri, Electron, Brave engineering blogs, Microsoft docs).
- All findings in this document are factual and sourced; no placeholder functionality is described as complete.
- Where uncertainty remains, it is explicitly flagged as an open question or validation item.

---

## 2. Development environment assessment (as of 2026-12-07)

### 2.1 Operating system

| Item | Value |
|------|-------|
| Caption | Microsoft Windows 11 Pro |
| Version | 10.0.26300 |
| Build number | 26300 (23H2) |
| Architecture | 64-bit |
| .NET Framework CLR | 4.0.30319 (4.x) |
| Install date | 2025-06-01 |

### 2.2 Hardware

| Item | Value |
|------|-------|
| CPU | AMD Ryzen 7 5700X (8C/16T), max clock ~3.40 GHz |
| Total physical memory | ~16.25 GB (17,098,076,160 bytes) |
| Motherboard | Gigabyte B450 AORUS M |
| Virtualization extensions (Hyper-V) | Not exposed |

The 16 GB RAM ceiling is a first-class design constraint for a Chromium-based browser and drove several recommendations in [ARCHITECTURE.md](ARCHITECTURE.md).

### 2.3 Storage

| Volume | Used | Free |
|--------|------|------|
| C: | ~114 GB | ~4.9 GB |
| V: | ~236 GB | ~19.5 GB |
| X: (workspace) | ~600 GB (reported) | ~423 GB |

The C: drive is nearly full, which constrains large local downloads such as a Chromium/CEF source checkout (~50 GB+).

### 2.4 Installed tooling — findings

| Tool | Version / State | Finding | Required? |
|------|-----------------|---------|-----------|
| Windows 11 OS | 10.0.26300 | Present | — |
| winget | 1.29.380 | Present | — |
| git | 2.51.0.windows.1 | Present (V:\Git\cmd) | — |
| Node.js | 24.13.0 | Present (C:\Program Files\nodejs) | For future React/TypeScript UI layer |
| npm | 11.6.2 | Present | For future React/TypeScript UI layer |
| Rust / rustc | 1.100.1 | Present (MSVC host target) | Only if Tauri alternative is adopted |
| .NET (dotnet) | 10.0.x runtime detected; SDK not resolvable | Not usable as SDK currently | Not required for CEF path |
| Python | Not resolvable (WindowsApps stub broken) | **Missing / non-functional** | Required for CEF automated build |
| CMake | **Not found** | **Missing** | Required (CEF binary distribution / packaging) |
| Ninja | Not resolved | Likely **missing** | Required (newer CEF/Chromium branches) |
| MSVC (cl.exe / link.exe) | **Not found** | **Missing** | Required for C++ browser core |
| Visual Studio | VS Installer present at `C:\Program Files (x86)\Microsoft Visual Studio\Installer`; no IDE/workloads installed | **Missing C++ workload** | Required (VS2022 Build Tools + C++) |
| Windows SDK | `C:\Program Files (x86)\Windows Kits\10`, Include 10.0.26100.0 | Windows SDK 10.0.26100 present | May need refresh for exact CEF requirements |
| Internet access | OK (github.com, google.com, microsoft.com, chromium.org, cef-builds.spotifycdn.com reachable) | OK | — |

### 2.5 Tooling gaps (ordered for resolution)

1. **Visual Studio 2022 Build Tools (or Visual Studio 2022)** with the **Desktop development with C++** workload, or equivalent C++ build tools.
2. **Windows 10/11 SDK** version aligned to the chosen CEF release branch (see §5).
3. **CMake** (3.25 or newer recommended for CEF binary distributions).
4. **Ninja** build system.
5. **Python 3** (real installation; WindowsApps alias appears broken).

These are **manual actions** the user must perform; they are deliberately not installed silently during the research phase.

### 2.6 Environment observations relevant to the project

- **Internet:** available and nominally fast (multiple CDNs reachable).
- **RAM:** 16.25 GB — below the typical 32 GB+ recommendation for long-running Chromium browsers; design must prioritize aggressive tab suspension and low idle footprint.
- **Storage:** C: nearly full — source builds will not fit; plan artifact storage on V: or X:.

---

## 3. Browser-engine embedding options — comparison

### 3.1 Option A — CEF (Chromium Embedded Framework)

**What it is:** An open-source framework (founded 2008, Marshall Greenblatt) providing embeddable Chromium-based browser engines for third-party applications, now at CEF3 (multi-process via Chromium Content API and/or Chrome UI layer).

**Current release state (research date 2026-12-07):**

| Channel | Release branch | CEF version | Chromium version | Branch date | Windows build requirements |
|---------|----------------|-------------|------------------|-------------|----------------------------|
| Beta | `8127` | 158 | 158.0.8127.x | Nov 2026 | VS2022 17.13.4, Win SDK 10.0.28000.2270, Ninja, Win10+, ≥8GB RAM |
| Extended | `8078` | 156 | 156.0.x | Oct 2026 | VS2022 17.13.4, Win SDK 10.0.28000.2270, Ninja, Win10+, ≥8GB RAM |
| LTS | `7871` | 150 | 150.0.x | Jun 2026 | VS2022 17.13.4, Win SDK 10.0.26100.7705, Ninja, Win10+, ≥8GB RAM |

- CEF tracks even-numbered Chromium milestones; stable branches are created when a milestone enters Chromium beta.
- CEF updates are currently manual per branch; there may be lag between Chromium releases and CEF builds.
- LTS branch receives broad security fixes for roughly 9 months.
- Build tooling: `automate-git.py` (downloads depot_tools, Chromium, CEF sources; Release + Debug builds; binary distribution), `make_distrib` packaging, CMake.
- Newer branches require **Ninja** and **Clang** as default Windows compiler; GN build system required for branches ≥ 2840.

**Architectural fit for MERCURY:**

- Native C++ browser core (satisfies "C++ browser core" preference and multi-process architecture).
- Multi-process isolation (stability/security).
- Rich API for network-level request interception via `CefUrlRequestHandler` (OnBeforeRequest/OnAfterRequest/OnErrorOccurred) and custom schemes via `CefCustomSchemeRegistrar` — directly relevant to mandatory network-level ad/tracker blocking.
- Chrome runtime support (extensions, PDF, print preview) when using Views framework.
- CEF1 and CEF2 are discontinued; CEF3 is the supported path.

**Risks / open items:** heavy toolchain (VS2022 + C++ workload + Windows SDK + CMake + Ninja + Python + depot_tools); long first build; API version churn.

### 3.2 Option B — Tauri v2 with OS WebView2 (Rust backend)

**What it is:** Tauri v2 uses the OS-native webview by default — WebView2 (Chromium-based) on Windows, WKWebView on macOS, WebKitGTK on Linux. No bundled engine; Evergreen WebView2 runtime preinstalled on Windows 10 1803+ and updated via Windows Update / Microsoft Edge updater; a fixed-version runtime (~120 MB) may be bundled.

**Measured characteristics (multiple sources):**

| Metric | Tauri v2 | Electron |
|--------|----------|----------|
| Binary size | 3–15 MB (engine not bundled) | 120–200 MB+ (bundled Chromium + Node) |
| Idle RAM | 20–100 MB | 100–300 MB+ |
| Cold start | < 200 ms | 2–5 s |
| Backend language | Rust | Node.js |

**Fit for MERCURY:**

- Very attractive on size, memory, startup — matches "speed without compromise" positioning strongly.
- **Open technical risk:** WebView2 exposes no equivalent of Chromium's network delegate / request interception API for ad blocking at the network layer; Brave's approach (Rust network delegate proxying) would need re-implementation on top of WebView2, likely via custom protocol or proxy. This is a significant design cost and may disqualify or reshape the design.
- Extension support (Chrome Web Store MV3) is substantially harder via Tauri than via CEF.
- All browser functionality beyond rendering (history DB, ad block lists, tab groups) would be built natively in Rust — possible but re-implements much of what Chromium provides.

### 3.3 Option C — Electron

**What it is:** Chromium + Node.js runtime bundled with the app.

**Fit:** Poor. Electron bundles a full Chromium (120–200 MB+), Node runtime, and imposes Electron-specific lifecycle. Manifest V3 restricts `webRequest` blocking — a poor foundation for a browser whose headline feature is built-in network-level ad blocking. Startup (2–5 s) and memory (100–300 MB idle) conflicts with product goals.

**Disposition for MERCURY:** Rejected for the initial architecture; retained as fallback only for a stripped-down prototype.

### 3.4 Option D — Building Chromium directly

**What it is:** Chromium source via depot_tools / GN / Clang; build CEF or embed content API directly.

**Fit:** Maximum control; unacceptable cost at current stage (multi-month effort, GN migration required, ~50 GB source, ≥8 GB RAM build machine). Rejected for milestone 1; revisit only if CEF cannot meet requirements.

### 3.5 Comparison matrix (research conclusion)

| Criterion | CEF | Tauri v2 + WebView2 | Electron | Direct Chromium |
|-----------|-----|---------------------|----------|-----------------|
| Security isolation (multi-process) | Strong | Strong (renderer isolation via WebView2) | Strong | Strong |
| Network-level blocking capability | **High (CefUrlRequestHandler)** | Low–Medium (no native net-delegate equivalent) | Medium (MV3-limited) | High (native) |
| Engine currency / LTS security support | Good (LTS 150, ~9 mo support) | Good (OS-provided engine) | Good | Best (own source) |
| Build complexity | High | Low-Medium | Low-Medium | Very High |
| Memory footprint (idle) | High (~150–300 MB engine) | Low (20–100 MB) | High (100–300 MB) | High |
| Startup time | ~2–4 s | <200 ms | 2–5 s | ~2–5 s |
| Extension support | Yes (Chrome MV3 runtime) | Limited / custom | Yes (MV3) | Partial |
| Team/effort fit for MERCURY | High (C++ core needed) | Medium (Rust core needed) | Low (JS) | Very High |
| Privacy-control fidelity | High | Medium | Medium | High |

**Research conclusion:** CEF remains the recommended primary candidate: it is the only option that simultaneously provides a native C++ browser core, true multi-process isolation, and first-class network-layer request interception — the technical prerequisite for the mandatory built-in ad/tracker blocking pillar. Tauri remains a credible fallback if the C++ toolchain cost proves disproportionate.

---

## 4. Feature-specific technical research

### 4.1 Built-in ad and tracker blocking

- **Network-level blocking:** Feasible in a CEF-based browser through CEF request-handling APIs (`CefUrlRequestHandler` with `OnBeforeRequest`, custom schemes). Precedent: Brave's Shields use a native network-layer delegate (`BraveProxyingURLLoaderFactory`) that intercepts before the renderer; blocking occurs deep in the network stack rather than via page JS. MERCURY should mirror this architecture pattern in CEF.
- **Cosmetic filtering:** Apply CSS/element hiding via render-process observers / injected user stylesheet after network-level allow/block decisions.
- **Filter lists:** Adblock Plus (ABP) syntax engine; default lists (EasyList, etc.), user-added custom lists, per-site exceptions, blocking statistics persisted locally.
- **Malicious domain protection:** integrate/recommend Chromium Safe Browsing signals plus MERCURY-owned malicious-domain list; user-facing toggle.
- **Stats:** store blocked-request counts per domain/site in SQLite.

### 4.2 Speed and performance

- Multi-process model gives process-level isolation and suspension capability (`CefBrowserHost` shutdown/close semantics).
- Tab suspension → renderer teardown/close; background throttling via Chromium policy.
- Session restore: persist per-tab navigation history and group metadata in SQLite + in-memory state.

### 4.3 Advanced tab groups

- Represent groups in MERCURY's own data model (group name, color, tab IDs); map groups onto Chromium browser/tab objects.
- "Close all tabs in group without deleting group" → shutdown/close associated browsers while preserving group metadata.

### 4.4 Website-specific history controls

- Record/pause/delete history; pause must not clear cookies/logins (design requirement).
- Domain and subdomain rules; optional path-level rules — model as granular rules in storage.

### 4.5 Strict privacy and security

- Tracking protection: third-party cookie restrictions, fingerprinting mitigations (canvas randomization etc.), DoH (DNS over HTTPS) configuration, HTTPS-first upgrades.
- Site permissions, private browsing, sandbox, no mandatory telemetry/accounts.
- Local-first data storage (SQLite), user-controlled.

---

## 5. Dependency and SDK requirements (Windows, CEF path)

| Component | Required version / band | Source | Dev machine status | Action |
|-----------|--------------------------|--------|--------------------|--------|
| CEF release branch (candidate) | `7871` (CEF 150 / Chromium 150 LTS) or `8127` (CEF 158 / Chromium 158) | cef-builds.spotifycdn.com | — | Select at approval |
| Build toolchain | VS2022 (17.13.4) with C++ workload | Microsoft | **Missing** | Manual install |
| Windows SDK | 10.0.26100.7705 (LTS branch) / 10.0.28000.2270 (newer branches) | Microsoft | 10.0.26100 present | Refresh/verify |
| Compiler | MSVC via VS C++ workload | Microsoft | **Missing** | Manual install |
| Build system | CMake ≥ 3.25, Ninja | cmake.org / ninja-build.org | **Missing** | Manual install |
| Python | Python 3.x | python.org | **Broken** | Manual install |
| depot_tools / automate-git.py | Latest master | GitHub chromiumembedded/cef | — | Download |
| Node.js | 24.x | nodejs.org | Present (24.13.0) | — |
| Git | ≥ 2.51 | git-scm | Present | — |
| CEF binary distribution | via automated build or manual download | cef-builds.spotifycdn.com | — | Build step |

### 5.1 Manual actions required before architecture approval (recommended sequence)

1. Install **Visual Studio 2022 Build Tools** (or Visual Studio 2022) with **Desktop development with C++** workload.
2. Install/verify **Windows 10/11 SDK** (10.0.26100.7705 for LTS branch `7871`).
3. Install **CMake** (≥ 3.25) and **Ninja**.
4. Install a working **Python 3** installation.
5. Confirm disk space on a drive with ≥ 60 GB free for source builds (C: currently ~4.9 GB free).

These installs are user-driven and intentionally not executed during the research milestone.

---

## 6. Security and maintenance risks (research findings)

### 6.1 Security risks

- **Build-time:** Building Chromium/CEF requires compiling a very large C++ codebase; supply-chain risk is reduced by using CEF's automated GitHub-based build flow rather than manual downloads, but source integrity must be verified (commit hashes in version strings).
- **Runtime:** Chromium sandbox on Windows requires proper setup (CEF documents sandbox setup); must be validated for the shipped binary.
- **Signing:** No code-signing certificate present; Windows SmartScreen warnings expected for unsigned builds; timestamping and EV certificate considerations for release.
- **Privacy-by-design:** no mandatory telemetry; local-only storage; encryption at rest recommendations for future.
- **Update:** CEF branch support windows (~9 months for LTS) require disciplined update cadence.

### 6.2 Maintenance risks

- **Engine drift:** CEF/Chromium release cadence (~4-week milestones) requires periodic branch updates; API churn between branches; release branches freeze API.
- **Build fragility:** VS2022 17.13.4 + specific SDK bands + Ninja + Clang default; automated build tooling mitigates.
- **RAM pressure:** 16 GB local machine informs target hardware expectations; tab suspension must be a first-class feature.
- **Documentation drift:** CEF API changes require doc updates.

---

## 7. Validation criteria before architecture commitment

The following must be validated before a final architecture decision is made:

1. CEF release branch selection (`7871` LTS vs `8127` Beta) and resulting build feasibility on the dev machine after manual installs.
2. Tauri/WebView2 alternative viability (network-layer blocking design) — if blocked, CEF is de-risked.
3. WebView2 Evergreen runtime presence and update behavior on target user machines.
4. RAM/performance baselines once a hello-world CEF build runs.
5. Ad-blocking interception feasibility via CEF `CefUrlRequestHandler` (proof of concept).

---

## 8. Open questions

1. CEF branch: LTS (`7871`, CEF 150) or Beta (`8127`, CEF 158)? (Recommendation: LTS for stability, Beta for latest security.)
2. Final architecture: CEF (recommended) vs Tauri/WebView2 (fallback)?
3. UI engine binding: React/TS in renderer process via IPC vs custom bridge (to be decided in milestone 2/3).
4. History storage: use Chromium history integration or MERCURY-owned SQLite store? (Research suggests MERCURY-owned store with granular rules.)
5. Update distribution mechanism (MSIX/Squirrel/Inno/NSIS) — decision pending milestone 11.
6. Code signing / EV certificate — pending release phase.

---

## 9. Sources consulted (research)

- CEF Documentation — branches and building: https://chromiumembedded.github.io/cef/branches_and_building.html
- CEF Documentation — architecture: https://chromiumembedded.github.io/cef/architecture.html
- CEF downloads / Spotify automated builder: https://cef-builds.spotifycdn.com/index.html
- Brave engineering: BraveProxyingURLLoaderFactory, Shields architecture (brave/brave-core GitHub).
- Tauri v2 documentation and engineering sources (WebView2 runtime usage, sizes, startup).
- Electron release documentation and MV3 WebRequest limitations.
- Microsoft developer documentation (Visual Studio C++ workload, Windows SDK).
- Local environment inspection (Windows 11 build 26300, tool availability).

---

## 10. SQLite persistence layer research (Milestone 9)

- **SQLite version vendored:** SQLite amalgamation 3.50.0400 (`sqlite3.c`, `sqlite3.h`), placed under `third_party/sqlite/` and compiled into the `mercury.exe` target via CMake.
- **Why not a system SQLite?** No SQLite installation is guaranteed on the Windows dev machine; vendoring removes the DLL dependency and keeps the build self-contained.
- **Storage design:** one database file (`mercury.db`) in the data directory, opened with `SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE`.
- **Schema:** `settings` (key/value), `tabs`, `groups`, `history_entries`, `history_rules`, `history_state` (integer key/value) and `permissions` (origin, permission, allowed).
- **Bulk saves** (tabs, groups, history entries, rules) run in `BEGIN IMMEDIATE`/`COMMIT` transactions; single-value writes (settings, state, permissions) are single statements.
- **Migration:** legacy text files (`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`, `performance.txt`, `privacy.txt`, `permissions.txt`) are imported on first run; afterwards the database is the source of truth.
- **Private tabs** remain excluded from the `tabs` table.
- **Constraints observed during implementation:** the project builds without C++ exception handling (`/EHsc` off), so no `try/catch` is used in persistence code; `std::stoll` on legacy values is replaced with `strtol`-based parsing where needed.
- See [ARCHITECTURE.md](ARCHITECTURE.md) (storage layer section) and [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) (ADR-0004).
