// MERCURY — Tab strip with persistent group indicators (Milestone 3 UI).
#ifndef MERCURY_UI_TAB_STRIP_VIEW_H_
#define MERCURY_UI_TAB_STRIP_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_panel.h"

namespace mercury {
namespace ui {

class TabStripView {
 public:
  // Creates the compact tab strip panel. Tab/group logic arrives in Milestone 4.
  static CefRefPtr<CefPanel> Create();
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_TAB_STRIP_VIEW_H_
