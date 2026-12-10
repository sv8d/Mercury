// MERCURY — Dynamic tab strip with persistent groups (Milestone 4 UI).
#ifndef MERCURY_UI_TAB_STRIP_VIEW_H_
#define MERCURY_UI_TAB_STRIP_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_panel.h"

namespace mercury {
namespace ui {

class TabStripView {
 public:
  TabStripView();

  CefRefPtr<CefPanel> view() const { return view_; }

  // Rebuilds tab/group controls from TabManager state.
  void Rebuild();

 private:
  CefRefPtr<CefPanel> view_;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_TAB_STRIP_VIEW_H_
