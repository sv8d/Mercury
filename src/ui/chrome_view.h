// MERCURY — Root browser chrome composition (Milestone 3 UI).
#ifndef MERCURY_UI_CHROME_VIEW_H_
#define MERCURY_UI_CHROME_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_browser_view.h"

namespace mercury {
namespace ui {

class ChromeView {
 public:
  // Composes tab strip, toolbar, page area and status bar into one panel.
  static CefRefPtr<CefPanel> Create(CefRefPtr<CefBrowserView> browser_view);
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_CHROME_VIEW_H_
