// MERCURY — Root chrome: modular composition of all browser UI rows.
#include "src/ui/chrome_view.h"

#include "include/views/cef_fill_layout.h"
#include "include/views/cef_box_layout.h"
#include "src/tabs/tab_manager.h"
#include "src/history/history_service.h"
#include "src/ui/status_view.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

namespace {

CefRefPtr<CefPanel> MakeDivider() {
  CefRefPtr<CefPanel> divider =
      CefPanel::CreatePanel(new ChromeHeightDelegate(kBorderPx));
  divider->SetBackgroundColor(kBorder);
  return divider;
}

}  // namespace

ChromeView::ChromeView() {
  root_ = CefPanel::CreatePanel(nullptr);
  root_->SetBackgroundColor(kBackground);

  CefBoxLayoutSettings settings;
  settings.horizontal = false;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  CefRefPtr<CefBoxLayout> layout = root_->SetToBoxLayout(settings);

  root_->AddChildView(tab_strip_.view());
  root_->AddChildView(MakeDivider());
  root_->AddChildView(toolbar_.view());
  root_->AddChildView(MakeDivider());

  page_panel_ = CefPanel::CreatePanel(nullptr);
  page_panel_->SetToFillLayout();
  root_->AddChildView(page_panel_);
  layout->SetFlexForView(page_panel_, 1);

  root_->AddChildView(MakeDivider());
  root_->AddChildView(status_.view());

  TabManager::Instance().SetOnChanged([this]() { Refresh(); });
  attached_to_manager_ = true;

  mercury::adblock::AdBlockService::Instance().SetOnStatsChanged(
      [this](const mercury::adblock::Stats& stats) {
        toolbar_.SetStats(stats);
        status_.SetStats(stats);
      });
  attached_to_adblock_ = true;

  mercury::history::HistoryService::Instance().SetOnChanged([this]() {
    status_.RefreshHistory();
  });
  attached_to_history_ = true;
  Refresh();
}

ChromeView::~ChromeView() {
  if (attached_to_manager_) {
    TabManager::Instance().SetOnChanged(nullptr);
  }
  if (attached_to_adblock_) {
    mercury::adblock::AdBlockService::Instance().SetOnStatsChanged(nullptr);
  }
  if (attached_to_history_) {
    mercury::history::HistoryService::Instance().SetOnChanged(nullptr);
  }
}

void ChromeView::Refresh() {
  if (!root_ || !page_panel_) {
    return;
  }
  tab_strip_.Rebuild();
  toolbar_.Sync();

  // Attach browser views to the page panel when needed, then show the active.
  for (TabManager::Tab& tab : TabManager::Instance().tabs()) {
    if (!tab.view) {
      continue;
    }
    bool attached = false;
    for (size_t i = 0; i < page_panel_->GetChildViewCount(); ++i) {
      if (page_panel_->GetChildViewAt(static_cast<int>(i)).get() ==
          tab.view.get()) {
        attached = true;
        break;
      }
    }
    if (!attached) {
      page_panel_->AddChildView(tab.view);
    }
    tab.view->SetVisible(tab.id == TabManager::Instance().active_id());
  }
}

}  // namespace ui
}  // namespace mercury
