# MERCURY — CEF Views Styling Research

**Phase:** Milestone 3 (Interface and design system)
**Date:** 2026-12-10
**Status:** Research complete — implementation proceeding with Native CEF Views

---

## 1. Purpose

Determine how far CEF Views (CEF 150, branch `7871`) can be customized to deliver MERCURY's ASCII / retro-computing design without introducing a separate frontend runtime.

Sources: local CEF 150 public headers in `X:\cef\cef_binary_150.0.25+...\include\views\` and CEF's C++ API documentation embedded in those headers.

## 2. Supported customization (verified in headers)

| Capability | API | Notes |
|------------|-----|-------|
| Solid background colors | `CefView::SetBackgroundColor(cef_color_t)` | Any view/panel; primary styling mechanism. |
| Per-state text colors | `CefLabelButton::SetTextColor(state, color)`, `SetEnabledTextColors(color)` | NORMAL / HOVERED / PRESSED / DISABLED. |
| Fonts | `CefLabelButton::SetFontList`, `CefTextfield::SetFontList` | `"Consolas, 'Courier New', monospace 13px"` format supported. |
| Text content | `CefLabelButton::SetText`, `CefTextfield::SetText` | ASCII glyphs usable as indicators/icons. |
| Layout | `CefPanel::SetToBoxLayout(CefBoxLayoutSettings)`, `CefBoxLayout::SetFlexForView` | `horizontal`, `inside_border_insets`, `between_child_spacing`, alignments. |
| Sizing | `CefViewDelegate::GetPreferredSize/GetMinimumSize/GetMaximumSize`, `CefLabelButton::SetMinimumSize/SetMaximumSize` | Fixed chrome heights. |
| Borders (simulated) | 1px child panels with border color + inner panel with fill color | No native border API; composition required. |
| Icons | `CefLabelButton::SetImage(state, CefImage)`, `CefWindow::SetWindowIcon` | ASCII glyphs preferred for identity. |
| Tooltips / accessibility | `CefButton::SetTooltipText`, `SetAccessibleName`; `CefTextfield::SetAccessibleName` | Accessibility retained. |
| Theme integration | `CefViewDelegate::OnThemeChanged`, `CefWindow::SetThemeColor` | Re-apply tokens when OS theme changes. |
| Window title | `CefWindow::SetTitle` | Already used ("MERCURY - ..."). |
| Draggable regions | `CefWindow::SetDraggableRegions` | Available if chrome becomes frameless. |

## 3. Not supported / limitations (verified)

| Limitation | Impact | Workaround |
|------------|--------|------------|
| **No `OnPaint`/canvas hook in public Views API** | Cannot custom-draw arbitrary shapes, gradients, scanlines, rounded corners, or text glyph effects. | Compose solid-color panels; use ASCII text glyphs (`[ ]`, `#`, `>`, `*`) as visual language. |
| **Font-list strings must be strictly formatted** | A quoted multi-family list (`"Consolas, 'Courier New', monospace 12px"`) causes a CEF assertion (`0x80000003` in `libcef.dll`) at runtime. | Use `"Consolas, 12px"` / `"Consolas, Bold 13px"`; validated during Milestone 3. |
| **Flex views consume remaining chrome width** | Giving the address panel `flex=1` left later fixed controls (`[SECURE]`, `[ADS]`, menu) clipped. | Use a fixed-size delegate for the address panel; reserve width for indicators. |
| **No border API** (`SetBorder` absent) | Thin borders must be built from nested panels. | 1px outer panel in border color + inner panel in surface color. |
| **No shadow / opacity / gradient API** | Flat, crisp look required. | Fits the retro terminal aesthetic; depth via color contrast. |
| **No animation/timer API in Views** | No pulsing caret or transitions on chrome. | Static state changes via `SetBackgroundColor` / text color; keep it minimal. |
| **`CefTextfield::SetTextColor` removed in CEF 150** (`CEF_API_REMOVED(15000)`) | Cannot set default textfield color directly. | `ApplyTextColor(color, CefRange())` on an empty range applies to whole text; re-apply after `SetText`. |
| **No explicit Enter-key delegate for textfields** | Address bar cannot be submitted with Enter through public API alone. | Provide a `GO >` button; document limitation. |
| **`CefLabelButton` requires a `CefButtonDelegate`** | Static labels need a lightweight no-op delegate. | Shared `MercuryNoOpButtonDelegate` with ref-counting. |
| No frameless-window customization beyond `SetDraggableRegions` | Standard native window frame initially retained. | Future milestone if desired. |

## 4. Design consequences

1. **Design system must be token-driven in C++** (`src/ui/theme.h`) — colors, fonts, spacing, heights — applied programmatically when views are created and in `OnThemeChanged`.
2. **ASCII language is an advantage**, not a compromise: brackets, separators, and glyph indicators are ordinary text and fully supported by Labels/Buttons.
3. **Custom drawing is not needed** for the intended aesthetic; all target visuals are rectangles, text, and spacing — all achievable with stock Views widgets.
4. **Modularity** enforced by one class per chrome component (tab strip, toolbar, status bar), each owning its subviews and delegates, with a single `ChromeView` composing them; `MercuryApp` only creates the window and browser view.
5. **Separation** preserved: UI classes never call CEF network/services directly; they receive a `MercuryClient` for navigation commands.

## 5. Corrections (2026-12-16)

Two earlier "not supported" claims were re-verified against the CEF 150 public headers and are wrong:

- **Enter in a `CefTextfield`** is supported: `CefTextfieldDelegate::OnKeyEvent` receives a `CefKeyEvent` (with `windows_key_code` / `native_key_code`), so a textfield delegate can consume the Enter key and trigger a submit action.
- **Right-click context menus** are supported on the page: `CefContextMenuHandler` (`OnBeforeContextMenu`, `RunContextMenu`, `OnContextMenuCommand`).

See `UX_AUDIT.md` (finding H2) and `UX_DESIGN.md` (section 13) for the resulting design decisions.

## 6. Alternatives evaluated (not adopted)

- **Embedded HTML/CSS chrome in a CEF browser view** — full styling freedom, but introduces a second rendering surface and IPC; rejected (adds complexity, conflicts with "native Views and no frontend runtime" decision).
- **Native HWND overlays / Direct2D** — enables custom painting, but breaks Views integration and accessibility; rejected.
- **React/TypeScript UI** — explicitly rejected by stakeholder for styling-only purposes.

## 7. Conclusion

Native CEF Views can deliver the intended retro-computing interface using composition, typography, color tokens, and ASCII glyphs. No architecture change is required. The limitations above are acknowledged and accounted for in `DESIGN.md` and the implementation.
