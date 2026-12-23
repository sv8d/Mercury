# MERCURY UX Design System

Date: 2026-12-16
Status: Complete (Phase 2, corrected against source and CEF 150 headers)
Applies to: Native CEF Views browser chrome

This design system extends the baseline in `docs/DESIGN.md`. It is the design direction for the UX overhaul described in `UX_AUDIT.md`. It preserves the ASCII / retro-computing identity while fixing layout, discoverability, and missing functionality.

## 1. Design intent

MERCURY is a modern, speed-first, privacy-focused browser with an ASCII / retro-computing aesthetic. It should feel like a premium retro workstation from an alternate version of the future: monospaced type, charcoal/black/off-white palette, muted green phosphor accents, thin borders, and structured layouts. It is not a gimmicky hacker terminal.

Principles:

- **Legible first.** Contrast and spacing always beat decoration.
- **Flat and crisp.** No gradients, glow, scanlines, or opacity tricks.
- **Rectangles and text.** All visuals are panels and glyphs (CEF Views limitation).
- **Predictable.** Users should understand the interface without documentation.
- **State visible.** Loading, secure, paused, and tab state are shown with glyphs and colors.

## 2. Color palette

All colors are opaque ARGB (`cef_color_t`).

| Token | Hex | Use |
|---|---|---|
| `kBackground` | `0xFF0B0E0C` | Window / chrome base (charcoal-black) |
| `kSurface` | `0xFF141815` | Panels, toolbar, tab strip |
| `kSurfaceRaised` | `0xFF1C221D` | Active tab, hovered panel |
| `kBorder` | `0xFF3A463B` | 1px panel borders, dividers |
| `kText` | `0xFFE8E6D8` | Off-white primary text |
| `kTextMuted` | `0xFF9AA49A` | Secondary text, inactive labels |
| `kPhosphor` | `0xFF7CFF9B` | Active indicators, focus, "safe/secure" |
| `kPhosphorMuted` | `0xFF4FA36A` | Passive data, counters |
| `kAmber` | `0xFFE0B464` | Warnings, blocked/tracking indicators |
| `kDanger` | `0xFFE2726B` | Errors, insecure state |
| `kSelection` | `0xFF2B3A2E` | Selected text / active field background |

Contrast targets: primary text ≥ 7:1 on surface; phosphor ≥ 4.5:1.

## 3. Typography

Font lists must use the CEF format `"Family, [STYLES] SIZEpx"`. Do not use quoted multi-family lists (they cause a CEF assertion).

| Token | Font list | Size | Use |
|---|---|---|---|
| `kFontUI` | `"Consolas, 12px"` | 12 | Buttons, tabs, labels |
| `kFontUICompact` | `"Consolas, 11px"` | 11 | Status bar, counters |
| `kFontAddress` | `"Consolas, 13px"` | 13 | Address field |
| `kFontBrand` | `"Consolas, Bold 13px"` | 13 | `[MERCURY]` brand mark |

No italic. Bold only for brand/active tab.

## 4. Spacing and geometry

| Token | Value | Use |
|---|---|---|
| `kSpaceXS` | 2 | Icon/text gaps |
| `kSpaceS` | 4 | Button padding |
| `kSpaceM` | 8 | Panel insets |
| `kSpaceL` | 12 | Group gaps |
| `kBorderPx` | 1 | Simulated borders |
| `kTabHeight` | 30 | Tab strip row |
| `kToolbarHeight` | 40 | Address/navigation row |
| `kStatusHeight` | 22 | Bottom status row |
| `kButtonWidth` | 26 | Compact square buttons |
| `kAddressMinWidth` | 240 | Address field minimum width |

## 5. Component dimensions

| Component | Width / height | Notes |
|---|---|---|
| Tab strip row | height 30, full width | Contains tabs, groups, and new tab/group buttons. |
| Tab pill | variable width, height 30 | Label plus optional `[x]` close glyph. |
| Toolbar row | height 40, full width | Address field, nav cluster, indicators, menu. |
| Address field | min 240, flexible | Fixed-width delegate reserved for indicator buttons. |
| Status bar row | height 22, full width | Brand, history, privacy, counters. |
| Button | width from `MakeButton`, min height 18 | Set explicit widths for fixed clusters; flexible for growing labels. |
| Group header | variable | Collapse marker, name, and a menu glyph. |

## 6. Buttons and controls

### 6.1 Glyph vocabulary

| Glyph | Meaning |
|---|---|
| `>` | Active item / prompt / submit |
| `[<]` `[>]` | Back / forward |
| `[R]` | Reload |
| `[X]` | Stop loading / close |
| `[+]` | New tab |
| `[G+]` | New group |
| `[x]` | Close tab |
| `[-]` `[+]` | Group expanded / collapsed (tree convention) |
| `[xG]` | Close all tabs in group |
| `[C]` | Cycle group color |
| `GO >` | Submit address/search input |
| `[MERCURY]` | Brand mark |
| `[SECURE]` `[INSECURE]` | Connection state |
| `[ADS:n]` | Blocked ads/trackers count |
| `[PRIV]` | Private browsing active |
| `[BM]` | Bookmarks |
| `[DL]` | Downloads |
| `[MENU]` | Browser menu |
| `[HIST:ON]` `[HIST:PAUSED]` | History recording state |
| `[HIST:15m]` `[HIST:RESUME]` | Temporary history pause |
| `[TABS:a/b]` | Live/total tab count |

### 6.2 Button states

| State | Treatment |
|---|---|
| Normal | Surface background, text token. |
| Hover | `kSurfaceRaised` background; text becomes `kPhosphor`. |
| Pressed | `kSelection` background. |
| Focused | `kPhosphor` 1px border (composed) + `kPhosphor` text. |
| Disabled | `kTextMuted` text, no background change. |
| Selected | `kPhosphor` text, left marker `> `, `kSurfaceRaised` background. |

### 6.3 Buttons

- Use `MakeButton` from `src/ui/theme.h`.
- Every button gets an accessible name and tooltip.
- Fixed clusters use explicit widths; flexible labels use width 0.
- Static labels use a no-op delegate.

## 7. Tab states

| State | Treatment |
|---|---|
| Active | `kPhosphor` text, left marker `> `, `kSurfaceRaised` background. |
| Inactive | `kTextMuted` text, marker `  `. |
| Hover (tab label) | Background `kSurfaceRaised`, text `kPhosphor`. |
| Close (tab) | `[x]` glyph inside the tab pill, `kAmber` when closable, `kTextMuted` when tab is already closing. |
| Private tab | Prefix `[P] `; no persistence (by design). |
| Group collapsed | Header shows `[+]`; group tabs hidden. (Tree convention kept from the original implementation: `[+]` = collapsed/click to expand, `[-]` = expanded/click to collapse. This supersedes the inverse mapping suggested during the audit.) |
| Group expanded | Header shows `[-]`; group tabs visible with a tab count. |
| Suspended tab | Shown dimmed (`kTextMuted`), no live browser. |

## 8. Menus and dialogs

CEF Views has no native popup menu API for chrome widgets, so chrome menus are implemented as panel overlays with a click-away handler, or as a dedicated view opened from a `[MENU]` button. For right-clicks on the page content, CEF's client-side context menu API (`CefContextMenuHandler`) can supply a native menu.

### 8.1 Menu items

| Menu | Items |
|---|---|
| Browser menu | New Tab, New Group, Close Tab, Toggle History, Settings, Bookmarks, Downloads |
| Tab context menu | Activate, Close, Close Others, Copy URL, Open in New Tab |
| Group context menu | Rename, Cycle Color, Collapse/Expand, Close Group Tabs |
| Toolbar menu | Back, Forward, Reload, Stop, Toggle Private Mode |

Every item has a glyph, tooltip, and keyboard shortcut where applicable.

### 8.2 Dialogs

Dialogs (for example, rename group, confirm close) should use a bordered panel, a single OK/Cancel pair, and clear labels. Use the existing token colors. No custom drawing.

## 9. Input fields

| Field | Behavior |
|---|---|
| Address field | Shows the active tab's URL. Supports URL or search query. Enter submits. Clear button. (Enter submit is feasible via `CefTextfieldDelegate::OnKeyEvent`, which receives a `CefKeyEvent`.) |
| Search field (if added) | Text input; Enter submits to the default search engine. |
| Settings fields | Text inputs with labels; changes apply immediately and persist to the database. |
| Dialog inputs | Single-line text inputs; OK/Cancel. |

Input fields use `kBackground` fill, `kBorder` 1px border, `kText` text, `kFontAddress` for the address field, and `kPhosphor` focus indicator.

## 10. Hover, focus, active, disabled, and selected states

| State | Treatment |
|---|---|
| Hover | `kSurfaceRaised` background via `SetBackgroundColor`; text becomes `kPhosphor`. |
| Focus | `kPhosphor` 1px border (composed) + `kPhosphor` text. |
| Active | `kPhosphor` text; left marker `> `; `kSurfaceRaised` background. |
| Disabled | `kTextMuted` text, no background change. |
| Selected | Same as active, plus `kSelection` background for pressed/selected containers. |

## 11. Responsive behavior

The chrome is designed for a minimum window width of 1024 px. Below that:

- The toolbar wraps: address field first, then nav cluster.
- The tab strip scrolls horizontally (if supported by the layout) or shows a tab menu.
- The status bar wraps into two lines.

No responsive redesign is required for now; record as a known limitation.

## 12. Accessibility

- Every button sets `SetAccessibleName()` and tooltip text.
- Text colors meet contrast targets; no information is conveyed by color alone (glyphs carry meaning).
- Tab order follows visual order.
- Keyboard navigation to be validated with CEF's built-in focus handling.

## 13. Technical feasibility notes (verified against CEF 150 headers)

The design above assumes the following CEF APIs are available (they are part of the CEF 150 public client API). None are used by the current implementation yet; they are the mechanism for the missing interactions listed in `UX_AUDIT.md`:

| Interaction | API | Notes |
|---|---|---|
| Enter submits the address field | `CefTextfieldDelegate::OnKeyEvent` (receives `CefKeyEvent`) | The textfield delegate can consume the Enter key and trigger the same action as `GO >`. |
| Right-click context menu on the page | `CefContextMenuHandler` (`OnBeforeContextMenu`, `RunContextMenu`, `OnContextMenuCommand`) | Used by `MercuryClient` if wired. |
| Downloads | `CefDownloadHandler` (`CanDownload`, `OnBeforeDownload`, `OnDownloadUpdated`) | Used by `MercuryClient` if wired; feeds a Downloads view. |
| Global keyboard shortcuts | `CefKeyboardHandler`, `CefWindowDelegate::OnKeyEvent` | Needed for Ctrl+T, Ctrl+W, Ctrl+L, Ctrl+Tab, Alt+Left/Right. |

## 14. Non-goals

- Full custom drawing (not supported by CEF Views).
- Animation or transitions (not supported).
- React/TypeScript (explicitly rejected).
- Replacing the existing functional subsystems.
