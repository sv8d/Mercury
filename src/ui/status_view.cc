// MERCURY — Status bar: brand, counters, history controls.
#include "src/ui/status_view.h"

#include "include/views/cef_box_layout.h"
#include "src/history/history_service.h"
#include "src/tabs/tab_manager.h"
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

  brand_ = MakeButton("MERCURY // READY", 0, nullptr, "MERCURY status");
  StyleButton(brand_, kPhosphorMuted, kFontUICompact);
  brand_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  view_->AddChildView(brand_);
  layout->SetFlexForView(brand_, 1);

  auto separator = [this]() {
    CefRefPtr<CefLabelButton> bar = MakeButton("|", 12, nullptr, "");
    StyleButton(bar, kTextMuted, kFontUICompact);
    view_->AddChildView(bar);
  };
  separator();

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

  separator();

  counters_ = MakeButton("TRACKERS:0  ADS:0", 0, nullptr,
                         "Browser counters");
  StyleButton(counters_, kTextMuted, kFontUICompact);
  counters_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_RIGHT);
  view_->AddChildView(counters_);

  performance_ = MakeButton("[TABS:0/0]", 90, nullptr, "Live tab count");
  StyleButton(performance_, kTextMuted, kFontUICompact);
  view_->AddChildView(performance_);

  RefreshHistory();
  RefreshPerformance();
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

void StatusView::RefreshPerformance() {
  if (!performance_) {
    return;
  }
  TabManager& manager = TabManager::Instance();

  // Brand doubles as the load-state readout for the active tab.
  TabManager::Tab* active = manager.Find(manager.active_id());
  if (brand_) {
    const bool loading = active && active->loading;
    brand_->SetText(loading ? "MERCURY // LOADING" : "MERCURY // READY");
    StyleButton(brand_, loading ? kAmber : kPhosphorMuted, kFontUICompact);
    brand_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  }
  const int total = static_cast<int>(manager.tabs().size());
  const int suspended = manager.suspended_count();
  const std::string text = "[TABS:" + std::to_string(total - suspended) + "/" +
                           std::to_string(total) + "]";
  performance_->SetText(text);
  performance_->SetAccessibleName(text + " live tabs");
  StyleButton(performance_, suspended > 0 ? kAmber : kTextMuted,
              kFontUICompact);
}

}  // namespace ui
}  // namespace mercury
