# MERCURY — Feature Specification

**Status:** Draft (derived from Milestone 1 research + master product prompt)
**Phase:** Milestone 1 — research

---

## 1. Scope

This document specifies the functional requirements for the five product pillars, plus constraints introduced during architecture research.

## 2. Product pillars and requirements

### A. Built-in ad and tracker blocking

| ID | Requirement | Research note |
|----|-------------|---------------|
| A1 | Network-level advertising blocking | Feasible via CEF network request interception (CefUrlRequestHandler) / Brave-style network delegate pattern. |
| A2 | Tracker blocking | Same mechanism; third-party request filtering. |
| A3 | Cosmetic filtering | CSS/element hiding layered after network decision. |
| A4 | Third-party request filtering | Part of A1/A2. |
| A5 | Custom filter lists | ABP-syntax engine; user-added lists. |
| A6 | Malicious-domain protection | Safe Browsing + MERCURY list. |
| A7 | Per-site exceptions | User overrides + site exception API. |
| A8 | Blocking statistics | Local counters, SQLite. |

### B. Speed and performance

| ID | Requirement | Research note |
|----|-------------|---------------|
| B1 | Fast startup | Engine footprint target; CEF or WebView2. |
| B2 | Fast navigation | Engine-level; measure. |
| B3 | Efficient memory usage | Tab suspension design (CEF renderer close). |
| B4 | Tab suspension | Map to browser/renderer lifecycle. |
| B5 | Background throttling | Chromium policy. |
| B6 | Progressive session restoration | Custom session persistence + group metadata. |

### C. Advanced tab groups

| ID | Requirement | Research note |
|----|-------------|---------------|
| C1 | Persistent groups | Metadata in storage. |
| C2 | Custom names/colors | UI + storage. |
| C3 | Collapsible groups | UI. |
| C4 | Group-level actions | Close all tabs = shutdown browsers, keep metadata. |
| C5 | Restoration | Storage + session. |

### D. Website-specific history controls

| ID | Requirement | Research note |
|----|-------------|---------------|
| D1 | Record / pause / auto-delete history | MERCURY-owned store. |
| D2 | Temporary pause | Time-bound / toggle. |
| D3 | Domain and subdomain rules | Granular matching. |
| D4 | Path-level rules | Granular matching. |
| D5 | Pause must not clear cookies/logins | Design requirement. |

### E. Strict privacy and security

| ID | Requirement | Research note |
|----|-------------|---------------|
| E1 | Tracking protection | Third-party cookie restrictions, fingerprinting mitigations. |
| E2 | HTTPS-first, DoH | Engine/network config. |
| E3 | Site permissions, private browsing | CEF APIs. |
| E4 | No mandatory telemetry/accounts | Local-first. |
| E5 | Chromium sandboxing | Validate per CEF sandbox docs. |

## 3. Out of scope for Milestone 1

- Installer packaging (Milestone 11).
- Auto-update (Milestone 11).
- First-run experience polish (later milestones).
- Mobile (out of scope by product definition).

## 3a. Persistence (implemented in Milestone 9)

All persisted state (tabs, groups, history entries, history rules, history state, settings, permissions) is stored in a single SQLite database (`mercury.db` in the data directory) via the `src/storage/database.{h,cc}` layer. Legacy text files are imported on first run. Private tabs are excluded from persistence. Details: [ARCHITECTURE.md](ARCHITECTURE.md) (§6) and [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) (ADR-0004).

## 4. Traceability

Each pillar maps to a component in [ARCHITECTURE.md](ARCHITECTURE.md) and an implementation milestone in [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

## 5. Success criteria for research phase

- Architecture approved by stakeholder.
- Dependencies installable on dev machine.
- Minimal CEF browser builds and runs.
