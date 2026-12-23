# MERCURY — Target Architecture (Proposal)

**Status:** PROPOSED — awaiting approval. Nothing here has been implemented.
**Date:** 2026-12-17
**Basis:** [BROWSER_FOUNDATION_RESEARCH.md](BROWSER_FOUNDATION_RESEARCH.md) and [BROWSER_COMPARISON.md](BROWSER_COMPARISON.md)
**Rule:** every decision in this document is reversible until a migration phase is approved.

---

## 1. Requirements this architecture must satisfy

1. **Inherit a complete browser.** No re-implementation of rendering, networking, tabs,
   bookmarks, history storage, downloads, extensions, passwords, autofill, profiles,
   DevTools, permissions, or settings infrastructure.
2. **Own the experience.** Branding, visual identity, layout, interaction model, and
   MERCURY-specific features live in MERCURY-owned code.
3. **Own history control.** Per-tab and per-site pause/resume with the precedence defined in
   the product brief, without touching cookies, logins, or site storage.
4. **Be fast.** Startup, navigation, tab switching, and idle resource use are measurable
   requirements, not aspirations.
5. **Be maintainable.** A small team must be able to track upstream security updates.
6. **Protect user data.** No destructive migration. Backups before any change.

---

## 2. Foundation decision (proposed)

**Adopt a Firefox-based fork: Zen Browser as the UI/design base (Floorp as the feature-rich
alternative), gated on the performance bake-off.**

The architecture below is written for that path. Appendix A describes how it changes if the
bake-off selects the Chromium path (Brave). Appendix B covers the CEF fallback.

Why this base for *architecture* (not just product) reasons:

- The browser chrome is web technology (XUL/CSS/JS), so MERCURY's design system and history
  UI are ordinary front-end code, not C++ Views widgets.
- The engine, profile, extension, password, and session infrastructure already exist and are
  maintained by Mozilla.
- MERCURY's own additions can be isolated in one browser-process service plus theme and UI
  files, keeping the upstream delta small and reviewable.
- MPL-2.0 permits MERCURY-owned files to remain private while changes to upstream files are
  published.

---

## 3. Architecture principles

- **Upstream first.** Any behavior Firefox already provides is configured or extended, never
  re-implemented.
- **One MERCURY-owned layer.** MERCURY code lives in clearly named directories and modules;
  upstream files are patched only where an extension point does not exist, and every patch is
  documented and minimal.
- **Browser process owns policy and storage.** Content processes never open MERCURY's
  database. Policy is evaluated in the parent process.
- **History policy is separate from site data.** The history subsystem only gates Places
  visit insertion. It never reads or writes cookies, logins, storage, service workers, or
  cache.
- **Measure before optimizing.** Performance budgets are enforced by a harness, not by
  intuition.
- **No new background services.** MERCURY adds no process, daemon, or telemetry service.
- **Everything reversible.** Migration keeps the old application and database intact.

---

## 4. System overview

```
┌──────────────────────────────────────────────────────────────────────────┐
│ MERCURY product layer (MERCURY-owned)                                     │
│                                                                           │
│  ┌──────────────────────────┐   ┌───────────────────────────────────┐    │
│  │ MERCURY design system    │   │ MERCURY features                  │    │
│  │ browser/themes/mercury   │   │ browser/components/mercury       │    │
│  │  - CSS tokens            │   │  - HistoryPolicyService          │    │
│  │  - chrome components     │   │  - tab/site history state model   │    │
│  │  - artwork (dither/halftone)│ │  - settings + manager UI         │    │
│  │  - typography, states    │   │  - onboarding, about, branding   │    │
│  └──────────────────────────┘   └───────────────────────────────────┘    │
│                    │                              │                        │
│                    ▼                              ▼                        │
│  ┌────────────────────────────────────────────────────────────────────┐   │
│  │ MERCURY storage (parent process only)                              │   │
│  │  mercury.db (SQLite): site rules, settings, migration metadata     │   │
│  │  Firefox profile stores: cookies, logins, sessions, bookmarks,     │   │
│  │  Places history, cache, permissions (owned by Firefox, untouched)  │   │
│  └────────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────┘
                                  │
┌─────────────────────────────────▼────────────────────────────────────────┐
│ Upstream platform (inherited, maintained by Mozilla / Zen)                │
│  Gecko · Necko · Places · Session Restore · Add-ons · Password Manager    │
│  Autofill · DevTools · Permissions · Downloads · Updates · Sandbox        │
└──────────────────────────────────────────────────────────────────────────┘
```

**Inherited vs. owned**

| Area | Inherited | MERCURY-owned |
|---|---|---|
| Rendering/JS/network | ✓ | |
| Tabs, windows, session restore | ✓ | Tab visual state for history pause |
| Bookmarks, downloads, passwords, autofill, profiles, extensions, DevTools, permissions | ✓ | Branding and entry points |
| History storage (Places) | ✓ | Policy gate + per-tab/per-site rules |
| Settings framework | ✓ | MERCURY settings section |
| Update/signing infrastructure | ✓ (Mozilla pattern) | MERCURY update channel and keys |
| Visual identity | | ✓ (entirely) |
| History-control UX | | ✓ (entirely) |

---

## 5. Repository and code organization

Proposed layout inside the Firefox fork (names illustrative until a spike confirms):

```
browser/
  themes/mercury/            # CSS tokens, chrome styles, artwork, icons
  components/mercury/        # JS modules (ESM) for MERCURY features
    HistoryPolicyService.sys.mjs
    HistoryPolicyStore.sys.mjs
    MercurySettings.sys.mjs
  base/content/
    mercury/                 # XUL/HTML fragments for menus and panels
  locales/en-US/browser/mercury.ftl
mercury/                     # optional C++ patches + tests
  patches/                   # documented upstream patches
docs/                        # architecture, decisions, benchmarks
tools/                       # build, packaging, benchmark harness
```

Rules:

- New behavior goes in `browser/components/mercury/` wherever Firefox exposes an API.
- If a patch is unavoidable, record it in `mercury/patches/` with a README entry (why, what,
  upstream commit, rebase risk).
- No MERCURY code in `content/` processes except display-only UI.

---

## 6. Process and threading model

Firefox's process model is retained:

- **Parent process:** window/chrome UI, policy decisions, MERCURY database, Places, session
  store, settings.
- **Content processes:** pages. They never see MERCURY's database and never decide whether a
  visit is recorded.
- **Socket/utility/GPU processes:** upstream, untouched.

History decision flow runs in the parent process at the point where a navigation commit is
turned into a Places visit:

```
content process: navigation commit (URL, title, tab id)
        │
        ▼
parent: HistoryPolicyService.ShouldRecord(tabId, url, isPrivate)
        │  reads in-memory tab state + site rules
        ▼
   record → Places visit (normal Firefox path)
   exclude → skip Places visit, increment counters, update UI state
```

The exact upstream call site (e.g., the `PlacesUtils.history.insert` path used by the
session/browser glue) must be confirmed by a spike before implementation. Two invariants:

1. The gate runs **before** the visit is inserted.
2. The gate has no side effects other than the decision and its own counters.

---

## 7. MERCURY history controls

### 7.1 Scope model

- **Tab rule:** applies to one tab, survives navigation and session restoration.
- **Site rule:** applies to a registrable domain (eTLD+1 via Firefox's public suffix list),
  across all tabs and windows, persisted across restarts. Optional exact-host scope can be
  added later.
- **Private windows:** always excluded (Firefox already does not record them).
- **Global pause / temporary pause:** retained from the current product as an additional
  control; its interaction with the precedence chain is an open decision (OD-3).

### 7.2 Precedence (as specified)

```
1. Private window                    → EXCLUDE (always)
2. Tab paused                        → EXCLUDE
3. Site paused                       → EXCLUDE
4. Otherwise                         → RECORD
```

Both tab and site pauses are **exclusions**; a tab pause can never re-enable recording for a
site that is paused, and vice versa. The effective state shown in the UI names the strongest
reason: “Private”, “Paused for this tab”, “Paused for example.com”.

If the global pause is kept, the proposed extended chain is:
`private > tab > site > global pause > record`, with the global pause shown in the status area.
This extension is documented for approval rather than assumed.

### 7.3 Data model

MERCURY database (`mercury.db`, SQLite, parent process only):

```sql
CREATE TABLE IF NOT EXISTS meta(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS history_site_rules(
  domain TEXT PRIMARY KEY,          -- registrable domain, punycode-normalized
  paused INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS history_policy_settings(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS history_policy_stats(
  day TEXT NOT NULL,                -- YYYY-MM-DD
  reason TEXT NOT NULL,             -- tab | site | private | global
  excluded_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day, reason)
);
```

- **Tab state** is not stored here. It lives on the tab object and is mirrored into Firefox's
  session store as a custom tab attribute, so it restores with the tab and cannot go stale.
  The MERCURY DB stores only durable site rules, settings, and counters.
- **Site matching** uses Firefox's public suffix list. `example.co.uk` is one site; the current
  project's naive last-two-labels matcher is not reused.
- **Counters** are aggregates, never URLs, so the database cannot become a shadow history.

### 7.4 Persistence rules

| Event | Tab pause | Site pause |
|---|---|---|
| Navigation | unchanged | unchanged |
| Tab restore after restart | restored from session store | reapplied from DB |
| Tab closed | discarded | kept |
| Private window close | discarded | kept |
| Crash | session store recovery | DB (WAL) |

SQLite is opened with WAL, `synchronous=NORMAL`, a busy timeout, and a single connection in
the parent process. This addresses the current project's multi-process, full-table-rewrite
database design.

### 7.5 Privacy guarantees and how they are tested

Pausing history must not affect site data. Automated tests assert that after pausing and
browsing:

- cookies are unchanged (count and values),
- `localStorage`, IndexedDB, Cache Storage, and service-worker registrations are unchanged,
- the user stays logged in on a test site,
- Places has no new visit for the excluded navigation,
- bookmarks, downloads, and open tabs are unchanged.

The strongest test is differential: run the same browsing script with recording on and off,
then compare the cookie jar and storage database bytes except for timestamps.

### 7.6 Edge cases to specify in the implementation plan

- Redirect chains (decide per final URL; do not record intermediate excluded URLs).
- iframes and subframes (Places records top-level visits; gate the top-level commit).
- back/forward navigation (does a restored entry create a visit? Firefox's behavior is
  inherited; document it).
- error pages and downloads (not visits).
- recently-closed tabs and session restore (should a paused tab appear in “recently closed”?
  Proposed: no, and its session data is marked private-for-history purposes).
- tab duplication and moving tabs between windows (copy tab pause state).
- private window → normal window handoff (no carry-over).
- the same site in one paused tab and one recording tab (site rule wins for both).
- rules on `about:`/`file:`/`localhost` (explicitly defined; proposed: site rules only apply
  to http(s), tab rules apply regardless).
- IDN/punycode and trailing-dot domains (normalize).
- effective-state changes while a page is loading.

### 7.7 User interface surfaces

1. **Tab context menu:** “Pause history for this tab” / “Resume history for this tab”, with a
   check state.
2. **Tab visual state:** a small muted glyph (e.g. a struck eye) on paused tabs; never color
   alone. Tooltip names the reason.
3. **Address bar / site panel:** a history indicator for the current site with a one-click
   pause/resume and a link to manage rules.
4. **Settings → History → Paused sites:** list, add, remove, with domain validation and an
   empty state.
5. **Status area:** effective state for the active tab (“Recording”, “Paused: this tab”,
   “Paused: example.com”, “Private”).
6. **Global pause:** retained controls, clearly distinguished from tab/site rules.

All surfaces use the MERCURY design system, keyboard access, accessible names, and
high-contrast focus states.

---

## 8. Storage architecture

- **Firefox profile stores stay Firefox's.** Cookies, logins (Key4.db + logins.json), places,
  permissions, sessionstore, cache, and extension data are never re-implemented or edited by
  MERCURY.
- **MERCURY's own state** (site rules, settings, migration metadata, counters) lives in
  `mercury.db` under the profile directory, accessed only by the parent process via a single
  service with WAL.
- **No history duplicates.** MERCURY does not copy Places entries into its own database.
  Paused-site rules are configuration, not history.
- **Backups.** Before any migration, the old `mercury.db` and the CEF profile are copied and
  checksummed. MERCURY's DB has a schema version in `meta` and is backed up automatically
  before upgrades.
- **Migration metadata.** `meta` records the source application/version and an idempotency
  key for each import.

---

## 9. Interface and design-system architecture

### 9.1 Token layer

CSS custom properties define the palette, typography, spacing, radii, borders, shadows, and
motion. Components consume tokens only; no hard-coded colors in component CSS.

Proposed direction (to be refined by a dedicated design pass):

| Token group | Direction |
|---|---|
| Palette | Charcoal/ink, ivory, stone, muted grey; bronze/gold accent used sparingly |
| Type | Modern sans for UI, editorial serif for headings, monospace only for data/technical labels |
| Space | 4/8/12/16/24/32 scale |
| Borders | 1px hairline separators; no heavy chrome |
| Artwork | Monochrome dithered/halftone Greek imagery, used intentionally (empty states, onboarding, about, settings headers) |

### 9.2 Artwork pipeline

- Source art is monochrome, high contrast, and rights-cleared (public-domain classical sculpture/architecture or original work).
- Dithering/halftone is generated **offline** (deterministic script) into WebP/AVIF at 1x/2x,
  light/dark variants; never computed at runtime.
- Assets are capped by size budget; no animation of large images.
- ASCII treatments are an art layer, not the UI's primary text rendering.

### 9.3 Component layer

A small MERCURY component set on top of Firefox's chrome: toolbar, address field, tab,
tab group header, panel, menu item, dialog, empty state, toast, settings row, toggle, list row.
Each component defines normal/hover/focus/active/disabled/selected states and is documented in
a living style page (`mercury://style` or a local HTML page) used for visual regression.

### 9.4 Accessibility

Contrast ratios checked in CI against the tokens; full keyboard operation; visible focus;
screen-reader labels for every new control; `prefers-reduced-motion` respected; no
color-only meaning.

---

## 10. Performance architecture

**Budgets** (to be calibrated by the bake-off; these are targets, not claims):

| Metric | Target |
|---|---|
| Cold start to usable window | ≤ 1.10 × base Firefox fork |
| Warm start | ≤ 1.05 × base |
| Session restore (10 tabs) | ≤ 1.15 × base |
| New tab creation | ≤ 50 ms UI response |
| Tab switch | ≤ 100 ms UI response |
| Idle CPU (5 min) | ≤ base + 0.5% |
| Memory (10 tabs) | ≤ base + 30 MB |

Mechanisms:

- Reuse Firefox's lazy session restore and tab unloading; do not add a custom suspension engine.
- MERCURY's history gate is O(1) per navigation (hash lookup of the site rule) and writes to
  SQLite only on rule changes or aggregated counters (batched).
- UI updates are event-driven, not full-chrome rebuilds (the current project rebuilds the tab
  strip on every title/loading/URL change).
- No polling timers, no extra processes, no animation of layout-heavy elements.
- A benchmark harness runs the reference scenarios and stores results per commit.

---

## 11. Security and privacy architecture

- Keep Firefox's sandbox and site isolation; do not ship `--no-sandbox` equivalents.
- Disable telemetry, studies, sponsored content, and Mozilla service calls not explicitly
  chosen by MERCURY.
- Keep MERCURY's history DB out of content processes.
- Use the OS credential storage mechanisms Firefox provides for logins; MERCURY never stores
  credentials.
- Code signing (Authenticode) for release binaries and the installer.
- Security response: track Firefox ESR security releases; a documented SLA for adopting them.
- Threat model: local malware, malicious web content, extension abuse, profile theft,
  update-channel compromise.

---

## 12. Build, packaging, and release

- **Build:** Firefox `mach` build on Windows 11 x64; bootstrap toolchain (Rust, MSVC, Python).
  Reproducible release configuration documented in `/docs`.
- **Branding:** `branding/mercury` with name, icons, installer assets; Mozilla trademarks
  removed as required.
- **Packaging:** installer (NSIS/WiX or Firefox's own installer framework) with per-user
  install, file associations, and optional default-browser registration.
- **Updates:** MERCURY update channel with signed MAR files (Firefox's updater) or a custom
  updater. Decide between self-hosted Balrog and a simpler signed-update service (OD-5).
- **Extensions:** resolve add-on signing before release. Options: partner with Mozilla for
  signing, host an own signing service, or ship in a mode that permits unsigned add-ons.
  This is a real product risk and needs a spike (OD-6).
- **Sync:** none by default; optionally self-hosted Firefox Sync later (OD-7).
- **DRM/media:** Widevine via Cisco CDM and OpenH264 licensing must be decided (OD-8).

---

## 13. Testing architecture

| Layer | Approach |
|---|---|
| Unit | JS modules (history policy, matching, precedence) with Firefox's test harness. |
| Integration | Places assertions: visit inserted / not inserted per rule. |
| Privacy | Differential cookie/storage tests (see §7.5). |
| Session | Restart with paused tabs; verify restored state. |
| UI | Marionette/puppeteer-style end-to-end on Windows; UIA for native chrome if needed. |
| Visual | Screenshot comparisons of the MERCURY chrome at fixed window sizes. |
| Performance | The harness in §10 against reference workloads. |
| Migration | Fixture databases with golden outputs; idempotency; rollback. |

A feature is not “done” until it is verified in the running Windows build.

---

## 14. Decision log

| ID | Decision | Status |
|---|---|---|
| D-1 | Foundation family: Firefox-based fork | PROPOSED (bake-off gate) |
| D-2 | Base project: Zen primary, Floorp alternative | PROPOSED |
| D-3 | MERCURY owns policy; Firefox owns storage of site data | DECIDED (principle) |
| D-4 | History policy runs in the parent process only | PROPOSED |
| D-5 | MERCURY DB: SQLite + WAL, single parent connection | PROPOSED |
| D-6 | Tab pause state stored in session store, site rules in DB | PROPOSED |
| D-7 | No telemetry, no MERCURY background service | DECIDED (principle) |
| D-8 | Keep the old app and database until migration acceptance | DECIDED (safety) |

### Open decisions (require spikes or your approval)

| ID | Question |
|---|---|
| OD-1 | Bake-off result: Firefox vs Chromium |
| OD-2 | Zen vs Floorp vs plain Firefox ESR as the exact base |
| OD-3 | Keep the global history pause? How does it interact with the precedence chain? |
| OD-4 | Exact upstream patch point(s) for the history gate |
| OD-5 | Update channel: Balrog vs custom |
| OD-6 | Add-on signing strategy |
| OD-7 | Sync: none vs self-hosted |
| OD-8 | DRM (Widevine) and proprietary codecs |
| OD-9 | MERCURY's own license |
| OD-10 | Where the MERCURY database lives (profile dir vs separate app data) |

---

## 15. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Firefox build is heavy on 16 GB RAM | Slow iteration | Build on E:, use `mach` incremental builds, consider a build machine |
| Gecko performance deficit | Product pillar | Bake-off before commitment; budget and measure |
| Upstream rebases break MERCURY patches | Maintenance | Small documented patch set; CI on each ESR |
| Add-on signing blocked | Extensions unusable | Spike early; choose a distribution mode accordingly |
| Places patch causes data loss | Critical | Never touch user data in experiments; fixture tests; backup |
| History pause accidentally affects cookies | Trust | Differential privacy tests; separate code paths |
| UI layer churn in Zen | Rework | Keep MERCURY theme in its own directory; depend on stable selectors |
| DRM/codecs unavailable | Streaming broken | Decide licensing; document the limitation |
| Scope creep in migration | Delay | Phase gates and a strict "no new features during migration" rule |

---

## Appendix A — If the bake-off selects Chromium (Brave)

| Concern | Firefox path | Chromium (Brave) path |
|---|---|---|
| UI technology | XUL/CSS/JS | C++ Views + WebUI |
| UI iteration | Fast, no rebuild | Rebuild per change |
| Extensions | Firefox add-ons | Chrome Web Store |
| History gate | Places insert | `HistoryTabHelper` → `history::HistoryService::AddPage` |
| Tab state | Session store attribute | Tab model property + session restore |
| MERCURY DB | Parent process JS/C++ | Browser-process C++ |
| Update | Firefox updater | Omaha/Sparkle-style updater |
| Fork base | Zen/Floorp | Brave (`src/brave`) |
| Bake-off emphasis | Performance must be acceptable | UI effort must be acceptable |

The history-control design (rules, precedence, separation from site data, tests) is identical;
only the insertion point and UI language change.

## Appendix B — If MERCURY remains on CEF

Then the target is the Sol architecture: CEF Chrome Runtime + a web UI (React/TS) + a C++ host,
with MERCURY's own profile/data directory, sandbox on, and CEF pinned per release. This is a
legitimate path only if MERCURY deliberately accepts rebuilding browser features; it is not
the recommended path for the stated goal. The current app's history engine and SQLite schema
would be retained and fixed, not discarded.
