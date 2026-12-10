// MERCURY — Address/navigation toolbar (Milestone 4 UI).
#ifndef MERCURY_UI_TOOLBAR_VIEW_H_
#define MERCURY_UI_TOOLBAR_VIEW_H_

#include "include/cef_base.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_textfield.h"

namespace mercury {
namespace ui {

class ToolbarView {
 public:
  ToolbarView();

  CefRefPtr<CefPanel> view() const { return view_; }

  // Synchronizes the address field and indicators with the active tab.
  void Sync();

 private:
  CefRefPtr<CefPanel> view_;
  CefRefPtr<CefTextfield> address_;
  CefRefPtr<CefLabelButton> secure_;
  CefRefPtr<CefLabelButton> ads_;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_TOOLBAR_VIEW_H_
