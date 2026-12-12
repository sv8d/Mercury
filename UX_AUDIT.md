# MERCURY UX Audit

Date: 2026-12-11
Status: Complete (Phase 1)

## 1. Scope and method

- Inspected all UI source under `src/ui` and the wiring in `src/tabs`, `src/app`, `src/history`, `src/adblock`, and `src/privacy`.
- Ran the built app (`mercury.exe`) from a clean directory. Observed the main window title `MERCURY - Example Domain` and the expected CEF multi-process topology (6 processes: main + renderer/utility/GPU).
- Used the existing design baseline in `docs/DESIGN.md` and `docs/VIEWS_STYLING_RESEARCH.md`.

## 2. Current experience

The browser chrome is composed of four rows:

```
[ Tab strip ] ─── [ Toolbar ] ─── [ Page area ] ─── [ Status bar ]
```

### 2.1 Tab strip

Current controls:

| Control | Behavior |
|---|---|
| `[MERCURY]` | Static brand label. |
| Tab rows | Label shows a marker (`> ` for active, `  ` otherwise), an optional `[P]` prefix for private tabs, and `[id] title`. Clicking the label activates the tab. A separate `[x]` button closes the tab. |
| Group headers | Show a collapse marker (`[+] ` or `[-] `), the group name, a `[C]` button to cycle group color, and an `[xG]` button to close all tabs in the group. Clicking the header toggles collapse. |
| `[+]` | Creates a new tab. If any group exists, the new tab is assigned to the last group's id. |
| `[G+]` | Creates a new group. The new group is named `GROUP` (the button label says `[G+]`). |

Problems:

- Each tab uses a fixed label width (180 for ungrouped, 150 for grouped) plus a separate 30px close button. With many tabs the row overflows and controls are clipped.
- The close button is separate from the tab label, so the tab pill is split into two clickable elements.
- The new tab button silently assigns to the last group when one exists.
- The new group button creates a group named `GROUP`, not `G+`.

### 2.2 Toolbar

Current controls:

| Control | Behavior |
|---|---|
| `[<]` `[>]` `[R]` `[X]` | Back, forward, reload, stop loading. |
| Address textfield | Shows the active tab's URL. No placeholder, no search support. |
| `GO >` | Loads the text in the address field as a URL. |
| `[SECURE]` / `[INSECURE]` | Reflects the URL scheme only. |
| `[ADS:0]` | Shows the count of blocked ads/trackers. |
| `[PRIV]` | Creates a private tab. |
| `[BM]` | Dead button (no callback). |
| `[DL]` | Dead button (no callback). |
| `[MENU]` | Dead button (no callback). |

Problems:

- The address field does not submit on Enter (no explicit Enter handling in the current Views API usage).
- Typing a search query and pressing Enter does nothing; only `GO >` triggers a URL load.
- The secure indicator does not reflect actual certificate state.
- `[BM]`, `[DL]`, and `[MENU]` appear interactive but do nothing.

### 2.3 Status bar

Current controls:

| Control | Behavior |
|---|---|
| `MERCURY // READY` | Static brand/status label. |
| `[HIST:ON]` / `[HIST:PAUSED]` | Toggles history recording. |
| `[HIST:15m]` / `[HIST:RESUME]` | Temporarily pauses history for 15 minutes. |
| `TRACKERS:0  ADS:0` | Shows blocked request counters. |
| `[TABS:0/0]` | Shows live/total tab counts. |

Problems:

- The row is crowded: brand, two history controls, counters, and performance are all packed without grouping or visual hierarchy.
- The history controls are cryptic and not discoverable.

## 3. Findings

Severity scale: **Critical** (broken or unusable), **High** (missing core functionality), **Medium** (confusing or fragile), **Low** (naming or convention issues).

| ID | Severity | Area | Finding | Evidence | Proposed improvement |
|---|---|---|---|---|---|
| C1 | Critical | Toolbar | `[BM]`, `[DL]`, `[MENU]` are dead buttons. | Created with `nullptr` callbacks in `src/ui/toolbar_view.cc`. | Replace with real views/menus (Bookmarks, Downloads, Browser menu) or remove the buttons. |
| C2 | Critical | Tab strip | Tab strip cannot handle many tabs; fixed widths cause clipping. | Each tab label is fixed at 180/150 px plus a 30 px close; no overflow/scroll handling in `src/ui/tab_strip_view.cc`. | Use flexible tab pills with a shared close glyph inside the pill; add overflow scrolling or a tab menu. |
| H1 | High | Toolbar | Missing core surfaces: bookmarks, downloads, settings, and history list. | No source references for bookmarks/downloads/settings/history list UI. | Add dedicated views for Bookmarks, Downloads, Settings, and History, reachable from a real menu. |
| H2 | High | Toolbar | Address bar does not submit on Enter and has no search support. | No Enter handler on `CefTextfield`; only `GO >` loads the text. | Add Enter-to-submit and a search/address mode (detect URL vs search query). |
| M1 | Medium | Tab strip | Tab close is a separate button, not part of the tab pill. | Tab label and close are separate child views. | Make each tab a pill with the label and a `[x]` close glyph inside the same pill. |
| M2 | Medium | Tab strip | Group controls are fragmented; no unified group menu. | Each group has a header, `[C]`, and `[xG]`. | Move group actions into a context menu or a group header menu. |
| M3 | Medium | Tab strip | New tab button assigns to the last group if one exists. | `[+]` uses the last group's id. | Create the new tab ungrouped, or ask which group to add it to. |
| M4 | Medium | Status bar | Status bar is crowded and cryptic; no grouping. | Brand, history controls, counters, and performance are all in one row. | Group related status items (history, privacy, performance) with separators. |
| M5 | Medium | Toolbar | No loading or error feedback for navigation. | Nav buttons do not change state based on load state. | Show a loading glyph on the active tab and surface load errors in the status bar. |
| M6 | Medium | General | No context menu (right-click) anywhere. | No context menu APIs are used in UI code. | Add a shared context menu for tabs, toolbar buttons, and the page area. |
| M7 | Medium | Toolbar | Secure indicator reflects only URL scheme. | `[SECURE]`/`[INSECURE]` set from `url.rfind("https://", 0)`. | Reflect actual certificate/secure state via CEF load handler data. |
| L1 | Low | Tab strip | Active tab marker and collapse indicators are cryptic. | Active tab prefix is `> `, collapse marker is `[+]`/`[-] `. | Use clearer glyphs or add tooltips/accessibility names. |
| L2 | Low | Tab strip | New group button creates a group named `GROUP`. | `[G+]` label vs. default name `GROUP`. | Default new group name should match the button or ask for a name. |
| L3 | Low | Toolbar | Private tab affordance is hidden in the toolbar. | `[PRIV]` creates a private tab but the label gives no hint. | Add a tooltip/accessibility name and a clearer private-mode indicator. |

## 4. Proposed redesign (for review)

The goal is a polished, intuitive everyday browser while preserving the ASCII / retro-computing identity. The redesign should not change the underlying subsystems (tabs, groups, history, ad-blocking, privacy). It should restructure the chrome and add missing surfaces.

### 4.1 Guiding principles

1. **Predictable browser chrome order**: address/search first, then navigation, then indicators, then status.
2. **One control, one action**: each button or menu item has a clear glyph, tooltip, and keyboard shortcut.
3. **Real surfaces for every apparent control**: `[BM]`, `[DL]`, and `[MENU]` become real views or menu items.
4. **State is visible**: loading, secure, paused, and tab state are shown with glyphs and colors, not just counters.
5. **Keep the identity**: monospaced type, charcoal/black/off-white palette, phosphor green accents, thin borders, ASCII glyphs.

### 4.2 High-level layout

```
+--------------------------------------------------------+
| [Tab strip]                                            |
|  tabs, groups, new tab/group                           |
+--------------------------------------------------------+
| [Toolbar]                                             |
|  address/search  [nav cluster]  [indicators] [menu]   |
+--------------------------------------------------------+
| [Page area]                                           |
|  active tab browser view                              |
+--------------------------------------------------------+
| [Status bar]                                          |
|  brand | history | privacy | counters                 |
+--------------------------------------------------------+
```

The toolbar should be reorganized as:

```
[address/search field] [<] [>] [R] [X]  [SECURE] [ADS:n] [PRIV] [MENU]
```

The tab strip should render each tab as a pill containing the tab label and a `[x]` close glyph, with the active tab visually distinct. Group headers should expose a single menu (collapse, rename, cycle color, close group tabs).

### 4.3 Interaction model

- Keyboard shortcuts (to be finalized in Phase 2):
  - `Ctrl+T` new tab
  - `Ctrl+W` close active tab
  - `Ctrl+L` focus address bar
  - `Ctrl+Tab` / `Ctrl+Shift+Tab` next/previous tab
  - `Alt+Left` / `Alt+Right` back/forward
- Right-click context menus for tabs, toolbar buttons, and the page area.
- Enter in the address field submits the typed URL or search query.

### 4.4 Rationale for major layout decisions

- **Address/search first:** the address bar is the primary task for an everyday browser. Placing it before the navigation cluster makes the most common action visible and immediate.
- **Navigation cluster after the address field:** back/forward/reload/stop modify the current page, while the address field submits a new navigation. This order matches user intent.
- **Unified menu for groups and global actions:** the current group controls are fragmented into the header, `[C]`, and `[xG]`. A single menu per group reduces clutter and makes actions discoverable.
- **Tab pills with an inline `[x]`:** each tab becomes one visual unit, so the label and close action are adjacent and less error-prone.
- **Status bar grouping:** brand, history, privacy, and counters are separated by glyphs so each cluster can be read independently.

This audit is the input for Phase 2 (design system) and Phase 3 (incremental implementation). The design direction above is proposed for your review before any code changes.
