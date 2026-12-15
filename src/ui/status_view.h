// MERCURY — Bottom status line with live blocking and history indicators.
#ifndef MERCURY_UI_STATUS_VIEW_H_
#define MERCURY_UI_STATUS_VIEW_H_

#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "src/adblock/adblock_service.h"

namespace mercury {
namespace ui {

class StatusView {
 public:
  StatusView();

  CefRefPtr<CefPanel> view() const { return view_; }
  void SetStats(const mercury::adblock::Stats& stats);
  void RefreshHistory();
  void RefreshPerformance();

 private:
  CefRefPtr<CefPanel> view_;
  CefRefPtr<CefLabelButton> brand_;
  CefRefPtr<CefLabelButton> counters_;
  CefRefPtr<CefLabelButton> history_;
  CefRefPtr<CefLabelButton> history_temp_;
  CefRefPtr<CefLabelButton> performance_;
};

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_STATUS_VIEW_H_
