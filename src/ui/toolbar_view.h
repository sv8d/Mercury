// MERCURY — Address/navigation toolbar: flexible address field with Enter
// submit, navigation cluster, security/privacy indicators, and wired
// Bookmarks / Downloads / Menu buttons (dispatched to the chrome overlay).
#ifndef MERCURY_UI_TOOLBAR_VIEW_H_
#define MERCURY_UI_TOOLBAR_VIEW_H_

#include <functional>

#include "include/cef_base.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_textfield.h"
#include "include/views/cef_textfield_delegate.h"
#include "src/adblock/adblock_service.h"
#include "src/tabs/tab_manager.h"

namespace mercury {
namespace ui {

class ToolbarView {
 public:
  using CommandCallback = std::function<void(TabManager::UiCommand)>;

  ToolbarView();

  CefRefPtr<CefPanel> view() const { return view_; }

  void SetCommandCallback(CommandCallback callback) {
    command_callback_ = std::move(callback);
  }

  // Synchronizes the address field and indicators with the active tab.
  // Does not overwrite text the user is currently editing.
  void Sync();

  // Moves keyboard focus to the address field with its text selected.
  void FocusAddress();

  // Updates the blocked-request counter indicator.
  void SetStats(const mercury::adblock::Stats& stats);

  // Reflects the number of in-progress downloads on the [DL] button.
  void SetDownloadsActive(int active_count);

 private:
  void SubmitAddress();
  void NotifyCommand(TabManager::UiCommand command);

  CefRefPtr<CefPanel> view_;
  CefRefPtr<CefTextfield> address_;
  CefRefPtr<CefTextfieldDelegate> address_delegate_;
  CefRefPtr<CefLabelButton> secure_;
  CefRefPtr<CefLabelButton> ads_;
  CefRefPtr<CefLabelButton> downloads_;
  CommandCallback command_callback_;
  int downloads_active_ = 0;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_TOOLBAR_VIEW_H_
