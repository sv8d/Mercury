# MERCURY — Browser Foundation Comparison

**Status:** Research deliverable for review. No decision is final until approved.
**Date:** 2026-12-17
**Companion documents:** [BROWSER_FOUNDATION_RESEARCH.md](BROWSER_FOUNDATION_RESEARCH.md) · [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md) · [MIGRATION_PLAN.md](MIGRATION_PLAN.md)

---

## 1. How to read this document

- Scores are **judgment ratings from 1 (poor) to 5 (excellent)**, not measurements. They
  encode the evidence in [BROWSER_FOUNDATION_RESEARCH.md](BROWSER_FOUNDATION_RESEARCH.md) and
  are shown with the weights so you can reweight them.
- Performance and memory ratings for candidates are **expectations** (no candidate was built
  and benchmarked in this pass). They are marked accordingly and must be replaced by the
  bake-off results before the final choice.
- Feature cells: **✓** working (verified or clearly inherited from a mature upstream),
  **◐** partial/limited, **?** claimed or expected but unverified, **✗** absent.

---

## 2. Master comparison matrix

| Candidate | Engine | License | Windows | Maturity / activity | Inherited browser features | Extensions | UI technology | Build complexity | Perf / memory (expectation) | Long-term fork cost |
|---|---|---|---|---|---|---|---|---|---|---|
| **Brave** | Chromium | MPL-2.0 | ✓ | Very high; 24.5k★, 3.3k forks, daily pushes | Complete Chrome stack + Brave extras | Chrome Web Store ✓ | C++ Views + WebUI | Very high (full Chromium) | High / moderate | High but shared with a large upstream |
| **Helium** | Chromium | GPL-3.0 (own code) | ✓ (not primary dev OS) | High; 23.9k★, 770 forks, beta | Complete Chrome stack, privacy-hardened | Chromium ✓ (inherits) | Chromium Views + patches | Very high (Chromium) | High / good | High |
| **Sol** | Chromium via CEF | MPL-2.0 | ✓ (Win11 x64) | Low; 18★, 0 forks, single maintainer, beta | Broad but self-built (profiles, passwords, extensions claimed) | Chrome Runtime, partial | C++ host + React/TS UI | Low-medium (prebuilt CEF) | Good (CEF) / moderate | Medium (small fork, personal CEF fork) |
| **Zen** | Gecko | MPL-2.0 | ✓ | Very high; 46.4k★, 2.1k forks, beta | Complete Firefox stack | Firefox add-ons ✓ | XUL/CSS/JS theme layer | High (Firefox) | Competitive / moderate | High but shared with Firefox ESR |
| **Floorp** | Gecko | MPL-2.0 | ✓ | High; active | Complete Firefox stack + custom features | Firefox add-ons ✓ | XUL/CSS/JS | High (Firefox) | Competitive / moderate | High |
| **LibreWolf** | Gecko | MPL-2.0 | ✓ | High | Complete Firefox stack, privacy-hardened | Firefox add-ons ✓ | Firefox UI | High (Firefox) | Competitive / moderate | High |
| **Min** | Chromium via Electron | Apache-2.0 | ✓ | Medium | Minimal browser only | Userscripts ✗ | HTML/CSS/JS | Low | Moderate / high | Low engine, high app |
| **Falkon** | Chromium via Qt WebEngine | GPL family | Unverified | Medium | Basic browser | Own extension system | Qt Widgets/QML | Medium | Good / moderate | Medium |
| **qutebrowser** | Chromium via Qt WebEngine | GPL-3.0 | ✓ | High | Minimal GUI, keyboard-first | Python config, limited | Qt/QML | Medium | Good / moderate | Medium |
| **Orion Windows** | WebKit + CEF | Apache-2.0 | ✓ | **Archived 2026-12-09** | Many features, many gaps | Partial (WebKit only) | C#/WinUI 3 | High | Good / moderate | Unmaintained |
| **Current MERCURY** | Chromium via CEF | Not declared | ✓ | Low; internal, docs stale | Small fraction of a browser | ✗ | CEF Views | Low (prebuilt CEF) | Good engine / app issues | Low engine, very high feature |

Star/fork counts were read on 2026-12-17 and change constantly; they are an activity signal, not
a quality measure.

---

## 3. Weighted scorecard (shortlist)

Weights follow MERCURY's stated priorities: inherit the browser, own the interface, then speed.
Change the weights if your priorities differ; the ranking is sensitive to them.

| Criterion | Weight |
|---|---|
| Inherited browser functionality | 20 |
| UI customization | 10 |
| Ease of modifying the UI | 10 |
| Windows support | 5 |
| Engine maturity | 8 |
| Extension compatibility | 7 |
| Keyboard shortcuts | 2 |
| Build complexity | 5 |
| Runtime performance | 8 |
| Memory consumption | 3 |
| Development activity / maintenance | 8 |
| Community and documentation | 5 |
| License fit | 5 |
| History-control fit | 4 |
| **Total** | **100** |

| Candidate | Score / 500 | % | Notes |
|---|---|---|---|
| **Zen** | 456 | **91** | Wins on UI; loses points on performance expectation and beta status. |
| **Floorp** | 446 | 89 | Same family; more features, less design-forward base. |
| **Brave** | 421 | 84 | Wins on completeness and upstream strength; loses on UI iteration cost. |
| **Sol** | 407 | 81 | Best architectural match; held back by maturity and maintenance risk. |
| **Helium** | 396 | 79 | Complete Chromium; GPL and less Windows focus. |
| **qutebrowser** | 356 | 71 | Excellent keyboard UX; not a conventional browser. |
| **Min** | 350 | 70 | Great UI freedom; not a full browser. |
| **Falkon** | 340 | 68 | Functional Qt browser; limited ecosystem. |
| **Orion Windows** | 321 | 64 | Good code, no maintainer, incomplete. |
| **Current MERCURY** | 283 | 57 | Full UI ownership, but fails the inherit-the-browser objective. |

**Sensitivity:** if runtime performance and engine maturity were weighted 3× higher and UI
customization 2× lower, Brave would overtake Zen. That is exactly why the recommendation is
gated on a measured bake-off rather than on this scorecard.

---

## 4. Detailed evaluation notes

### 4.1 Brave (Chromium fork)

**Strengths:** complete browser; Chrome extension compatibility; password manager; autofill;
profiles; DevTools; private windows; updater; huge active upstream; MPL-2.0; Windows-first.
Brave already proves that a fork can own a distinctive UI and feature layer.

**Weaknesses for MERCURY:** massive commercial surface to strip (rewards, wallet, VPN, AI,
search deal); every UI change is in C++/Views; rebasing a large fork delta is expensive; the
Chromium cadence is fast.

**History controls:** gate `HistoryTabHelper` / `history::HistoryService::AddPage` with a
per-tab/per-site policy. Well-bounded.

### 4.2 Helium (Chromium fork)

**Strengths:** privacy-first Chromium with less commercial baggage than Brave; complete
Chromium stack; active; Windows packaging.

**Weaknesses:** GPL-3.0 for its own code (copyleft); beta; macOS/Linux are the primary
development platforms per its README; the UI is Chromium's, so identity work is the same
Views problem.

### 4.3 Sol (CEF application)

**Strengths:** exactly MERCURY's architecture family, but far more advanced: CEF Chrome
Runtime, React/TS UI, profiles, passwords, extensions, Spaces, split view, custom shortcuts;
MPL-2.0; builds against a pinned prebuilt CEF (no Chromium checkout); sandbox kept on.

**Weaknesses:** beta, one maintainer, 18 stars, Windows-only, depends on a personal CEF fork,
extension support is inherently partial, and it still has to build much of the browser. It is
a superb **reference** and a possible **accelerator**, not a mature foundation.

### 4.4 Zen (Firefox fork)

**Strengths:** complete Firefox stack; MPL-2.0; Windows/macOS/Linux; CSS/JS UI layer (Zen
Mods, workspaces, compact mode, split view); 46k stars and active community; UI iteration
without C++ rebuilds.

**Weaknesses:** Gecko performance relative to Chromium must be measured; beta; add-on signing
and upstream rebasing; smaller extension ecosystem than Chrome's.

### 4.5 Floorp (Firefox fork)

**Strengths:** the most feature-rich Firefox fork; long-lived; Windows support; MPL-2.0.
**Weaknesses:** same Gecko questions; less purpose-built as a design canvas than Zen.

### 4.6 Min (Electron)

**Strengths:** fastest UI iteration; Apache-2.0; small and clean.
**Weaknesses:** not a full browser (no Chrome extensions, limited password/autofill/profile
story), Electron overhead. Useful as a UI prototype, not as the product foundation.

### 4.7 Current MERCURY (CEF)

**Strengths:** owns every pixel; already has history pause/rules data model, ad blocking,
privacy policy, session persistence; builds in minutes against prebuilt CEF.
**Weaknesses:** [confirmed in this pass] tab-strip overflow at ~15 tabs, a process-tree exit
when activating a tab with 15 tabs open, default CEF profile singleton, sandbox not active in
the tested build, renderer processes opening the SQLite database, full-table rewrites per
navigation, stale documentation.

---

## 5. Feature matrix (shortlist)

Rows are the capabilities named in the brief. ✓ working · ◐ partial · ? claimed/unverified · ✗ absent.

| Capability | Brave | Helium | Zen | Sol | Current MERCURY |
|---|---|---|---|---|---|
| Navigation and address bar | ✓ | ✓ | ✓ | ✓ | ✓ |
| Standard keyboard shortcuts | ✓ | ✓ | ✓ | ✓ | ◐ (page-focused only) |
| Customizable keyboard shortcuts | ◐ | ◐ | ◐ | ✓ [R] | ✗ |
| Tabs | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tab groups | ✓ | ✓ | ✓ | ✓ [R] | ◐ (basic) |
| Pinned tabs | ✓ | ✓ | ✓ | ✓ [R] | ✗ |
| Bookmarks | ✓ | ✓ | ✓ | ✓ [R] | ◐ (basic panel) |
| History | ✓ | ✓ | ✓ | ✓ [R] | ◐ (basic panel) |
| Downloads | ✓ | ✓ | ✓ | ✓ [R] | ◐ (session-only) |
| Extension support | ✓ | ✓ | ✓ | ◐ [R] | ✗ |
| Password management | ✓ | ✓ | ✓ | ✓ [R] | ✗ |
| Autofill | ✓ | ✓ | ✓ | ✓ [R] | ✗ |
| Private browsing | ✓ | ✓ | ✓ | ? | ◐ (private tabs) |
| Developer tools | ✓ | ✓ | ✓ | ? | ✗ (remote debugging only) |
| Session restoration | ✓ | ✓ | ✓ | ? | ◐ (tabs only, not active tab) |
| Search suggestions | ✓ | ◐ | ✓ | ? | ✗ |
| Profiles | ✓ | ✓ | ✓ | ✓ [R] | ✗ |
| Browser settings | ✓ | ✓ | ✓ | ✓ | ◐ (overlay) |
| Website permissions | ✓ | ✓ | ✓ | ✓ [R] | ◐ (policy, no UI) |
| Cookies and site storage | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Per-tab history pause** | ✗ | ✗ | ✗ | ✗ | ✗ |
| **Per-site history pause UI** | ✗ | ✗ | ✗ | ✗ | ◐ (backend rules, no UI) |

The last two rows are the point: no foundation provides MERCURY's defining feature. It is
MERCURY's work in every scenario, which is why "history-control fit" is a separate criterion.

---

## 6. Comparison against the current MERCURY project

### 6.1 What the current CEF app provides that a full-browser fork would not

- Total control of the browser chrome and its rendering path.
- A small, comprehensible C++ codebase (≈ 30 source files).
- Fast builds against a prebuilt CEF.
- An existing history-rule engine and SQLite schema shaped around MERCURY's feature.

### 6.2 What a full-browser fork provides that the current app does not

- A complete, tested conventional browser (extensions, passwords, autofill, profiles,
  permissions, downloads, DevTools, printing, zoom, find, accessibility, update mechanism).
- A mature session/profile/storage architecture.
- A maintained engine update path with sandboxing and security response.
- Community scrutiny and years of bug fixing.

### 6.3 Strategic options against the current state

| Option | Gain | Loss | Verdict |
|---|---|---|---|
| **Stay on CEF (current)** | Full UI control; small code; existing history logic | Must rebuild most browser features; stability gaps; slower path to an everyday browser | Only for a deliberately minimal product |
| **CEF + web UI (Sol model)** | Much faster UI iteration; keeps CEF; full control | Still building browser infrastructure; depends on CEF patches; Sol-level effort | Strong middle path if CEF is kept |
| **Fork Brave (Chromium)** | Complete browser; Chrome extensions; performance; MPL | Heavy fork; Views UI; large rebase cost; commercial baggage | Recommended Chromium path |
| **Fork Zen/Floorp (Firefox)** | Complete browser; easiest bespoke UI; MPL | Gecko performance must be measured; Firefox ecosystem | Recommended overall, gated on bake-off |
| **Fork Sol** | Closest existing architecture; React UI; CEF | Beta, single maintainer; you inherit someone else's unfinished product | Not recommended as foundation |

---

## 7. What could change the recommendation

1. **Bake-off result:** if Firefox is materially slower or heavier than Chromium on the
   reference workloads, choose Brave.
2. **Chrome-extension requirement:** if full Chrome Web Store compatibility becomes
   non-negotiable, choose a Chromium fork.
3. **Licensing intent:** if MERCURY must be fully open source, Helium becomes more attractive;
   if it must stay closed, Helium's GPL is disqualifying.
4. **UI ambition:** the more art-directed the MERCURY interface is, the stronger the case for
   the Firefox (CSS/JS) path.
5. **Team skills:** if the team will remain C++/Views-only, Chromium lowers the learning curve;
   if a designer/front-end collaborator will drive the identity, Firefox is far more effective.

---

## 8. Verdict

- **Best overall fit for MERCURY's stated goals:** Zen/Floorp family (Firefox), conditional on
  the performance bake-off.
- **Best Chromium alternative:** Brave.
- **Best architectural reference for a CEF future:** Sol.
- **Current MERCURY:** retain as a prototype and history-control test bed; do not carry it
  forward as the product foundation.

See [MERCURY_TARGET_ARCHITECTURE.md](MERCURY_TARGET_ARCHITECTURE.md) for the proposed target
architecture and [MIGRATION_PLAN.md](MIGRATION_PLAN.md) for how a migration would be staged.
