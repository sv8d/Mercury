// MERCURY — Root browser chrome composition (Milestone 4 UI).
#ifndef MERCURY_UI_CHROME_VIEW_H_
#define MERCURY_UI_CHROME_VIEW_H_

#include <map>

#include "include/cef_base.h"
#include "include/views/cef_panel.h"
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
  void Refresh();

 private:
  CefRefPtr<CefPanel> root_;
  CefRefPtr<CefPanel> page_panel_;
  TabStripView tab_strip_;
  ToolbarView toolbar_;
  StatusView status_;
  std::map<int, CefRefPtr<CefView>> attached_views_;
  bool attached_to_manager_ = false;
  bool attached_to_adblock_ = false;
  bool attached_to_history_ = false;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_CHROME_VIEW_H_
