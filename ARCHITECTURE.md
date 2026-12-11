# MERCURY — Proposed Architecture

**Status:** PROPOSED (pending architecture approval — Milestone 1)
**Date:** 2026-12-07

---

## 1. Purpose of this document

This document describes the proposed target architecture for MERCURY. It is based on research documented in [TECHNICAL_RESEARCH.md](TECHNICAL_RESEARCH.md) and is subject to change after architecture approval and subsequent milestone implementation.

It covers:

- Browser engine integration approach.
- Internal layered architecture.
- Process topology.
- Threading model.
- Key component responsibilities.
- SQLite storage layer (implemented in Milestone 9).

---

## 2. Proposed architecture decision

### 2.1 Engine decision (candidate)

| Aspect | Proposed |
|--------|----------|
| Browser engine | **CEF (Chromium Embedded Framework) release branch `7871` (CEF 150 / Chromium 150 LTS)** as baseline; branch `8127` (CEF 158) as upgrade path. |
| Alternative rejected/being evaluated | Tauri v2 + OS WebView2; Electron; direct Chromium build. |
| Browser core language | **C++** (via CEF C/C++ API; libcef + libcef_dll_wrapper). |
| UI layer language | **React + TypeScript** (renderer-side, communicating via CEF IPC / injected JS bridge). |

### 2.2 Layered architecture (proposed)

```
┌────────────────────────────────────────────────────────────┐
│ Presentation Layer                                          │
│   React + TypeScript UI (toolbar, tab strip, menus,       │
│   settings, history UI, ad-block UI, groups UI)           │
└───────────────▲───────────────────────────────▲───────────┘
                │ CEF IPC / postMessage bridge       │ events
┌───────────────┴───────────────────────────────┴───────────┐
│ Browser Application Layer (C++ — libcef host side)        │
│   CefApp / CefContext / CefBrowserHost implementations    │
│   CefClient, CefBrowser, CefNavigationHandler,           │
│   CefUrlRequestHandler, CefContextMenu, CefDownload,     │
│   CefAuth, CefWindow, CefSchemeRegistry                  │
└───────────────▲───────────────────────────────▲───────────┘
                │ native calls                    │ events
┌───────────────┴───────────────────────────────┴───────────┐
│ Feature Services (C++, browser process)                   │
│   AdBlockingService · HistoryService · PrivacyService    │
│   PerformanceService · SettingsService · TabGroupSvc     │
└───────────────▲───────────────────────────────────────────┘
                │ persistence
┌───────────────┴───────────────────────────────┐
│ Storage Layer                                │
│   SQLite (WAL) — history, rules, groups,       │
│   blocked stats, settings                      │
└───────────────────────────────────────────────┘
```

### 2.3 Process topology (proposed)

- **Browser process:** owns UI, orchestration, storage, feature services, network request decisions.
- **Utility process:** optional; used by CEF for cache/storage helpers.
- **Renderer processes:** one per tab/site (multi-process default).
- **GPU process:** compositing (handled by CEF/Chromium).

Ad-blocking decision (`CefUrlRequestHandler::OnBeforeRequest`) is made in the browser process network path, before the resource reaches a renderer — mirroring Brave's network-layer approach.

### 2.4 Threading model (proposed)

- UI thread: window/tabs/UI updates.
- IO thread: CEF internal IO.
- Render threads: per renderer.
- Cross-thread calls via `CefPostTask`; never block UI thread.

### 2.5 Communication between UI and browser core

- Primary: CEF IPC (CefBrowserHost/frame-level messages) plus C++ callback → C#/React bridge.
- Secondary: injected JS (`window.mercury` / DevTools protocol) for UI<->page communication.
- Design decision deferred in later milestones; must preserve non-blocking patterns.

### 2.6 Key CEF integration points for MERCURY pillars

| Pillar | CEF integration point |
|--------|------------------------|
| Ad/tracker blocking | `CefUrlRequestHandler` (network-level), custom schemes, cosmetic filter application via render process observers / injected CSS |
| Tab groups | Multiple `CefBrowser` instances per group; group metadata in our storage |
| History controls | MERCURY-owned SQLite history store + granular rules |
| Privacy/security | CEF settings (proxy/DoH where exposed), third-party cookie handling, sandbox |
| Performance | Browser shutdown / renderer close for suspension; session persistence |

---

## 3. Security architecture constraints (proposed)

- Chromium multi-process sandbox retained (CEF-provided).
- Sandboxing setup to be validated per CEF docs before milestone 2.
- No mandatory telemetry; local-only data.
- Signing and update strategy deferred to milestone 11.

## 4. Consequences of the proposed architecture

- Native C++ browser core is required → milestone 2 (browser foundation) must include a minimal CEF host (e.g., adapted CEF simple browser) before UI work.
- Ad-blocking cannot be implemented purely in UI; requires browser-process service.
- Tab-group semantics require careful handling of browser lifecycle.

## 5. Open architecture questions

1. CEF branch final selection.
2. React/TS integration pattern with CEF threads.
3. History store design.
4. Update distribution mechanism.

## 6. Storage layer (implemented in Milestone 9)

All persisted state lives in a single SQLite database, `<data_directory>/mercury.db`, owned by `src/storage/database.{h,cc}` (vendored SQLite amalgamation under `third_party/sqlite`).

Schema tables:

| Table | Contents |
|-------|----------|
| `settings` | key/value policy settings (performance, privacy) |
| `tabs` | tab id, url, title, group id (private tabs excluded) |
| `groups` | group id, name, color, collapsed flag |
| `history_entries` | timestamped url/title history entries |
| `history_rules` | rule action (block/autodelete), domain, path |
| `history_state` | integer keys: `paused`, `temp_until`, `blocked` |
| `permissions` | origin, permission name, allowed flag |

Subsystems (TabManager, HistoryService, PerformanceManager, PrivacyEngine) load and save through this layer. Legacy text files (`session.txt`, `history.txt`, `history_rules.txt`, `history_state.txt`, `performance.txt`, `privacy.txt`, `permissions.txt`) are imported on first run; afterwards the database is the source of truth. See [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) (ADR-0004).
