// MERCURY — Browser foundation + tab management integration.
#include "src/app/mercury_app.h"

#include <memory>
#include <string>

#include "include/cef_browser.h"
#include "include/cef_command_line.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/adblock/adblock_service.h"
#include "src/history/history_service.h"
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
  }

  bool CanClose(CefRefPtr<CefWindow> /*window*/) override {
    return true;
  }

  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(1200, 800);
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
    url = "https://example.com";
  }

  // Built-in network-level ad/tracker blocking with optional user lists.
  mercury::adblock::AdBlockService::Instance().Initialize(".");

  // MERCURY-owned history store and rules (never touches cookies).
  mercury::history::HistoryService::Instance().Initialize(".");

  // TabManager owns tab lifecycle, groups and session persistence.
  TabManager::Instance().Initialize("session.txt", url);

  CefWindow::CreateTopLevelWindow(new MercuryWindowDelegate());
}

CefRefPtr<CefClient> MercuryApp::GetDefaultClient() {
  return TabManager::Instance().ActiveClient();
}
