// MERCURY — Per-tab browser callback implementation.
#include "src/app/mercury_client.h"

#include <fstream>
#include <string>
#include <vector>

#include "include/cef_app.h"
#include "include/cef_browser.h"
#include "include/cef_frame.h"
#include "include/cef_request.h"
#include "include/cef_resource_request_handler.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/adblock/adblock_service.h"
#include "src/history/history_service.h"
#include "src/tabs/tab_manager.h"

namespace {

// Network-level ad/tracker blocking: called on the CEF IO thread per request.
class MercuryResourceRequestHandler : public CefResourceRequestHandler {
 public:
  MercuryResourceRequestHandler(std::string page_url, std::string initiator)
      : page_url_(std::move(page_url)), initiator_(std::move(initiator)) {}

  ReturnValue OnBeforeResourceLoad(CefRefPtr<CefBrowser> /*browser*/,
                                   CefRefPtr<CefFrame> /*frame*/,
                                   CefRefPtr<CefRequest> request,
                                   CefRefPtr<CefCallback> /*callback*/)
      override {
    const std::string url = request->GetURL().ToString();
    const auto decision = mercury::adblock::AdBlockService::Instance()
                              .ShouldBlock(url, initiator_, page_url_);
    return decision.blocked ? RV_CANCEL : RV_CONTINUE;
  }

 private:
  const std::string page_url_;
  const std::string initiator_;

  IMPLEMENT_REFCOUNTING(MercuryResourceRequestHandler);
};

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

CefRefPtr<CefResourceRequestHandler> MercuryClient::GetResourceRequestHandler(
    CefRefPtr<CefBrowser> browser,
    CefRefPtr<CefFrame> /*frame*/,
    CefRefPtr<CefRequest> /*request*/,
    bool /*is_navigation*/,
    bool /*is_download*/,
    const CefString& request_initiator,
    bool& /*disable_default_handling*/) {
  std::string page_url;
  if (browser && browser->GetMainFrame()) {
    page_url = browser->GetMainFrame()->GetURL().ToString();
  }
  return new MercuryResourceRequestHandler(page_url,
                                           request_initiator.ToString());
}

void MercuryClient::OnLoadEnd(CefRefPtr<CefBrowser> /*browser*/,
                              CefRefPtr<CefFrame> frame,
                              int /*http_status_code*/) {
  CEF_REQUIRE_UI_THREAD();
  if (!frame || !frame->IsMain()) {
    return;
  }

  // Record this navigation subject to history rules and pause state.
  std::string title;
  TabManager::Tab* tab = TabManager::Instance().Find(tab_id_);
  if (tab) {
    title = tab->title;
  }
  mercury::history::HistoryService::Instance().RecordNavigation(
      frame->GetURL().ToString(), title);

  const std::vector<std::string> selectors =
      mercury::adblock::AdBlockService::Instance().CosmeticSelectors(
          frame->GetURL().ToString());
  if (selectors.empty()) {
    return;
  }

  std::string css;
  for (const std::string& selector : selectors) {
    css += selector + "{display:none!important}";
  }
  // Escape single quotes minimally; selectors come from user filter lists.
  std::string escaped;
  for (char c : css) {
    if (c == '\'') {
      escaped += "\\'";
    } else {
      escaped += c;
    }
  }
  const std::string script =
      "(function(){var s=document.createElement('style');s.textContent='" +
      escaped + "';document.head.appendChild(s);})();";
  frame->ExecuteJavaScript(script, frame->GetURL(), 0);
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
