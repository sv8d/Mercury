// MERCURY — Status bar: brand, counters, history state.
#include "src/ui/status_view.h"

#include "include/views/cef_box_layout.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

StatusView::StatusView() {
  view_ = CefPanel::CreatePanel(new ChromeHeightDelegate(kStatusHeight));
  view_->SetBackgroundColor(kSurface);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets =
      CefInsets(kSpaceM, kSpaceXS, kSpaceM, kSpaceXS);
  settings.between_child_spacing = kSpaceL;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = view_->SetToBoxLayout(settings);

  CefRefPtr<CefLabelButton> brand = MakeButton("MERCURY // READY", 0, nullptr,
                                               "MERCURY status");
  StyleButton(brand, kPhosphorMuted, kFontUICompact);
  brand->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  view_->AddChildView(brand);
  layout->SetFlexForView(brand, 1);

  counters_ = MakeButton("TRACKERS:0  ADS:0  HIST:ON", 0, nullptr,
                         "Browser counters");
  StyleButton(counters_, kTextMuted, kFontUICompact);
  counters_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_RIGHT);
  view_->AddChildView(counters_);
}

void StatusView::SetStats(const mercury::adblock::Stats& stats) {
  const std::string text = "TRACKERS:" + std::to_string(stats.trackers) +
                           "  ADS:" + std::to_string(stats.ads) + "  HIST:ON";
  counters_->SetText(text);
  counters_->SetAccessibleName(text);
  StyleButton(counters_, kTextMuted, kFontUICompact);
}

}  // namespace ui
}  // namespace mercury
