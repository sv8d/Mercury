// MERCURY — Bottom status line (Milestone 3 UI).
#ifndef MERCURY_UI_STATUS_VIEW_H_
#define MERCURY_UI_STATUS_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_panel.h"

namespace mercury {
namespace ui {

class StatusView {
 public:
  static CefRefPtr<CefPanel> Create();
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_STATUS_VIEW_H_
