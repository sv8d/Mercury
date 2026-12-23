# MERCURY UX Audit

Date: 2026-12-16
Status: Complete (Phase 1) - verified against source and a clean-directory runtime run

## 1. Scope and method

- Inspected all UI source under `src/ui` (chrome, tab strip, toolbar, status bar, theme) and the wiring in `src/tabs`, `src/app`, `src/history`, `src/adblock`, `src/privacy`, `src/performance`, and `src/storage`.
- Ran the built app (`mercury.exe` from `X:\mercury_build\Release`) from a clean directory (`X:\mercury_audit_run`). Observed:
  - 6 `mercury` processes (1 main + 5 CEF subprocesses: GPU, utility, renderer).
  - Main window title `MERCURY - Example Domain`.
  - `mercury.db` (SQLite) created in the data directory; legacy text files were not required.
- Cross-checked every finding against the CEF 150 public headers in `X:\cef\cef_binary_150.0.25+...` (for example `CefTextfieldDelegate::OnKeyEvent`, `CefContextMenuHandler`, `CefDownloadHandler`, and `CefKeyboardHandler` availability).

## 2. Current experience

The browser chrome is composed of four rows (built in `src/ui/chrome_view.cc`):

```
+--------------------------------------------------------+
| [Tab strip]   <- src/ui/tab_strip_view.cc            |
+--------------------------------------------------------+
| [Toolbar]     <- src/ui/toolbar_view.cc              |
+--------------------------------------------------------+
| [Page area]   <- CefBrowserView children of active tab|
+--------------------------------------------------------+
| [Status bar]  <- src/ui/status_view.cc               |
+--------------------------------------------------------+
```

### 2.1 Tab strip

Current controls:

| Control | Behavior | Location |
|---|---|---|
| `[MERCURY]` | Static brand label (width 110, `kFontBrand`). | `tab_strip_view.cc` `Rebuild()` |
| Tab rows | Label shows a marker (`> ` for active, `  ` otherwise), an optional `[P]` prefix for private tabs, and `[id] title`. Clicking the label activates the tab. A separate `[x]` button (width 30) closes the tab. | `AddTabRow()` |
| Group headers | Collapse marker (semantics inverted; see finding M2), group name (width 92), a `[C]` button (width 30) to cycle group color, and an `[xG]` button (width 40) to close all tabs in the group. Clicking the header toggles collapse. | `Rebuild()` |
| `[+]` | Creates a new tab. If any group exists, the new tab is assigned to the last group's id. | `Rebuild()` |
| `[G+]` | Creates a new group. The group is hard-coded to the name `GROUP`. | `Rebuild()` |

Fixed widths (see finding C2 / M8): brand 110; ungrouped tab label 180; grouped tab label 150; tab close 30; group header 92; `[C]` 30; `[xG]` 40; new tab button 39 (`kButtonWidth * 1.5`); new group 48.

### 2.2 Toolbar

Current controls (order matters):

| Control | Behavior | Location |
|---|---|---|
| `[<]` `[>]` `[R]` `[X]` | Back, forward, reload, stop loading (each min width 26). | `NavButton()` |
| Address textfield | Shows the active tab's URL. No placeholder. No Enter handling; `GO >` is the only submit. | `ToolbarView::Sync()` / constructor |
| `GO >` | Loads the text in the address field as a URL via `MercuryClient::LoadURL()`. | line 76 |
| `[SECURE]` / `[INSECURE]` | Reflects the URL scheme only (`url.rfind("https://", 0)`). | `ToolbarView::Sync()` line 127 |
| `[ADS:n]` | Blocked ads/trackers count (updated via `SetStats`). | line 89 / `SetStats()` |
| `[PRIV]` | Creates a private tab with URL `https://example.com`. | line 93 |
| `[BM]` | Dead button (null callback). | line 100 |
| `[DL]` | Dead button (null callback). | line 102 |
| `[MENU]` | Dead button (null callback). | line 104 |

The address panel is a fixed 560x40 panel (`FixedSizeDelegate(560, kToolbarHeight)`).

### 2.3 Status bar

Current controls:

| Control | Behavior |
|---|---|
| `MERCURY // READY` | Static brand/status label (flex 1, left aligned). |
| `[HIST:ON]` / `[HIST:PAUSED]` | Toggles history recording. |
| `[HIST:15m]` / `[HIST:RESUME]` | Temporarily pauses history for 15 minutes. |
| `TRACKERS:n  ADS:n` | Blocked request counters (flex 0, right aligned). |
| `[TABS:a/b]` | Live/total tab count (width 90). |

## 3. Findings

Severity scale: **Critical** (broken or unusable), **High** (missing core functionality), **Medium** (confusing or fragile), **Low** (naming or convention issues).

| ID | Severity | Area | Finding | Evidence | Proposed improvement |
|---|---|---|---|---|---|
| C1 | Critical | Toolbar | `[BM]`, `[DL]`, `[MENU]` are dead buttons: created with `nullptr` callbacks, so bookmarks, downloads, and the browser menu do nothing. | `src/ui/toolbar_view.cc:100-105` | Wire them to real surfaces: a Bookmarks view, a Downloads view, and a browser menu (panel overlay / menu model). |
| C2 | Critical | Tab strip | Tab strip cannot handle many tabs: fixed widths overflow the ~800px row (brand 110 + per ungrouped tab 180 + 30; 4+ ungrouped tabs exceed 800). | brand 110 (`tab_strip_view.cc:69`), ungrouped tab label 180 (`tab_strip_view.cc:78`), tab close 30 (`AddTabRow`) | Use flexible tab pills with an inline `[x]` close glyph; allow horizontal scrolling or a tab menu for overflow. |
| H1 | High | General | Missing core surfaces: bookmarks, downloads, settings, history list. No view code exists for any of them; settings are persisted (SQLite key/value) but have no UI. | no references in `src/ui` | Add dedicated modular views (Bookmarks, Downloads, Settings, History) reachable from a real menu. |
| H2 | High | Toolbar | The address bar does not submit on Enter and has no search support: only `GO >` loads the text, and any non-URL text is passed to `LoadURL()`. No placeholder is set. | `src/ui/toolbar_view.cc:60-79`, no textfield delegate | Add Enter handling via `CefTextfieldDelegate::OnKeyEvent` (feasible in CEF 150), detect URL vs search query, set a placeholder, and keep `GO >` as an explicit submit. |
| H3 | High | Tab management | "New tab" opens `https://example.com`; there is no homepage / new tab page. | `src/ui/tab_strip_view.cc:118-123`, `src/ui/toolbar_view.cc:93-95` | New tabs should open a blank/home page (for example `about:blank` or a MERCURY home view), decided in Phase 3. |
| H4 | High | General | No context menu anywhere: no `CefContextMenuHandler` is implemented on `MercuryClient`, and no chrome-level context menu exists. | `src/app/mercury_client.h` handler list | CEF 150 exposes `CefContextMenuHandler`; wire it for the page area (and consider chrome-level menus as panel overlays). |
| H5 | High | General | Downloads are not handled: no `CefDownloadHandler` is implemented on `MercuryClient`; `[DL]` is dead. | `src/app/mercury_client.h` handler list | Implement a download handler and a Downloads view in Phase 3. |
| M1 | Medium | Tab strip | Tab close is a separate button, not part of the tab pill: the label and `[x]` are two sibling controls, so the row is split into two clickable elements. | `AddTabRow()` adds label (width 180/150) then `[x]` (width 30) | Make each tab a pill with the label and a `[x]` close glyph inside the same pill. |
| M2 | Medium | Tab strip | Group controls are fragmented: header toggle, `[C]`, `[xG]` are three separate buttons with no unified menu; collapse marker semantics are inverted relative to the design direction (`collapsed` renders `[+] `, `expanded` renders `[-]`). | `src/ui/tab_strip_view.cc:83-103` | One menu per group (collapse, rename, cycle color, close group tabs) with a clear state glyph (`[-]` collapsed, `[+]` expanded per `UX_DESIGN.md`). |
| M3 | Medium | Tab strip | The new tab button silently assigns the new tab to the last existing group if one exists; users cannot tell where a new tab will land. | `src/ui/tab_strip_view.cc:118-123` | Create new tabs ungrouped (or ask which group). |
| M4 | Medium | Tab strip | The new group button creates a group named `GROUP`, while the button is labeled `[G+]`. | `src/ui/tab_strip_view.cc:126-129`, `TabManager::CreateGroup("GROUP", ...)` | Default new group name should match the button (`G+1`) or prompt for a name. |
| M5 | Medium | Status bar | The status row is crowded and cryptic: brand, two history toggles, counters, and tab counts are packed with no grouping or separators; history controls are undiscoverable. | `src/ui/status_view.cc` | Group status items (brand, history, privacy, counters) with separators; keep one control per concern. |
| M6 | Medium | General | No loading or error feedback: navigation buttons have no load state, and load errors (`OnLoadError`) are not surfaced in the UI. | `src/ui/toolbar_view.cc` nav buttons; `MercuryClient::OnLoadError` | Show a loading glyph/state on the active tab and surface load errors in the status bar. |
| M7 | Medium | Toolbar | The secure indicator reflects only the URL scheme, not the actual certificate state. | `src/ui/toolbar_view.cc:127` | Reflect certificate state via CEF load/frame status data, not the URL scheme alone. |
| M8 | Medium | General | Inconsistent spacing, sizing, typography, and alignment across rows: mixed fonts (`kFontUI` 12px, `kFontUICompact` 11px, `kFontBrand` 13px bold), ad-hoc fixed widths (110/180/150/92/30/40/48/26/560/52/80/72/60/44/66/96/86/90), and inconsistent panel insets (tab strip 4/2, toolbar 8/4/4/4, status 8/2/8/2). | `src/ui/theme.h` tokens; each view constructor | Move to the token system in `UX_DESIGN.md`; use one layout recipe per row. |
| M9 | Medium | Toolbar | The address field text color is forced to phosphor via `ApplyTextColor(kPhosphor, CefRange())`, and the field has no placeholder or clear affordance. | `src/ui/toolbar_view.cc` `Sync()` | Keep the address field visually subordinate; add placeholder and (later) clear button. |
| M10 | Medium | Tab strip | The tab label and close button have different styles: label uses active/ inactive text colors, close is always amber even when the tab is not closable (suspended) or inactive. | `AddTabRow()` | Close glyph in `kAmber` only when the tab is closable; dim suspended tabs. |
| L1 | Low | Tab strip | The active tab marker `> ` and the inactive marker `  ` are cryptic; accessible names are ad hoc (`"Activate tab 3"`, `"Close tab 3"`). | `AddTabRow()` | Use clearer glyphs or add tooltips/accessibility names for every control. |
| L2 | Low | Tab strip | The new group button label `[G+]` does not match the created group name `GROUP`. | `tab_strip_view.cc:126-129` | Same as M4. |
| L3 | Low | Toolbar | The `[PRIV]` button creates a new private tab (with the placeholder URL) on every click; its label gives no hint that each click opens a new private tab. `[BM]`, `[DL]`, `[MENU]` have accessible names but no behavior. | `src/ui/toolbar_view.cc:100-105` | Tooltips/accessibility names should describe the actual action once wired. |

Additional observations that are not defects yet but constrain the redesign:

- Keyboard shortcuts: none are registered anywhere (no `CefKeyboardHandler`, no `RegisterKeyboardHandler`). CEF does expose keyboard event handling for views (`CefWindowDelegate::OnKeyEvent`, `CefTextfieldDelegate::OnKeyEvent`), so shortcuts can be added without leaving Native CEF Views.
- New tab default URL: every "new tab" path uses `https://example.com` (placeholder), not a real new tab page.
- Private tabs: created with `private_mode=true`; they are excluded from persistence by design (flagged in the UI only by the `[P]` prefix and `[PRIV]` indicator).

## 4. Interactions that the CEF 150 API can support (verified in headers)

The current code does not use these, but they are available and should be part of the redesign:

| Interaction | API | Notes |
|---|---|---|
| Enter submits the address field | `CefTextfieldDelegate::OnKeyEvent` with a `CefKeyEvent` (`windows_key_code`/`native_key_code`) | Feasible; the textfield delegate can consume the Enter key and trigger the same action as `GO >`. |
| Right-click context menu on the page | `CefContextMenuHandler` (`OnBeforeContextMenu`, `RunContextMenu`, `OnContextMenuCommand`) | Feasible; currently `MercuryClient` does not implement it. |
| Downloads | `CefDownloadHandler` (`CanDownload`, `OnBeforeDownload`, `OnDownloadUpdated`) | Feasible; currently not implemented. |
| Global keyboard shortcuts | `CefKeyboardHandler` / `CefWindowDelegate::OnKeyEvent` | Feasible; currently not registered. |

## 5. Proposed redesign (for review)

The goal is a polished, intuitive everyday browser while preserving the ASCII / retro-computing identity. The design direction is specified in `UX_DESIGN.md`; the reasoning behind the major layout and interaction decisions is:

1. **Predictable chrome order**: tab strip, then toolbar (address/search first, navigation cluster after it), then page area, then status bar.
2. **One control, one action**: every button or menu item has a glyph, an accessible name, and a tooltip; dead buttons are replaced by real surfaces.
3. **State is visible**: loading, secure, paused, and tab state are shown with glyphs and colors, not just counters.
4. **Real surfaces for every apparent control**: `[BM]`, `[DL]`, and `[MENU]` become real views or menu items.
5. **Keep the identity**: monospaced type, charcoal/black/off-white palette, muted green phosphor accents, thin borders, ASCII glyphs - but flat and legible, not a gimmicky hacker terminal.
6. **Everyday workflows first**: address/search first, tab pills with inline close, a browser menu with New Tab, New Group, Close Tab, Toggle History, Settings, Bookmarks, Downloads; keyboard shortcuts (Ctrl+T, Ctrl+W, Ctrl+L, Ctrl+Tab, Alt+Left/Right) where feasible.

This audit is the input for Phase 2 (`UX_DESIGN.md`) and Phase 3 (incremental implementation). The design direction above is proposed for review before any code changes.
