// MERCURY — Browser foundation + tab management integration.
#include "src/app/mercury_app.h"

#include <memory>
#include <string>

#include "include/cef_browser.h"
#include "include/cef_command_line.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/adblock/adblock_service.h"
#include "src/app/home_page.h"
#include "src/bookmarks/bookmarks_service.h"
#include "src/history/history_service.h"
#include "src/performance/performance_manager.h"
#include "src/privacy/privacy_engine.h"
#include "src/tabs/tab_manager.h"
#include "src/ui/chrome_view.h"

namespace {

class MercuryWindowDelegate : public CefWindowDelegate {
 public:
  MercuryWindowDelegate() = default;

  MercuryWindowDelegate(const MercuryWindowDelegate&) = delete;
  MercuryWindowDelegate& operator=(const MercuryWindowDelegate&) = delete;

  void OnWindowCreated(CefRefPtr<CefWindow> window) override {
    chrome_ = std::make_unique<mercury::ui::ChromeView>();
    window->AddChildView(chrome_->root());
    window->SetTitle(L"MERCURY");
    window->Show();
  }

  void OnWindowDestroyed(CefRefPtr<CefWindow> /*window*/) override {
    chrome_.reset();
    // End the message loop once the window (and every browser in it) is
    // gone. When browsers are still tearing down, the last OnBeforeClose
    // quits instead.
    if (TabManager::Instance().AllBrowsersClosed()) {
      CefQuitMessageLoop();
    }
  }

  void OnWindowBoundsChanged(CefRefPtr<CefWindow> /*window*/,
                             const CefRect& /*new_bounds*/) override {
    // Re-run the chrome refresh so the active tab's BrowserView is
    // re-bounded to the resized page panel.
    if (chrome_) {
      chrome_->Refresh();
    }
  }

  bool CanClose(CefRefPtr<CefWindow> /*window*/) override {
    // Keep the open tabs in the persisted session across a normal window
    // close; they are restored on the next launch.
    TabManager::Instance().SetShuttingDown(true);
    return true;
  }

  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(1200, 800);
  }

  // Alloy style supports multiple child BrowserViews (one per tab) in a
  // single window. The default (Chrome) style only creates the first child
  // BrowserView; additional tab views would never get a CefBrowser.
  cef_runtime_style_t GetWindowRuntimeStyle() override {
    return CEF_RUNTIME_STYLE_ALLOY;
  }

 private:
  std::unique_ptr<mercury::ui::ChromeView> chrome_;

  IMPLEMENT_REFCOUNTING(MercuryWindowDelegate);
};

}  // namespace

MercuryApp::MercuryApp() = default;

void MercuryApp::OnContextInitialized() {
  CEF_REQUIRE_UI_THREAD();

  std::string url =
      CefCommandLine::GetGlobalCommandLine()->GetSwitchValue("url");
  if (url.empty()) {
    url = HomePageUrl();
  }

  // Built-in mercury://home new-tab page.
  RegisterHomeSchemeHandlerFactory();

  // Built-in network-level ad/tracker blocking with optional user lists.
  mercury::adblock::AdBlockService::Instance().Initialize(".");

  // MERCURY-owned history store and rules (never touches cookies).
  mercury::history::HistoryService::Instance().Initialize(".");

  // User bookmarks (SQLite "bookmarks" table).
  mercury::bookmarks::BookmarksService::Instance().Initialize(".");

  // Tab suspension / live-tab limits.
  mercury::performance::PerformanceManager::Instance().Initialize(".");

  // TabManager owns tab lifecycle, groups and session persistence
  // (SQLite database in the data directory).
  TabManager::Instance().Initialize(".", url);

  CefWindow::CreateTopLevelWindow(new MercuryWindowDelegate());
}

CefRefPtr<CefClient> MercuryApp::GetDefaultClient() {
  return TabManager::Instance().ActiveClient();
}

void MercuryApp::OnRegisterCustomSchemes(
    CefRawPtr<CefSchemeRegistrar> registrar) {
  RegisterHomeScheme(registrar);
}

void MercuryApp::OnBeforeCommandLineProcessing(
    const CefString& /*process_type*/,
    CefRefPtr<CefCommandLine> command_line) {
  mercury::privacy::PrivacyEngine::Instance().Initialize(".");
  const auto& privacy = mercury::privacy::PrivacyEngine::Instance();
  if (privacy.doh_enabled() && !privacy.doh_template().empty()) {
    // Chromium's DoH switches; ignored gracefully if unsupported.
    command_line->AppendSwitchWithValue("dns-over-https-mode", "secure");
    command_line->AppendSwitchWithValue("dns-over-https-templates",
                                        privacy.doh_template());
  }
}

void MercuryApp::OnContextCreated(CefRefPtr<CefBrowser> /*browser*/,
                                  CefRefPtr<CefFrame> frame,
                                  CefRefPtr<CefV8Context> /*context*/) {
  // Runs in the render process for every frame.
  if (!frame || !frame->IsMain()) {
    return;
  }
  mercury::privacy::PrivacyEngine::Instance().Initialize(".");
  if (!mercury::privacy::PrivacyEngine::Instance().fingerprint_mitigation()) {
    return;
  }
  frame->ExecuteJavaScript(
      mercury::privacy::PrivacyEngine::FingerprintScript(), "", 0);
}
