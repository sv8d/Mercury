// MERCURY — Browser foundation
// Browser-process implementation: creates the first browser window.

#include "src/app/mercury_app.h"

#include <string>

#include "include/cef_browser.h"
#include "include/cef_command_line.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/app/mercury_client.h"
#include "src/ui/chrome_view.h"

namespace {

// Window delegate for the MERCURY top-level browser window.
class MercuryWindowDelegate : public CefWindowDelegate {
 public:
  explicit MercuryWindowDelegate(CefRefPtr<CefBrowserView> browser_view)
      : browser_view_(browser_view) {}

  MercuryWindowDelegate(const MercuryWindowDelegate&) = delete;
  MercuryWindowDelegate& operator=(const MercuryWindowDelegate&) = delete;

  void OnWindowCreated(CefRefPtr<CefWindow> window) override {
    // Root chrome panel owns the tab strip, toolbar, page view and status bar.
    window->AddChildView(mercury::ui::ChromeView::Create(browser_view_));
    window->SetTitle(L"MERCURY");
    window->Show();
  }

  void OnWindowDestroyed(CefRefPtr<CefWindow> window) override {
    browser_view_ = nullptr;
  }

  bool CanClose(CefRefPtr<CefWindow> window) override {
    CefRefPtr<CefBrowser> browser = browser_view_->GetBrowser();
    if (browser) {
      return browser->GetHost()->TryCloseBrowser();
    }
    return true;
  }

  CefSize GetPreferredSize(CefRefPtr<CefView> view) override {
    return CefSize(1200, 800);
  }

 private:
  CefRefPtr<CefBrowserView> browser_view_;

  IMPLEMENT_REFCOUNTING(MercuryWindowDelegate);
};

// Browser view delegate: hosts popups in their own top-level windows.
class MercuryBrowserViewDelegate : public CefBrowserViewDelegate {
 public:
  MercuryBrowserViewDelegate() = default;

  MercuryBrowserViewDelegate(const MercuryBrowserViewDelegate&) = delete;
  MercuryBrowserViewDelegate& operator=(const MercuryBrowserViewDelegate&) = delete;

  bool OnPopupBrowserViewCreated(CefRefPtr<CefBrowserView> browser_view,
                                 CefRefPtr<CefBrowserView> popup_browser_view,
                                 bool is_devtools) override {
    CefWindow::CreateTopLevelWindow(
        new MercuryWindowDelegate(popup_browser_view));
    return true;
  }

 private:
  IMPLEMENT_REFCOUNTING(MercuryBrowserViewDelegate);
};

}  // namespace

MercuryApp::MercuryApp() = default;

void MercuryApp::OnContextInitialized() {
  CEF_REQUIRE_UI_THREAD();

  // Browser-level callbacks (life span, display).
  CefRefPtr<MercuryClient> client(new MercuryClient());

  CefBrowserSettings browser_settings;

  std::string url =
      CefCommandLine::GetGlobalCommandLine()->GetSwitchValue("url");
  if (url.empty()) {
    url = "https://example.com";
  }

  // Use the Views framework for a native, styled window.
  CefRefPtr<CefBrowserView> browser_view = CefBrowserView::CreateBrowserView(
      client, url, browser_settings, nullptr, nullptr,
      new MercuryBrowserViewDelegate());

  CefWindow::CreateTopLevelWindow(new MercuryWindowDelegate(browser_view));
}

CefRefPtr<CefClient> MercuryApp::GetDefaultClient() {
  return MercuryClient::GetInstance();
}
