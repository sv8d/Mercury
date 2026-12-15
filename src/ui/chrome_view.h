// MERCURY — Root browser chrome composition (Milestone 4 UI).
#ifndef MERCURY_UI_CHROME_VIEW_H_
#define MERCURY_UI_CHROME_VIEW_H_

#include <map>
#include <memory>

#include "include/cef_base.h"
#include "include/views/cef_panel.h"
#include "src/ui/overlay_panel_view.h"
#include "src/ui/status_view.h"
#include "src/ui/tab_strip_view.h"
#include "src/ui/toolbar_view.h"

namespace mercury {
namespace ui {

class ChromeView {
 public:
  ChromeView();
  ~ChromeView();

  CefRefPtr<CefPanel> root() const { return root_; }

  // Rebuilds tab strip / toolbar and attaches the active browser view.
  // Deferred to a posted UI task: Refresh is reached from button-press
  // callbacks and synchronous CEF load callbacks, and rebuilding there
  // would destroy the button currently being pressed.
  void Refresh();
  // Runs the deferred refresh (called by the posted task).
  void RefreshNow();

 private:
  void HandleUiCommand(TabManager::UiCommand command);

  CefRefPtr<CefPanel> root_;
  CefRefPtr<CefPanel> page_panel_;
  TabStripView tab_strip_;
  ToolbarView toolbar_;
  OverlayPanelView overlay_;
  StatusView status_;
  std::map<int, CefRefPtr<CefView>> attached_views_;
  bool attached_to_manager_ = false;
  bool attached_to_adblock_ = false;
  bool attached_to_history_ = false;
  bool attached_to_bookmarks_ = false;
  bool attached_to_downloads_ = false;
  bool refresh_scheduled_ = false;
  std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_CHROME_VIEW_H_
