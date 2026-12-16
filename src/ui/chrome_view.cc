// MERCURY — Root chrome: modular composition of all browser UI rows.
#include "src/ui/chrome_view.h"

#include "include/cef_task.h"
#include "include/views/cef_box_layout.h"
#include "include/views/cef_fill_layout.h"
#include "include/views/cef_window.h"
#include "src/app/home_page.h"
#include "src/bookmarks/bookmarks_service.h"
#include "src/downloads/download_service.h"
#include "src/history/history_service.h"
#include "src/tabs/tab_manager.h"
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

// Runs ChromeView::RefreshNow on the UI thread, outside whatever callback
// stack requested the refresh (button press, CEF load/title callback).
class RefreshTask : public CefTask {
 public:
  RefreshTask(ChromeView* owner, std::shared_ptr<bool> alive)
      : owner_(owner), alive_(std::move(alive)) {}
  void Execute() override {
    if (alive_ && *alive_) {
      owner_->RefreshNow();
    }
  }

 private:
  ChromeView* owner_;
  std::shared_ptr<bool> alive_;
  IMPLEMENT_REFCOUNTING(RefreshTask);
};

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
  root_->AddChildView(overlay_.view());

  page_panel_ = CefPanel::CreatePanel(nullptr);
  // NOTE: do not use CefFillLayout here. FillLayout sizes only its ONE child,
  // but this panel stacks one BrowserView per tab and toggles visibility.
  // Every tab after the first stayed at 0x0 bounds, so its CefBrowser was
  // never created and address-bar searches on new tabs silently did nothing.
  // A vertical BoxLayout with stretch alignment sizes the visible (active)
  // BrowserView to the full panel; RefreshNow also bounds it explicitly.
  CefBoxLayoutSettings page_settings;
  page_settings.horizontal = false;
  page_settings.inside_border_insets = CefInsets(0, 0, 0, 0);
  page_settings.between_child_spacing = 0;
  page_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  page_settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  page_panel_->SetToBoxLayout(page_settings);
  root_->AddChildView(page_panel_);
  layout->SetFlexForView(page_panel_, 1);

  root_->AddChildView(MakeDivider());
  root_->AddChildView(status_.view());

  TabManager::Instance().SetOnChanged([this]() { Refresh(); });
  attached_to_manager_ = true;

  TabManager::Instance().SetUiCommandCallback(
      [this](TabManager::UiCommand command) { HandleUiCommand(command); });
  toolbar_.SetCommandCallback(
      [this](TabManager::UiCommand command) { HandleUiCommand(command); });

  mercury::adblock::AdBlockService::Instance().SetOnStatsChanged(
      [this](const mercury::adblock::Stats& stats) {
        toolbar_.SetStats(stats);
        status_.SetStats(stats);
      });
  attached_to_adblock_ = true;

  mercury::history::HistoryService::Instance().SetOnChanged([this]() {
    status_.RefreshHistory();
    overlay_.RefreshIfVisible();
  });
  attached_to_history_ = true;

  mercury::bookmarks::BookmarksService::Instance().Initialize(".");
  mercury::bookmarks::BookmarksService::Instance().SetOnChanged(
      [this]() { overlay_.RefreshIfVisible(); });
  attached_to_bookmarks_ = true;

  mercury::downloads::DownloadService::Instance().SetOnChanged([this]() {
    toolbar_.SetDownloadsActive(
        mercury::downloads::DownloadService::Instance().ActiveCount());
    overlay_.RefreshIfVisible();
  });
  attached_to_downloads_ = true;

  RefreshNow();
}

ChromeView::~ChromeView() {
  if (alive_) {
    *alive_ = false;
  }
  if (attached_to_manager_) {
    TabManager::Instance().SetOnChanged(nullptr);
    TabManager::Instance().SetUiCommandCallback(nullptr);
  }
  if (attached_to_adblock_) {
    mercury::adblock::AdBlockService::Instance().SetOnStatsChanged(nullptr);
  }
  if (attached_to_history_) {
    mercury::history::HistoryService::Instance().SetOnChanged(nullptr);
  }
  if (attached_to_bookmarks_) {
    mercury::bookmarks::BookmarksService::Instance().SetOnChanged(nullptr);
  }
  if (attached_to_downloads_) {
    mercury::downloads::DownloadService::Instance().SetOnChanged(nullptr);
  }
}

void ChromeView::HandleUiCommand(TabManager::UiCommand command) {
  TabManager& tabs = TabManager::Instance();
  switch (command) {
    case TabManager::UiCommand::kFocusAddress:
      toolbar_.FocusAddress();
      break;
    case TabManager::UiCommand::kNewTab:
      overlay_.Hide();
      tabs.CreateTab(HomePageUrl());
      toolbar_.FocusAddress();
      break;
    case TabManager::UiCommand::kNewPrivateTab:
      overlay_.Hide();
      tabs.CreateTab(HomePageUrl(), std::string(), true);
      toolbar_.FocusAddress();
      break;
    case TabManager::UiCommand::kCloseActiveTab:
      overlay_.Hide();
      tabs.CloseTab(tabs.active_id());
      break;
    case TabManager::UiCommand::kToggleMenu:
      overlay_.Toggle(OverlayPanelView::Kind::kMenu);
      break;
    case TabManager::UiCommand::kToggleBookmarks:
      overlay_.Toggle(OverlayPanelView::Kind::kBookmarks);
      break;
    case TabManager::UiCommand::kToggleDownloads:
      overlay_.Toggle(OverlayPanelView::Kind::kDownloads);
      break;
    case TabManager::UiCommand::kToggleHistory:
      overlay_.Toggle(OverlayPanelView::Kind::kHistory);
      break;
    case TabManager::UiCommand::kToggleSettings:
      overlay_.Toggle(OverlayPanelView::Kind::kSettings);
      break;
    case TabManager::UiCommand::kBookmarkActivePage:
      overlay_.BookmarkActivePage();
      overlay_.Show(OverlayPanelView::Kind::kBookmarks);
      break;
  }
}

void ChromeView::Refresh() {
  if (!root_ || refresh_scheduled_) {
    return;
  }
  refresh_scheduled_ = true;
  CefPostTask(TID_UI, new RefreshTask(this, alive_));
}

void ChromeView::RefreshNow() {
  refresh_scheduled_ = false;
  if (!root_ || !page_panel_) {
    return;
  }
  tab_strip_.Rebuild();
  toolbar_.Sync();
  status_.RefreshPerformance();
  overlay_.RefreshIfVisible();

  // Reconcile page views using MERCURY-owned references. CefView wrappers
  // returned by the API may not be pointer-identical to the ones we hold,
  // so attachment state is tracked here instead of introspecting the panel.
  for (auto it = attached_views_.begin(); it != attached_views_.end();) {
    TabManager::Tab* tab = TabManager::Instance().Find(it->first);
    if (!tab || !tab->view || tab->suspended ||
        tab->view.get() != it->second.get()) {
      // The wrapper view cannot be safely detached while CEF tears down the
      // browser; hide it and drop our reference instead.
      it->second->SetVisible(false);
      it = attached_views_.erase(it);
    } else {
      ++it;
    }
  }

  const int active_id = TabManager::Instance().active_id();
  for (TabManager::Tab& tab : TabManager::Instance().tabs()) {
    if (!tab.view) {
      continue;
    }
    if (attached_views_.find(tab.id) == attached_views_.end()) {
      page_panel_->AddChildView(tab.view);
      page_panel_->GetLayout()->AsBoxLayout()->SetFlexForView(tab.view, 1);
      // ShowActive() already marked this view visible while it was detached,
      // so the SetVisible(true) below would be a no-op. CEF creates the
      // underlying CefBrowser on the false->true visibility transition of an
      // attached BrowserView (tab 1 gets it from the window-show cascade),
      // so force the transition now that the view is in the hierarchy.
      tab.view->SetVisible(false);
      attached_views_[tab.id] = tab.view;
    }
    const bool active = tab.id == active_id;
    tab.view->SetVisible(active);
    if (active) {
      // Guarantee the active BrowserView has real bounds (its CefBrowser is
      // only created once the view is laid out with a non-zero size). The
      // box layout normally provides this; set it explicitly so it holds
      // regardless of how the layout treats the hidden sibling views.
      const CefRect panel_bounds = page_panel_->GetBounds();
      if (panel_bounds.width > 0 && panel_bounds.height > 0) {
        tab.view->SetBounds(
            CefRect(0, 0, panel_bounds.width, panel_bounds.height));
      }
    }
  }

  // Keep the window title in sync with the ACTIVE tab (OnTitleChange from
  // background tabs must not overwrite it).
  if (root_) {
    if (CefRefPtr<CefWindow> window = root_->GetWindow()) {
      TabManager::Tab* active_tab =
          TabManager::Instance().Find(active_id);
      if (active_tab && !active_tab->title.empty()) {
        window->SetTitle("MERCURY - " + active_tab->title);
      }
    }
  }
}

}  // namespace ui
}  // namespace mercury
