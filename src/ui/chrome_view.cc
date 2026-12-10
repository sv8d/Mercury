// MERCURY — Root browser chrome composition (Milestone 3 UI).
#include "src/ui/chrome_view.h"

#include "include/views/cef_box_layout.h"
#include "src/ui/status_view.h"
#include "src/ui/tab_strip_view.h"
#include "src/ui/theme.h"
#include "src/ui/toolbar_view.h"

namespace mercury {
namespace ui {

namespace {

CefRefPtr<CefPanel> MakeDivider() {
  CefRefPtr<CefPanel> divider =
      CefPanel::CreatePanel(new ChromeHeightDelegate(kBorderPx));
  divider->SetBackgroundColor(kBorder);
  return divider;
}

}  // namespace

CefRefPtr<CefPanel> ChromeView::Create(
    CefRefPtr<CefBrowserView> browser_view) {
  CefRefPtr<CefPanel> root = CefPanel::CreatePanel(nullptr);
  root->SetBackgroundColor(kBackground);

  CefBoxLayoutSettings settings;
  settings.horizontal = false;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  CefRefPtr<CefBoxLayout> layout = root->SetToBoxLayout(settings);

  root->AddChildView(TabStripView::Create());
  root->AddChildView(MakeDivider());
  root->AddChildView(ToolbarView::Create());
  root->AddChildView(MakeDivider());

  if (browser_view) {
    root->AddChildView(browser_view);
    layout->SetFlexForView(browser_view, 1);
  }

  root->AddChildView(MakeDivider());
  root->AddChildView(StatusView::Create());
  return root;
}

}  // namespace ui
}  // namespace mercury
