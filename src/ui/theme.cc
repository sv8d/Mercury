// MERCURY — Retro-computing design tokens.
#include "src/ui/theme.h"

#include "include/views/cef_box_layout.h"
#include "include/views/cef_fill_layout.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_textfield.h"

namespace mercury {
namespace ui {

const cef_color_t kBackground = 0xFF0B0E0C;
const cef_color_t kSurface = 0xFF141815;
const cef_color_t kSurfaceRaised = 0xFF1C221D;
const cef_color_t kBorder = 0xFF3A463B;
const cef_color_t kText = 0xFFE8E6D8;
const cef_color_t kTextMuted = 0xFF9AA49A;
const cef_color_t kPhosphor = 0xFF7CFF9B;
const cef_color_t kPhosphorMuted = 0xFF4FA36A;
const cef_color_t kAmber = 0xFFE0B464;
const cef_color_t kDanger = 0xFFE2726B;
const cef_color_t kSelection = 0xFF2B3A2E;

const char* const kFontUI = "Consolas, 12px";
const char* const kFontUICompact = "Consolas, 11px";
const char* const kFontAddress = "Consolas, 13px";
const char* const kFontBrand = "Consolas, Bold 13px";

void StyleButton(CefRefPtr<CefLabelButton> button,
                 cef_color_t text_color,
                 const char* font_list) {
  StyleButtonOn(button, text_color, font_list, kSurface);
}

void StyleButtonOn(CefRefPtr<CefLabelButton> button,
                   cef_color_t text_color,
                   const char* font_list,
                   cef_color_t background_color) {
  button->SetBackgroundColor(background_color);
  button->SetFontList(font_list);
  button->SetTextColor(CEF_BUTTON_STATE_NORMAL, text_color);
  button->SetTextColor(CEF_BUTTON_STATE_HOVERED, kPhosphor);
  button->SetTextColor(CEF_BUTTON_STATE_PRESSED, kSelection);
  button->SetEnabledTextColors(text_color);
  button->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_CENTER);
}

CefRefPtr<CefLabelButton> MakeButton(
    const std::string& text,
    int width,
    MercuryButtonDelegate::Callback callback,
    const std::string& accessible_name) {
  CefRefPtr<CefLabelButton> button = CefLabelButton::CreateLabelButton(
      new MercuryButtonDelegate(std::move(callback)), text);
  StyleButton(button, kText, kFontUI);
  if (width > 0) {
    // Keep the minimum height below the smallest chrome row (tab strip = 30px).
    button->SetMinimumSize(CefSize(width, 18));
  }
  button->SetAccessibleName(accessible_name);
  button->SetTooltipText(accessible_name);
  return button;
}

CefRefPtr<CefPanel> MakeBorderedPanel(cef_color_t border, cef_color_t fill) {
  CefRefPtr<CefPanel> outer = CefPanel::CreatePanel(nullptr);
  outer->SetBackgroundColor(border);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets = CefInsets(kBorderPx, kBorderPx, kBorderPx,
                                            kBorderPx);
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  outer->SetToBoxLayout(settings);

  CefRefPtr<CefPanel> inner = CefPanel::CreatePanel(nullptr);
  inner->SetBackgroundColor(fill);
  inner->SetToFillLayout();
  outer->AddChildView(inner);
  return outer;
}

}  // namespace ui
}  // namespace mercury
