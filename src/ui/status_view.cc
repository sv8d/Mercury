// MERCURY — Status bar: brand, counters, history controls.
#include "src/ui/status_view.h"

#include "include/views/cef_box_layout.h"
#include "src/history/history_service.h"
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
  settings.between_child_spacing = kSpaceS;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = view_->SetToBoxLayout(settings);

  CefRefPtr<CefLabelButton> brand = MakeButton("MERCURY // READY", 0, nullptr,
                                               "MERCURY status");
  StyleButton(brand, kPhosphorMuted, kFontUICompact);
  brand->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  view_->AddChildView(brand);
  layout->SetFlexForView(brand, 1);

  history_ = MakeButton("[HIST:ON]", 96, []() {
    auto& service = mercury::history::HistoryService::Instance();
    if (service.IsRecording()) {
      service.Pause();
    } else {
      service.Resume();
    }
  }, "Toggle history recording");
  StyleButton(history_, kPhosphor, kFontUICompact);
  view_->AddChildView(history_);

  history_temp_ = MakeButton("[HIST:15m]", 86, []() {
    mercury::history::HistoryService::Instance().ToggleTemporaryPause(15);
  }, "Temporary history pause (15 minutes)");
  StyleButton(history_temp_, kAmber, kFontUICompact);
  view_->AddChildView(history_temp_);

  counters_ = MakeButton("TRACKERS:0  ADS:0", 0, nullptr,
                         "Browser counters");
  StyleButton(counters_, kTextMuted, kFontUICompact);
  counters_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_RIGHT);
  view_->AddChildView(counters_);

  RefreshHistory();
}

void StatusView::SetStats(const mercury::adblock::Stats& stats) {
  const std::string text = "TRACKERS:" + std::to_string(stats.trackers) +
                           "  ADS:" + std::to_string(stats.ads);
  counters_->SetText(text);
  counters_->SetAccessibleName(text);
  StyleButton(counters_, kTextMuted, kFontUICompact);
}

void StatusView::RefreshHistory() {
  auto& service = mercury::history::HistoryService::Instance();
  std::string text;
  cef_color_t color = kPhosphor;
  if (!service.IsRecording()) {
    text = "[HIST:PAUSED";
    if (service.IsTemporarilyPaused()) {
      text += " " + std::to_string(service.TemporaryRemainingMinutes()) + "m";
    }
    text += "]";
    color = kAmber;
  } else {
    text = "[HIST:ON]";
  }
  history_->SetText(text);
  history_->SetAccessibleName(text);
  StyleButton(history_, color, kFontUICompact);

  history_temp_->SetText(service.IsTemporarilyPaused() ? "[HIST:RESUME]"
                                                       : "[HIST:15m]");
  StyleButton(history_temp_, kAmber, kFontUICompact);
}

}  // namespace ui
}  // namespace mercury
