// MERCURY — Address/navigation toolbar (Milestone 3 UI).
#ifndef MERCURY_UI_TOOLBAR_VIEW_H_
#define MERCURY_UI_TOOLBAR_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_panel.h"

namespace mercury {
namespace ui {

class ToolbarView {
 public:
  // Creates the toolbar row. Navigation commands are routed through
  // MercuryClient (browser subsystem); this class never touches the network.
  static CefRefPtr<CefPanel> Create();
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_TOOLBAR_VIEW_H_
