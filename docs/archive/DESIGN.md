# MERCURY — Design System: ASCII / Retro Computing

**Version:** 0.1 (Milestone 3)
**Date:** 2026-12-10
**Applies to:** Native CEF Views browser chrome

---

## 1. Design intent

A modern browser that feels like a precision instrument from a vintage workstation: monospaced type, compact panels, thin borders, muted phosphor accents, and ASCII indicators. **Not** a command-line browser — pages render normally; the chrome carries the identity.

Principles:

- **Legible first.** Contrast and spacing always beat decoration.
- **Flat and crisp.** No gradients, glow, scanlines, or opacity tricks.
- **Rectangles and text.** All visuals are panels and glyphs (CEF Views limitation — see `VIEWS_STYLING_RESEARCH.md`).
- **Compact.** Every chrome row is intentionally thin.
- **Quiet.** Phosphor green is an accent, never a flood.

## 2. Color tokens

| Token | Hex | Use |
|-------|-----|-----|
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

All colors are opaque ARGB (`cef_color_t`). Contrast targets: primary text ≥ 7:1 on surface; phosphor ≥ 4.5:1.

## 3. Typography tokens

| Token | Font list | Size | Use |
|-------|-----------|------|-----|
| `kFontUI` | `Consolas, 12px` | 12 | Buttons, tabs, labels |
| `kFontUICompact` | `Consolas, 11px` | 11 | Status bar, counters |
| `kFontAddress` | `Consolas, 13px` | 13 | Address field |
| `kFontBrand` | `Consolas, Bold 13px` | 13 | `[MERCURY]` brand mark |

Font lists must follow CEF's documented `"Family, [STYLES] SIZEpx"` format. Quoted multi-family lists (e.g. `'Courier New', monospace`) trigger a CEF assertion — verified during Milestone 3 build validation. Consolas is the standard monospace face on Windows 10/11.

No italic, no decorative fonts. Bold only for brand/active tab.

## 4. Spacing and geometry

| Token | Value | Use |
|-------|-------|-----|
| `kSpaceXS` | 2 | Icon/text gaps |
| `kSpaceS` | 4 | Button padding |
| `kSpaceM` | 8 | Panel insets |
| `kSpaceL` | 12 | Group gaps |
| `kBorderPx` | 1 | Simulated borders |
| `kTabHeight` | 30 | Tab strip row |
| `kToolbarHeight` | 40 | Address/navigation row |
| `kStatusHeight` | 22 | Bottom status row |
| `kButtonWidth` | 26 | Compact square buttons |
| `kAddressMinWidth` | 240 | Address field |

## 5. Component styles

### 5.1 Window

- Title: `MERCURY - <page title>` (already implemented).
- Background: `kBackground`.
- Root layout: vertical BoxLayout — tab strip, toolbar, browser view (flex 1), status bar.

### 5.2 Tab strip

- Row height `kTabHeight`; background `kSurface`.
- Tab: bordered panel with label; active uses `kSurfaceRaised`, `kPhosphor` text, left marker `>`; inactive uses `kTextMuted`.
- Group indicator: colored 1px leading panel (group color token set) + group name label in `kPhosphorMuted`.
- New-tab button: `+` label button.

### 5.3 Toolbar

- Row height `kToolbarHeight`; background `kSurface`.
- Navigation buttons: `[<]`, `[>]`, `[R]`, `[X]` (back, forward, reload, stop) — ASCII labels, compact.
- Address field: `CefTextfield`, background `kBackground`, bordered by 1px panel; prefix `>` label; `GO >` button submits navigation.
- Indicators: `[SECURE]`/`[INSECURE]` (phosphor/danger), `[ADS:0]` (amber counters), `[PRIV]`.
- Menu: `[MENU]` button; bookmarks `[BM]`, downloads `[DL]`.

### 5.4 Status bar

- Row height `kStatusHeight`; background `kSurface`, top 1px border.
- Left: `MERCURY // READY` brand/status.
- Right: `TRACKERS:0  ADS:0  HIST:ON` counters (updated by future subsystems).

### 5.5 Interaction states

| State | Treatment |
|-------|-----------|
| Normal | Surface + text token |
| Hover | `kSurfaceRaised` background via `SetBackgroundColor` |
| Pressed | `kSelection` background |
| Focused | `kPhosphor` 1px border panel + `kPhosphor` text |
| Disabled | `kTextMuted` text, no background change |
| Loading | `[X]` stop button enabled; status `LOADING...` |

Animations: none (CEF Views has no animation API); state changes are immediate.

## 6. ASCII glyph vocabulary

| Glyph | Meaning |
|-------|---------|
| `>` | Active item / prompt / submit |
| `[<]` `[>]` | Back / forward |
| `[R]` | Reload |
| `[X]` | Stop loading / close |
| `[+]` | New tab |
| `[x]` | Close tab |
| `[-]` `[+]` | Group collapsed / expanded |
| `[xG]` | Close all tabs in group |
| `[C]` | Cycle group color |
| `GO >` | Submit address/search input |
| `[MERCURY]` | Brand mark |
| `[SECURE]` `[INSECURE]` | Privacy state |
| `[ADS:n]` `[TRK:n]` | Blocking counters |
| `[PRIV]` | Private-browsing state |
| `[BM]` `[DL]` `[MENU]` | Bookmarks / downloads / menu |

## 7. Accessibility

- Every button sets `SetAccessibleName()` and tooltip text.
- Text colors meet contrast targets; no information conveyed by color alone (glyphs carry meaning).
- Tab order follows visual order.
- Keyboard navigation to be validated with CEF's built-in focus handling.
- Address-bar Enter is supported via `CefTextfieldDelegate::OnKeyEvent` (see `UX_AUDIT.md` and `UX_DESIGN.md`); the `GO >` button remains as an explicit submit.

## 8. Non-goals for Milestone 3

- Full tab management logic (Milestone 4).
- Real ad-block counters (Milestone 5).
- Menu contents beyond placeholder access (later milestones).
- Animated effects (not supported by Views; intentionally omitted).
