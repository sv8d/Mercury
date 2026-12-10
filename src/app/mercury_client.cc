// MERCURY — Per-tab browser callback implementation.
#include "src/app/mercury_client.h"

#include "include/cef_app.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/tabs/tab_manager.h"

namespace {

void SetWindowTitle(CefRefPtr<CefBrowser> browser, const std::string& title) {
  CefRefPtr<CefBrowserView> view = CefBrowserView::GetForBrowser(browser);
  if (!view) {
    return;
  }
  CefRefPtr<CefWindow> window = view->GetWindow();
  if (window) {
    window->SetTitle("MERCURY - " + title);
  }
}

}  // namespace

MercuryClient::MercuryClient(int tab_id) : tab_id_(tab_id) {}

MercuryClient::~MercuryClient() = default;

void MercuryClient::OnTitleChange(CefRefPtr<CefBrowser> browser,
                                  const CefString& title) {
  CEF_REQUIRE_UI_THREAD();
  const std::string text = title.ToString();
  TabManager::Instance().SetTitle(tab_id_, text);
  SetWindowTitle(browser, text);
}

void MercuryClient::OnAfterCreated(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  browser_ = browser;
  TabManager::Instance().BindBrowser(tab_id_);
}

void MercuryClient::OnBeforeClose(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  TabManager::Instance().OnBrowserClosing(tab_id_);
  browser_ = nullptr;
  if (TabManager::Instance().tabs().empty()) {
    CefQuitMessageLoop();
  }
}

bool MercuryClient::DoClose(CefRefPtr<CefBrowser> /*browser*/) {
  CEF_REQUIRE_UI_THREAD();
  return false;  // Closing is initiated by TabManager, not by the renderer.
}

void MercuryClient::LoadURL(const std::string& url) {
  CEF_REQUIRE_UI_THREAD();
  TabManager::Instance().SetURL(tab_id_, url);
  if (browser_) {
    CefRefPtr<CefFrame> frame = browser_->GetMainFrame();
    if (frame) {
      frame->LoadURL(url);
    }
  }
}

void MercuryClient::GoBack() {
  CEF_REQUIRE_UI_THREAD();
  if (browser_ && browser_->CanGoBack()) {
    browser_->GoBack();
  }
}

void MercuryClient::GoForward() {
  CEF_REQUIRE_UI_THREAD();
  if (browser_ && browser_->CanGoForward()) {
    browser_->GoForward();
  }
}

void MercuryClient::Reload() {
  CEF_REQUIRE_UI_THREAD();
  if (browser_) {
    browser_->Reload();
  }
}

void MercuryClient::StopLoad() {
  CEF_REQUIRE_UI_THREAD();
  if (browser_) {
    browser_->StopLoad();
  }
}
