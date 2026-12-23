# MERCURY — Existing Browser Foundation Research

**Status:** Research deliverable — for review and approval. No migration or code change has been made.
**Date:** 2026-12-17
**Author:** Technical lead (research pass)
**Companion documents:** [BROWSER_COMPARISON.md](BROWSER_COMPARISON.md) · [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md) · [MIGRATION_PLAN.md](MIGRATION_PLAN.md)

---

## 1. Mandate

MERCURY is reconsidering its development strategy. The objective is no longer to build a
browser engine and all conventional browser infrastructure from an embedded framework. The
objective is to **inherit the infrastructure of an established open-source browser and own the
experience**: branding, visual identity, UI/UX, workflows, history controls, and performance
preferences.

This document answers four questions:

1. Which open-source browser projects are realistic foundations on Windows?
2. Which conventional browser features do they actually provide today?
3. How do they compare with MERCURY's current CEF application?
4. What foundation should MERCURY adopt?

This is a research and evaluation task. Nothing in this document authorizes a migration,
a rewrite, or the deletion of the existing project. See §12 for the approval gate.

---

## 2. Executive summary

**Recommendation: adopt a Firefox-based browser project as MERCURY's foundation, with Zen
Browser as the primary UI/design base and Floorp as the feature-rich alternative. Run a
measured performance bake-off before committing; if the bake-off shows a material Firefox
deficit, fall back to the Chromium path described below.**

Why:

- A Firefox-based fork inherits the complete conventional browser stack (tabs, pinned tabs,
  tab groups/workspaces, bookmarks, history, downloads, extensions, password manager, autofill,
  private browsing, DevTools, session restore, search suggestions, profiles, settings,
  permissions, cookies) on Windows, under MPL-2.0.
- MERCURY's defining asset is its interface and its history controls. Firefox's chrome is
  built with web technologies (XUL/CSS/JS), so a bespoke, art-directed MERCURY interface can be
  iterated without rebuilding C++ for every visual change. This is the single largest practical
  difference between the candidate families and it directly serves Pillar 1.
- MERCURY's history controls are an application-level concern. Firefox's Places history
  service is a well-bounded system with a documented API, and a per-tab/per-site policy can be
  enforced where visits are recorded without touching cookies, logins, or site storage.
- The existing MERCURY CEF application is a capable prototype of a custom browser shell, but it
  is not a browser foundation: it re-implements a small fraction of conventional browser
  functionality, and runtime testing found a critical stability failure. It should be kept as a
  reference implementation, not carried forward as the product base.

The Chromium fallback: **fork Brave** (MPL-2.0, complete feature set, custom UI precedent,
Windows-first, active upstream). Helium is technically attractive but GPL-3.0 and primarily
developed on macOS/Linux; it is a second-tier Chromium option. **Sol** is the best available
architectural reference for a CEF + React browser UI and a possible accelerator, but it is a
beta, single-maintainer project and should not be the foundation.

**Confidence:** high on the factual comparison; medium on the final choice, because Firefox vs
Chromium performance on MERCURY's actual workloads has not been measured. The recommendation
is therefore gated on a bake-off (§11).

---

## 3. Method, evidence, and limits

### 3.1 What was done

- Inspected the current MERCURY repository (source, build files, documentation) and built/ran
  the existing application on this machine.
- Retrieved the official repositories, READMEs, license files, and product pages for the
  candidate projects directly from GitHub and the vendors' sites on 2026-12-17.
- Compared candidates against the criteria in the brief: Windows support, engine maturity,
  existing functionality, keyboard shortcuts, extension compatibility, UI customization,
  build complexity, runtime performance, memory, activity/maintenance, community/docs,
  licensing, difficulty of MERCURY history controls, and long-term fork cost.

### 3.2 Evidence legend

| Tag | Meaning |
|-----|---------|
| **[V]** | Verified from source code, license, or the project's own repository/official page during this pass. |
| **[M]** | Measured or directly observed on this machine during this pass. |
| **[R]** | Taken from a project README/website claim; plausible but not independently validated. |
| **[U]** | Unverified, inferred, or expected; must be validated before it is relied on. |

### 3.3 Limits

- Web search was unavailable in this environment. Research was done by fetching known
  repositories and official pages directly. A project not named here may exist and was not
  discovered.
- No candidate browser was installed or built during this pass. Features marked [R] are the
  projects' claims; features marked [U] require hands-on validation.
- Runtime measurements of the candidates (startup, memory, CPU) were not possible without
  building them, so the performance column is qualitative and marked as such.
- The current MERCURY runtime observations [M] were made on this machine on 2026-12-17 using
  the existing Release build (CEF 150) and an isolated test profile.

---

## 4. Current MERCURY baseline

### 4.1 What exists today

MERCURY is a C++ Windows application built on **CEF 150 (Chromium 150)** with **native CEF
Views** chrome and a **SQLite** application database (`mercury.db`). It is a custom browser
shell, not a browser product:

- Custom chrome: tab strip, toolbar, address bar, overlay panels, status bar.
- Tabs and basic tab groups, persistent session, private tabs.
- Bookmarks, session-only download tracking, a basic history store with a global pause and
  temporary pause.
- Network-level ad/tracker blocking, HTTPS-first, third-party cookie filtering, a
  fingerprinting script, deny-by-default permission policy.
- Settings as an overlay panel; search-engine cycling.

### 4.2 What it does not provide

From the source audit: no Chrome/Firefox extension support, password manager, autofill,
profiles, search suggestions, pinned tabs, tab context menus, per-tab or per-site history
controls in the UI, persistent download history, print, find-in-page, zoom, DevTools
integration, or update mechanism. The history-rules engine has no UI to create or manage
rules.

### 4.3 Confirmed problems [M]

These were observed while exercising the current build as a user (UI Automation + remote
debugging against an isolated profile):

1. **Critical stability failure.** With 15 tabs open, activating an earlier tab caused the
   entire MERCURY process tree to exit. The window disappeared and no Windows Error Reporting
   entry for `mercury.exe` was found. Root cause is not yet determined (crash vs. abort vs.
   termination); it is a confirmed failure of a routine operation regardless.
2. **Tab strip overflow.** At 15 tabs in a 1200 px window, the 15th tab had 1 px of visible
   width and the New Tab / New Group buttons were positioned entirely outside the window
   (x = 1232 and 1273). There is no scrolling or overflow menu.
3. **Process singleton / shared profile.** Launching MERCURY while another instance was
   running caused the new process to hand off to the existing one instead of starting
   independently, because `CefSettings.root_cache_path` and the user-data path are left at
   CEF's default (`%LOCALAPPDATA%\CEF\User Data`, shared by all CEF applications). A separate
   `--user-data-dir` was required to run a second isolated instance.
4. **Sandbox inactive in the tested build.** Subprocess command lines contained
   `--no-sandbox`, despite sandbox scaffolding in the source and build script.
5. **Architecture issues from source review:** the SQLite database is opened from renderer
   processes as well as the browser process; full-table rewrites occur on every navigation and
   title change; the database lives in the working directory rather than a per-user application
   data directory; the tab strip is fully rebuilt on every title/loading/URL change; and
   documentation is substantially out of date relative to the code.

These findings are relevant to the foundation decision: they are symptoms of building browser
infrastructure from scratch around CEF, which is precisely the burden the new strategy aims
to remove.

---

## 5. Candidate landscape

### 5.1 The four foundation families

| Family | Examples | What you inherit | What you own |
|---|---|---|---|
| **Chromium fork (full browser)** | Brave, Helium, Thorium, ungoogled-chromium | Engine, browser UI, Chrome feature stack, extensions | The fork delta: branding, UI changes, features |
| **Firefox fork (full browser)** | Zen, Floorp, LibreWolf | Engine (Gecko), browser UI (XUL/CSS/JS), Firefox feature stack, extensions | The fork delta: branding, UI, features |
| **CEF application** | Current MERCURY, Sol, Orion Windows (archive) | Chromium engine + embedder APIs | Everything else: UI, tabs, history, downloads, profiles… |
| **Electron / WebView shell** | Min | Chromium rendering via Electron | Everything browser-shaped, in web UI |

The strategic question is which family gives MERCURY the most *complete* browser for the
least *ongoing* effort, while leaving the interface and history controls fully ownable.

### 5.2 Candidate profiles

Each profile records what was verified, not marketing copy.

#### Brave (Chromium)

- **Repo:** github.com/brave/brave-browser (product), github.com/brave/brave-core (code).
- **Engine / OS:** Chromium/Blink; Windows, macOS, Linux, Android, iOS. **[V]**
- **License:** MPL-2.0. **[V]**
- **Activity:** 24.5k stars, 3.3k forks, pushed 2026-12-16. **[V]**
- **Architecture:** Chromium fork with `src/brave` overlaid; Brave-specific UI in C++ Views,
  WebUI pages, and a Rust ad-block engine (`adblock-rust`). **[V]**
- **Functionality:** inherits the complete Chromium browser stack (tabs, groups, pinned tabs,
  bookmarks, history, downloads, extensions, passwords, autofill, private windows, DevTools,
  session restore, suggestions, profiles, settings, permissions, cookies) plus Brave's own
  shields, rewards, wallet, VPN, AI, sync, and ad blocking. **[V/R]**
- **UI customization:** Views + WebUI; Brave already restyles much of Chromium, proving the
  fork model works, but the UI is C++/Views-heavy. **[V]**
- **Build:** full Chromium checkout via depot_tools; documented Windows environment; hours-long
  release builds. **[V]**
- **History-control fit:** strong. Chromium's `HistoryTabHelper` / `history::HistoryService`
  is a well-defined insertion point; a per-tab/site policy can gate the AddPage call.
- **Main risks:** large commercial surface to strip or neutralize (rewards, wallet, VPN, AI,
  search deal), very large fork delta to rebase, and a Views UI that is harder to shape into a
  bespoke art-directed design.

#### Helium (Chromium)

- **Repo:** github.com/imputnet/helium (+ platform repos, Windows packaging).
- **Engine / OS:** Chromium/Blink; Windows/macOS/Linux packaging; Windows is not the primary
  development platform. **[V]**
- **License:** GPL-3.0 for Helium's own code/patches; imported parts keep their licenses
  (BSD-3 for ungoogled-chromium). **[V]**
- **Activity:** 23.9k stars, 770 forks, pushed 2026-12-16; beta. **[V]**
- **Architecture:** ungoogled-chromium lineage with patches borrowed from Brave, Bromite,
  Debian, Iridium, Inox; Chromium UI with Helium changes. **[V]**
- **Functionality:** inherits Chromium; privacy hardening (ad/tracker blocking, third-party
  cookie blocking, fingerprinting changes, no background Google requests); uBlock Origin
  fork; supports Windows auto-update. Extension support inherits Chromium's. **[R]**
- **Build:** patch-and-build Chromium; Windows tooling exists and is scripted. **[V]**
- **History-control fit:** same as Chromium.
- **Main risks:** GPL-3.0 copyleft for a distributed product; beta; primary dev on
  macOS/Linux; less product UI identity to inherit than Brave; smaller team/community.

#### Zen Browser (Firefox)

- **Repo:** github.com/zen-browser/desktop.
- **Engine / OS:** Gecko; Windows, macOS, Linux. **[V]**
- **License:** MPL-2.0. **[V]**
- **Activity:** 46.4k stars, 2.1k forks, pushed 2026-12-16; Beta. **[V]**
- **Architecture:** Firefox fork; UI built with XUL/CSS/JS (Zen's own theme layer, Zen Mods,
  workspaces, compact mode, split view, glance). **[V/R]**
- **Functionality:** inherits Firefox's browser stack (tabs, groups, pinned tabs, bookmarks,
  history, downloads, extensions, password manager, autofill, private browsing, DevTools,
  session restore, search suggestions, profiles, settings, permissions, cookies). **[V]**
- **UI customization:** the strongest of any full browser candidate: CSS variables,
  userChrome-style theming, JS components; the entire Zen visual identity is a fork layer.
  **[V]**
- **Build:** Firefox `mach` build; Windows supported; Rust toolchain required. **[V/U]**
- **History-control fit:** good. Visits are recorded through Places; a policy check at the
  visit-recording point plus per-tab state in the browser chrome covers the requirement.
- **Main risks:** Gecko performance relative to Chromium (must be measured); Firefox fork
  add-on signing; fast-moving upstream; Zen is a beta product.

#### Floorp (Firefox)

- **Repo:** github.com/Floorp-Projects/Floorp.
- **Engine / OS:** Gecko; Windows, macOS, Linux. **[V]**
- **License:** MPL-2.0. **[V]**
- **Functionality:** Firefox feature set plus extensive browser customizations (workspaces,
  vertical tabs, userChrome CSS, PWA support historically, split view, etc.). **[R]**
- **Build:** `feles-build` / Deno orchestration around the Firefox build. **[V]**
- **Why it matters:** a more feature-complete, longer-lived Firefox fork than Zen; a good base
  if MERCURY wants more inherited features and less inherited design.
- **Risks:** same Gecko/engine risks; a smaller design community than Zen.

#### Sol (CEF)

- **Repo:** github.com/sol-browser/sol.
- **Engine / OS:** Chromium via CEF Chrome Runtime; Windows 11 x64 only. **[V]**
- **License:** MPL-2.0. **[V]**
- **Activity:** 18 stars, 0 forks, repo created 2026-11-04, pushed 2026-12-15; beta. **[V]**
- **Architecture:** C++20 native host + React/TypeScript browser interface + CEF. Maintains a
  CEF fork (`sol-browser/cef`, branch `sol-158`), pins a prebuilt engine, keeps the Chromium
  sandbox enabled, and rejects `--no-sandbox`. **[V]**
- **Functionality (claimed):** spaces, split view, link peek, profiles, passwords/autofill/
  passkeys, Chrome extensions "nearly complete", command bar, tab archiving, sync via cloud
  folder, screenshots, PiP, DRM module, customizable shortcuts. **[R]**
- **Why it matters:** it is the closest existing example of MERCURY's intended architecture
  (CEF host + web UI + own features) and is more advanced than the current MERCURY shell.
- **Risks:** beta, single-maintainer, tiny community, Windows-only, depends on a personal CEF
  fork for engine fixes, and CEF Chrome-Runtime extension compatibility is inherently partial.

#### Min (Electron)

- **Repo:** github.com/minbrowser/min.
- **Engine / OS:** Chromium via Electron 45; Windows/macOS/Linux. **[V]**
- **License:** Apache-2.0 (`package.json`). **[V]**
- **Functionality:** minimal browser with full-text history search, ad/tracker blocking,
  reader view, tasks/tab groups, bookmark tagging, password-manager integration, dark theme;
  userscripts for extension-like functionality. No Chrome extension support. **[V/R]**
- **UI customization:** web UI (HTML/CSS/JS) — maximum design freedom. **[V]**
- **Why it is not the foundation:** it is not a complete everyday browser in the sense the
  brief requires (extensions, passwords/autofill as a browser feature, profiles, DevTools
  parity, permission UI are limited or absent), and Electron adds runtime overhead.

#### Falkon / qutebrowser (Qt WebEngine)

- **Engine:** Chromium via Qt WebEngine. Windows support exists for both (Qt is
  cross-platform; Falkon's Windows builds are not verified in this pass). **[V/U]**
- **Falkon:** KDE browser with bookmarks, history, downloads, tab management, extensions of
  its own, password manager integration. GPL-family. **[R]**
- **qutebrowser:** keyboard-driven, minimal-GUI browser; GPL-3.0; very extensible via Python
  configuration, but deliberately not a conventional full browser UI. **[V]**
- **Why they are not the foundation:** neither inherits the full conventional feature stack
  (no Chrome Web Store extensions, partial password/autofill/profile support), and their UI
  toolkits (Qt Widgets/QML) would mean re-implementing the browser experience. They are
  credible *reference implementations* for a keyboard-first or Linux-first product, not for
  MERCURY.

#### Orion for Windows (WebKit + CEF)

- **Repo:** github.com/kagisearch/orion-windows.
- **Status:** **Archived read-only on 2026-12-09** after Kagi ended Orion development for
  Windows/Linux. Apache-2.0. **[V]**
- **Architecture:** C#/WinUI 3 frontend + C++ engine-free backend + swappable WebKit or CEF engine plugins. **[V]**
- **Feature status:** many browsing features implemented (tabs, profiles, bookmarks, history,
  downloads, passwords/autofill, reading list), but private browsing, search suggestions,
  zoom, print, extensions under CEF, and many other expected features are missing or
  partial. **[V]**
- **Why it is not the foundation:** unmaintained archive, incomplete feature set, and a
  WebKit-on-Windows stack that MERCURY cannot reasonably carry forward.

#### Vivaldi

- Proprietary browser UI built on Chromium. Source tarballs are published for license
  compliance, but the product itself is not an open-source foundation that can be forked and
  rebranded. **Excluded** from the shortlist. **[V]**

#### Ladybird

- Independent engine, alpha for macOS/Linux only, no Windows release. **Not suitable** for a
  Windows desktop browser today. **[V]**

#### ungoogled-chromium / Thorium

- Mature Chromium derivatives with no distinct browser product identity. Useful as *patch
  sources* and as evidence that a Chromium fork can be maintained, but they are not products
  to adopt. **[V]**

---

## 6. Findings by criterion

### 6.1 Windows support

All shortlisted full browsers (Brave, Helium, Zen, Floorp) ship Windows builds. Sol and Orion
are Windows-only. Falkon/qutebrowser run on Windows via Qt but are not Windows-first. Ladybird
is not available on Windows. **[V]**

### 6.2 Engine maturity

Chromium and Gecko are the two mature, mass-market engines available to a fork. WebKit on
Windows (Orion) is a port without a maintainer; a new engine (Ladybird) is alpha and
Linux/macOS-only. **[V]**

### 6.3 Existing browser functionality

The four full-browser forks inherit essentially everything on the brief's list. CEF shells
(Sol, current MERCURY) inherit the engine and a subset of Chrome's browser features, and must
build the rest. Electron (Min) is the weakest. See the feature matrix in
[BROWSER_COMPARISON.md](BROWSER_COMPARISON.md#5-feature-matrix-shortlist). **[V/R]**

### 6.4 Keyboard shortcuts

All four full forks have standard shortcuts. *Customizable* shortcuts are not a standard
browser feature: Sol explicitly implements them **[R]**; Firefox/Chromium forks need work.
This is a small, self-contained MERCURY feature in any scenario. **[V/U]**

### 6.5 Extension compatibility

Chrome-extension support is strongest in Chromium forks (Brave, Helium). Firefox forks
support Firefox add-ons. CEF's Chrome-Runtime extension support is partial by design (Sol
itself says extension compatibility varies). Electron shells have no Chrome extension support. **[V/R]**

### 6.6 UI customization and ease of modifying the interface

This is the decisive qualitative difference:

- **Firefox forks:** UI is XUL/CSS/JS. Zen's entire identity is a CSS/JS theme layer. Design
  iteration does not require a C++ rebuild.
- **Chromium forks:** UI is C++ Views plus WebUI. Customization is possible (Brave proves it)
  but every visual experiment is a compile.
- **CEF shells:** native Views is likewise C++-and-compile; a web UI (Sol's React) is fast to
  iterate but you own the entire chrome.
- **Electron:** easiest UI, weakest browser.

For MERCURY, whose identity is its interface, the Firefox fork's iteration speed is a major
advantage. **[V]**

### 6.7 Build complexity

Brave/Helium/Zen/Floorp all require a full browser build (tens of GB, long builds, specific
toolchains). Sol and current MERCURY build against a prebuilt CEF in a fraction of the time.
Min builds an Electron app quickly. **[V/M]**

### 6.8 Runtime performance and memory

Not measured for candidates in this pass. Chromium generally leads on JavaScript benchmarks
and site compatibility; Gecko is competitive for everyday browsing; Electron adds overhead;
CEF is Chromium minus the browser process features. **These are expectations, not MERCURY
measurements [U].** The bake-off in §11 exists precisely to replace this with data.

### 6.9 Development activity, community, documentation

Brave and Zen are the most active and best documented of the shortlist (24.5k / 46.4k stars,
daily pushes, active issue trackers). Helium is active but younger. Sol is a promising
single-maintainer beta. Current MERCURY is a small internal project with stale docs. **[V]**

### 6.10 License and redistribution

| Project family | License | Practical consequence for MERCURY |
|---|---|---|
| Chromium sources | BSD-3-Clause | Permissive; allows proprietary product code. |
| Brave | MPL-2.0 | File-level copyleft; MERCURY modifications to MPL files must be published; MERCURY's own new files can stay private. Trademark restrictions apply. |
| Helium | GPL-3.0 | Strong copyleft: a distributed MERCURY binary would have to be GPL-licensed with source available. |
| Firefox / Zen / Floorp / LibreWolf | MPL-2.0 | Same file-level copyleft as Brave; Mozilla trademark rules apply to modified builds. |
| Sol / current MERCURY | MPL-2.0 (Sol), no license declared (MERCURY) | Sol is forkable under MPL. MERCURY's own license should be decided before distribution. |
| Orion Windows | Apache-2.0 | Permissive, but the project is archived. |
| Min | Apache-2.0 | Permissive. |
| qutebrowser | GPL-3.0 | Copyleft. |
| Vivaldi | Proprietary UI | Not forkable. |

The MPL-2.0 shared by Brave and the Firefox forks is the most favorable outcome for an
independent product that may keep some code private. GPL (Helium, qutebrowser) is only
appropriate if MERCURY itself will be fully open source. **[V]**

### 6.11 Difficulty of MERCURY's history controls

- **Current CEF app:** easiest to intercept (MERCURY already owns the only recording call),
  but the surrounding browser is incomplete.
- **Chromium forks:** gate `HistoryTabHelper`/`HistoryService::AddPage` with per-tab and
  per-site policy. Feasible, well-contained, needs C++.
- **Firefox forks:** gate the Places visit insertion with per-tab and per-site policy.
  Feasible, well-contained, needs C++ (and JS for UI).
- **Electron:** easiest engine-level hook but no real browser history stack to inherit.

All full-browser paths are comparable; none is disqualifying. **[V/U]**

### 6.12 Long-term cost of maintaining a fork

Both Chromium and Firefox forks require continuous rebasing onto security updates. Firefox
ESR provides a slower, more predictable base; Chromium's four-week cadence (or Brave's release
train) is faster-moving. CEF isolates MERCURY from engine internals but pushes feature work
onto MERCURY. Electron is cheap to maintain but is not a real browser. The maintenance burden
is therefore lowest for CEF, then Firefox fork, then Chromium fork, but feature burden runs in
the opposite direction. **[U]**

---

## 7. Working functionality vs planned functionality

Projects' READMEs describe ambitions. In this pass:

| Project | Clearly working today [V/R] | Planned or partial [U/R] |
|---|---|---|
| Brave | Full Chromium browser, extensions, passwords, autofill, profiles, DevTools, private windows, sync, ad blocking | Brave-specific monetization/AI features are irrelevant to MERCURY |
| Helium | Chromium browsing, Windows packaging, privacy hardening, ad/tracker blocking, uBlock Origin fork | Beta-quality polish; some Google-dependent services intentionally removed |
| Zen | Firefox browsing, workspaces, compact mode, split view, glance, Zen Mods, themes | Beta; some features move quickly |
| Floorp | Firefox browsing plus extensive customization features | Feature quality varies by area |
| Sol | CEF host, React UI, spaces, split view, profiles, passwords, extensions (claimed), custom shortcuts | Beta; extensions partial; DRM experimental; single maintainer |
| Current MERCURY | Navigation, tabs/groups, bookmarks, global history pause, ad blocking, privacy toggles, private tabs, SQLite session | The rest of a browser is missing; a tab-activation process exit was reproduced |

The honest conclusion: only the full-browser forks (Brave, Helium, Zen, Floorp) actually
provide the complete conventional browser the brief asks to inherit.

---

## 8. Comparison against the current MERCURY project

| Question | Finding |
|---|---|
| Continue with the current CEF application? | Only if MERCURY deliberately remains a small, custom, minimal browser. It does not satisfy the new "inherit the browser" mandate, and it carries a reproduced stability failure. |
| Adopt an existing browser project? | Yes: that is the recommended family. |
| Fork an existing Chromium browser? | Viable (Brave primary, Helium secondary) if performance/extension compatibility outweighs UI iteration cost. |
| Reuse an existing browser interface and replace branding/UX? | Most effective with a Firefox-based fork, where the interface layer is designed to be restyled. |

**What MERCURY would gain by moving to a full-browser fork:** the entire conventional feature
stack, a mature engine and updater, extension ecosystems, profile management, accessibility
work, and thousands of person-years of browser engineering.

**What it would lose or have to re-own:** its current native Views chrome (would be replaced),
direct control of the CEF layer, the current SQLite schema as the browser's primary store, and
the simplicity of a small codebase. The design system, history rules, and product requirements
remain MERCURY's own work and are portable in concept.

---

## 9. Recommendation

### Primary: Firefox-based fork (Zen as UI base, Floorp as feature-rich alternative)

**Adopt a Firefox-based browser project, restyle and rebrand it as MERCURY, and implement
MERCURY's history controls inside its Places history path.**

Reasons, in priority order:

1. **It satisfies the new mandate.** It inherits a complete, mature browser on Windows.
2. **It maximizes MERCURY's differentiator.** The UI is CSS/JS, so the Greek-classical,
   monochrome, editorial identity can be iterated quickly and deeply without C++ rebuilds.
3. **Licensing is workable.** MPL-2.0 allows MERCURY's own new files to remain private while
   publishing changes to MPL-covered files.
4. **History controls are implementable at a well-defined point** without touching cookies,
   logins, or site storage.
5. **The fork surface is smaller than Brave's.** Zen/Floorp are Firefox plus a UI/feature
   layer, not a commercial product stack with rewards, wallets, VPN, and AI to strip.

**Condition:** if the bake-off in §11 shows Firefox materially behind Chromium on MERCURY's
everyday workloads, use the Chromium path.

### Chromium alternative: fork Brave

Choose Brave if measured performance, Chrome-extension compatibility, or the existing
C++/Views expertise proves decisive. Brave is complete, MPL-2.0, Windows-first, and already
demonstrates that a fork can own its UI and feature layer. Helium is a leaner, privacy-first
alternative but is GPL-3.0 and less Windows-focused.

### Keep, don't kill: current MERCURY and Sol as references

- **Current MERCURY:** keep as a working prototype and a test bed for history-control UX and
  data-model ideas. Do not delete it or its database. It is not the product foundation.
- **Sol:** study its CEF + React architecture and its CEF-fork maintenance model. It is the
  closest proof that MERCURY's UI ambitions can coexist with Chromium via CEF, even though it
  is too young to be the foundation.

### Do not choose

- **Orion Windows:** archived, incomplete, no maintainer.
- **Ladybird:** no Windows support, alpha engine.
- **Vivaldi:** proprietary UI, cannot be rebranded.
- **Electron/Min as the primary foundation:** insufficient browser functionality and higher
  runtime overhead.
- **Staying on the current CEF shell as the long-term product:** it fails the inherit-the-
  browser objective and has a reproduced stability failure.

---

## 10. Why not just keep the current CEF application?

Because the brief has changed: MERCURY now wants to *inherit* the browser, not rebuild it.
With CEF, every item on the feature list (extensions, passwords, autofill, profiles, DevTools,
permissions UI, download manager, print, zoom, find, tab management, settings) is MERCURY's
job. Sol demonstrates that a determined developer can get far, but it is a beta after
substantial effort, and it still depends on a personal CEF fork for engine fixes. MERCURY's
current app is much earlier than Sol.

CEF remains the right choice for one thing: **fast iteration on a fully custom UI**. If
MERCURY's strategy were "minimal browser, maximum interface control," CEF + a web UI (Sol's
model) would be the recommendation. It is not the right choice for "inherit the maturity and
functionality of an established browser."

---

## 11. Performance bake-off (required before the final commitment)

The recommendation is gated on measurement, per the standing rule "measure, don't claim."

**Candidates:** Zen (Firefox) vs Brave (Chromium), both clean installs, same machine
(Ryzen 7 5700X, 16 GB RAM, Windows 11).

**Scenarios:** cold start; warm start; first meaningful paint; 10-tab session restore;
navigation on 5 reference sites (news, video, docs, web app, image-heavy); 20-tab memory;
idle CPU for 5 minutes; background-tab CPU; extension-heavy profile.

**Metrics:** time to usable window, peak and steady working set, renderer/process count, idle
CPU, navigation latency (p50/p95), battery/energy proxy if available.

**Decision rule (proposed, to be approved):** choose the Firefox path if everyday navigation
and startup are within 15% of Chromium and 20-tab memory is within 25%. Otherwise choose
Brave. These thresholds are proposals, not measurements.

**Caveat:** the bake-off measures the *base browsers*, not MERCURY's fork. Re-measure after
the fork's first milestone.

---

## 12. Approval gate

This research makes no changes. Before any migration:

1. Review this document, [BROWSER_COMPARISON.md](BROWSER_COMPARISON.md),
   [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md) and
   [MIGRATION_PLAN.md](MIGRATION_PLAN.md).
2. Approve or reject the foundation recommendation.
3. Approve the bake-off plan and its decision thresholds.
4. Only then start the migration phases, beginning with a data backup and an export tool.

---

## 13. Sources (retrieved 2026-12-17)

- Brave: https://github.com/brave/brave-browser · https://github.com/brave/brave-core
- Helium: https://github.com/imputnet/helium · https://github.com/imputnet/helium-windows · https://helium.computer
- Sol: https://github.com/sol-browser/sol · https://github.com/sol-browser/cef
- Zen: https://github.com/zen-browser/desktop · https://zen-browser.app
- Floorp: https://github.com/Floorp-Projects/Floorp
- LibreWolf: https://codeberg.org/librewolf (source; GitHub mirror librewolf-community)
- Min: https://github.com/minbrowser/min
- qutebrowser: https://github.com/qutebrowser/qutebrowser
- Falkon: https://github.com/KDE/falkon
- Orion Windows archive: https://github.com/kagisearch/orion-windows · https://blog.kagi.com/update-orion-linux-windows
- Ladybird: https://ladybird.org
- Vivaldi source policy: https://vivaldi.com/source/
- ungoogled-chromium: https://github.com/ungoogled-software/ungoogled-chromium
- Thorium: https://github.com/Alex313031/Thorium
- Current MERCURY: repository at `E:\mercury` plus local runtime observation on 2026-12-17.
