// MERCURY — Overlay panel for the browser menu, bookmarks, downloads,
// history, and settings. One panel whose contents are rebuilt per kind;
// toggled from the toolbar buttons and keyboard shortcuts via ChromeView.
#ifndef MERCURY_UI_OVERLAY_PANEL_VIEW_H_
#define MERCURY_UI_OVERLAY_PANEL_VIEW_H_

#include <functional>
#include <string>

#include "include/cef_base.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_panel_delegate.h"

namespace mercury {
namespace ui {

class OverlayPanelView {
 public:
  enum class Kind { kNone, kMenu, kBookmarks, kDownloads, kHistory, kSettings };

  OverlayPanelView();

  CefRefPtr<CefPanel> view() const { return view_; }
  bool IsOpen() const { return open_; }
  Kind kind() const { return kind_; }

  void Show(Kind kind);
  void Toggle(Kind kind);
  void Hide();
  // Schedules a content rebuild on the UI thread (deferred so a button
  // press callback never destroys its own button mid-press).
  void RefreshIfVisible();
  // Performs the deferred rebuild; called by the posted task.
  void RebuildOnUiThread();

  // Adds the active tab as a bookmark (http/https only). Returns success.
  bool BookmarkActivePage();

 private:
  void Rebuild();
  void ScheduleRebuild();
  void BuildMenu();
  void BuildBookmarks();
  void BuildDownloads();
  void BuildHistory();
  void BuildSettings();
  void NavigateActive(const std::string& url);

  void AddActionRow(const std::string& text, std::function<void()> callback,
                    cef_color_t text_color);
  void AddStaticRow(const std::string& text, cef_color_t text_color);
  void AddToggleRow(const std::string& label, const std::string& state_text,
                    cef_color_t state_color, std::function<void()> callback);

  CefRefPtr<CefPanel> view_;
  CefRefPtr<CefPanelDelegate> height_delegate_;
  CefRefPtr<CefPanel> list_;
  CefRefPtr<CefLabelButton> title_;
  Kind kind_ = Kind::kNone;
  bool open_ = false;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_OVERLAY_PANEL_VIEW_H_
