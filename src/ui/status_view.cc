// MERCURY — Status bar: brand, counters, history state.
#include "src/ui/status_view.h"

#include "include/views/cef_box_layout.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

CefRefPtr<CefPanel> StatusView::Create() {
  CefRefPtr<CefPanel> status =
      CefPanel::CreatePanel(new ChromeHeightDelegate(kStatusHeight));
  status->SetBackgroundColor(kSurface);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets = CefInsets(kSpaceM, kSpaceXS, kSpaceM,
                                            kSpaceXS);
  settings.between_child_spacing = kSpaceL;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = status->SetToBoxLayout(settings);

  CefRefPtr<CefLabelButton> brand = MakeButton("MERCURY // READY", 0, nullptr,
                                               "MERCURY status");
  StyleButton(brand, kPhosphorMuted, kFontUICompact);
  brand->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  status->AddChildView(brand);
  layout->SetFlexForView(brand, 1);

  CefRefPtr<CefLabelButton> counters =
      MakeButton("TRACKERS:0  ADS:0  HIST:ON", 0, nullptr, "Browser counters");
  StyleButton(counters, kTextMuted, kFontUICompact);
  counters->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_RIGHT);
  status->AddChildView(counters);

  return status;
}

}  // namespace ui
}  // namespace mercury
