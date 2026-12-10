// MERCURY — Tab strip: retro terminal tabs and group markers.
#include "src/ui/tab_strip_view.h"

#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

CefRefPtr<CefPanel> TabStripView::Create() {
  CefRefPtr<CefPanel> strip =
      CefPanel::CreatePanel(new ChromeHeightDelegate(kTabHeight));
  strip->SetBackgroundColor(kSurface);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets = CefInsets(kSpaceS, kSpaceXS, kSpaceS,
                                            kSpaceXS);
  settings.between_child_spacing = kSpaceXS;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = strip->SetToBoxLayout(settings);

  // Brand mark.
  CefRefPtr<CefLabelButton> brand = MakeButton("[MERCURY]", 110, nullptr,
                                                "MERCURY browser");
  StyleButton(brand, kPhosphor, kFontBrand);
  strip->AddChildView(brand);

  // Group indicator (persistent group metadata is Milestone 4).
  CefRefPtr<CefLabelButton> group =
      MakeButton("[G1]", 42, nullptr, "Tab group 1");
  StyleButton(group, kPhosphorMuted, kFontUICompact);
  strip->AddChildView(group);

  // Active tab: phosphor border, raised surface, prompt marker.
  CefRefPtr<CefPanel> active_tab = CefPanel::CreatePanel(nullptr);
  active_tab->SetBackgroundColor(kPhosphor);
  CefBoxLayoutSettings tab_settings;
  tab_settings.horizontal = true;
  tab_settings.inside_border_insets = CefInsets(kBorderPx, kBorderPx,
                                                kBorderPx, kBorderPx);
  active_tab->SetToBoxLayout(tab_settings);
  CefRefPtr<CefLabelButton> active_label =
      MakeButton("> [1] about:blank", 220, nullptr, "Active tab");
  StyleButton(active_label, kPhosphor, kFontUICompact);
  active_label->SetBackgroundColor(kSurfaceRaised);
  active_tab->AddChildView(active_label);
  layout->SetFlexForView(active_tab, 1);
  strip->AddChildView(active_tab);

  // Inactive tab.
  CefRefPtr<CefLabelButton> inactive =
      MakeButton("[2] +", 60, nullptr, "New tab placeholder");
  StyleButton(inactive, kTextMuted, kFontUICompact);
  strip->AddChildView(inactive);

  // New tab control.
  CefRefPtr<CefLabelButton> add_tab =
      MakeButton("[+]", static_cast<int>(kButtonWidth * 1.5), nullptr,
                 "New tab");
  StyleButton(add_tab, kPhosphorMuted, kFontUI);
  strip->AddChildView(add_tab);

  return strip;
}

}  // namespace ui
}  // namespace mercury
