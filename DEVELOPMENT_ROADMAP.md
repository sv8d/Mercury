# MERCURY — Development Roadmap

**Status:** Draft
**Phase:** Milestone 1 — research

---

## 1. Milestones (as defined by the master project prompt)

| # | Milestone | Focus | Gate |
|---|-----------|-------|------|
| 1 | Architecture research and validation | Deliver this documentation set; no code committed | **Pending approval** |
| 2 | Browser foundation | Minimal CEF host (C++), navigation, UI shell | Working testable app |
| 3 | Interface and design system | Visual language, components | Working testable app |
| 4 | Tab and group management | Groups, persistence | Working testable app |
| 5 | Ad and tracker blocking | Network + cosmetic + stats | Working testable app |
| 6 | History Rules Engine | Pause/delete/rules | Working testable app |
| 7 | Privacy and security engine | DoH, cookies, fingerprinting, permissions | Working testable app |
| 8 | Performance manager | Suspension, throttling, restore | Working testable app |
| 9 | Database and session persistence | SQLite schema, sessions | Working testable app |
| 10 | Testing and optimization | Automated tests, benchmarks | Working testable app |
| 11 | Windows packaging and distribution | Installer, signing, update | Release candidate |

## 2. Phased implementation roadmap (derived mapping)

### Phase 0 — Research and validation (current)

- Environment assessment, engine comparison, recommendations, documentation. ✅ (this phase)

### Phase 1 — Browser foundation

- CEF integration (candidate branch TBD), minimal window, navigation, IPC.
- Manual installs: VS2022 Build Tools + C++ workload, Windows SDK, CMake, Ninja, Python 3.

### Phase 2 — Interface and design system

- React + TS shell: toolbar, tab strip, address bar, menus.

### Phase 3 — Tab and group management

- Groups, persistence, close-group semantics.

### Phase 4 — Ad and tracker blocking

- Ad blocking service, filter lists, stats.

### Phase 5 — History Rules Engine

- History store, pause/auto-delete, domain/path rules.

### Phase 6 — Privacy and security engine

- Privacy features, DoH, cookie controls.

### Phase 7 — Performance manager

- Suspension, throttling, session restore.

### Phase 8 — Database and session persistence

- SQLite, migrations, sessions.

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
