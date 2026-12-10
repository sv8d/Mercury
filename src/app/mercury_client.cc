// MERCURY — Browser foundation
// Per-browser callback implementation.

#include "src/app/mercury_client.h"

#include "include/cef_app.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"

namespace {

MercuryClient* g_instance = nullptr;

}  // namespace

MercuryClient::MercuryClient() {
  g_instance = this;
}

MercuryClient::~MercuryClient() {
  g_instance = nullptr;
}

// static
MercuryClient* MercuryClient::GetInstance() {
  return g_instance;
}

void MercuryClient::OnTitleChange(CefRefPtr<CefBrowser> browser,
                                  const CefString& title) {
  CEF_REQUIRE_UI_THREAD();

  // Brand the window title with MERCURY.
  CefRefPtr<CefBrowserView> browser_view =
      CefBrowserView::GetForBrowser(browser);
  if (browser_view) {
    CefRefPtr<CefWindow> window = browser_view->GetWindow();
    if (window) {
      window->SetTitle("MERCURY — " + title.ToString());
    }
  }
}

void MercuryClient::LoadURL(const std::string& url) {
  CEF_REQUIRE_UI_THREAD();
  if (browser_list_.empty()) {
    return;
  }
  CefRefPtr<CefFrame> frame = browser_list_.front()->GetMainFrame();
  if (frame) {
    frame->LoadURL(url);
  }
}

void MercuryClient::GoBack() {
  CEF_REQUIRE_UI_THREAD();
  if (!browser_list_.empty() && browser_list_.front()->CanGoBack()) {
    browser_list_.front()->GoBack();
  }
}

void MercuryClient::GoForward() {
  CEF_REQUIRE_UI_THREAD();
  if (!browser_list_.empty() && browser_list_.front()->CanGoForward()) {
    browser_list_.front()->GoForward();
  }
}

void MercuryClient::Reload() {
  CEF_REQUIRE_UI_THREAD();
  if (!browser_list_.empty()) {
    browser_list_.front()->Reload();
  }
}

void MercuryClient::StopLoad() {
  CEF_REQUIRE_UI_THREAD();
  if (!browser_list_.empty()) {
    browser_list_.front()->StopLoad();
  }
}

void MercuryClient::OnAfterCreated(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  browser_list_.push_back(browser);
}

void MercuryClient::OnBeforeClose(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();

  for (BrowserList::iterator it = browser_list_.begin();
       it != browser_list_.end(); ++it) {
    if ((*it)->GetIdentifier() == browser->GetIdentifier()) {
      browser_list_.erase(it);
      break;
    }
  }

  if (browser_list_.empty()) {
    is_closing_ = true;
    CefQuitMessageLoop();
  }
}
