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
#include "src/privacy/privacy_engine.h"
#include "src/tabs/tab_manager.h"

namespace {

// Blocks cookies for cross-site sub-resource requests.
class ThirdPartyCookieFilter : public CefCookieAccessFilter {
 public:
  bool CanSendCookie(CefRefPtr<CefBrowser> /*browser*/,
                     CefRefPtr<CefFrame> /*frame*/,
                     CefRefPtr<CefRequest> /*request*/,
                     const CefCookie& /*cookie*/) override {
    return false;
  }

  bool CanSaveCookie(CefRefPtr<CefBrowser> /*browser*/,
                     CefRefPtr<CefFrame> /*frame*/,
                     CefRefPtr<CefRequest> /*request*/,
                     CefRefPtr<CefResponse> /*response*/,
                     const CefCookie& /*cookie*/) override {
    return false;
  }

 private:
  IMPLEMENT_REFCOUNTING(ThirdPartyCookieFilter);
};

// Network-level ad/tracker blocking and cookie policy: called on the CEF IO
// thread per request.
class MercuryResourceRequestHandler : public CefResourceRequestHandler {
 public:
  MercuryResourceRequestHandler(std::string page_url, std::string initiator,
                                bool main_frame_navigation)
      : page_url_(std::move(page_url)),
        initiator_(std::move(initiator)),
        main_frame_navigation_(main_frame_navigation) {}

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

  CefRefPtr<CefCookieAccessFilter> GetCookieAccessFilter(
      CefRefPtr<CefBrowser> /*browser*/,
      CefRefPtr<CefFrame> /*frame*/,
      CefRefPtr<CefRequest> request) override {
    using mercury::privacy::PrivacyEngine;
    if (!PrivacyEngine::Instance().block_third_party_cookies() ||
        main_frame_navigation_) {
      // Top-level navigations are first-party for their destination.
      return nullptr;
    }
    const std::string request_host =
        PrivacyEngine::HostOf(request->GetURL().ToString());
    const std::string page_host = PrivacyEngine::HostOf(page_url_);
    if (request_host.empty() || page_host.empty() ||
        PrivacyEngine::IsSameSite(request_host, page_host)) {
      return nullptr;
    }
    return new ThirdPartyCookieFilter();
  }

 private:
  const std::string page_url_;
  const std::string initiator_;
  const bool main_frame_navigation_;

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
    CefRefPtr<CefFrame> frame,
    CefRefPtr<CefRequest> /*request*/,
    bool is_navigation,
    bool /*is_download*/,
    const CefString& request_initiator,
    bool& /*disable_default_handling*/) {
  std::string page_url;
  if (browser && browser->GetMainFrame()) {
    page_url = browser->GetMainFrame()->GetURL().ToString();
  }
  const bool main_frame_navigation =
      is_navigation && frame && frame->IsMain();
  return new MercuryResourceRequestHandler(
      page_url, request_initiator.ToString(), main_frame_navigation);
}

void MercuryClient::OnLoadEnd(CefRefPtr<CefBrowser> /*browser*/,
                              CefRefPtr<CefFrame> frame,
                              int /*http_status_code*/) {
  CEF_REQUIRE_UI_THREAD();
  if (!frame || !frame->IsMain()) {
    return;
  }

  // HTTPS-first succeeded: no fallback needed for this URL.
  https_fallback_.erase(frame->GetURL().ToString());

  // Keep the address bar and session in sync with the actual page URL
  // (after upgrades and redirects).
  TabManager::Instance().SetURL(tab_id_, frame->GetURL().ToString());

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

bool MercuryClient::OnBeforeBrowse(CefRefPtr<CefBrowser> /*browser*/,
                                   CefRefPtr<CefFrame> frame,
                                   CefRefPtr<CefRequest> request,
                                   bool /*user_gesture*/,
                                   bool is_redirect) {
  CEF_REQUIRE_UI_THREAD();
  using mercury::privacy::PrivacyEngine;
  if (!PrivacyEngine::Instance().https_first() || is_redirect || !frame ||
      !frame->IsMain()) {
    return false;
  }
  const std::string url = request->GetURL().ToString();
  if (allow_plain_http_.erase(url) > 0) {
    return false;  // One-shot retry over http after a failed upgrade.
  }
  if (url.rfind("http://", 0) != 0) {
    return false;
  }
  const std::string https_url = "https://" + url.substr(7);
  https_fallback_[https_url] = url;
  frame->LoadURL(https_url);
  return true;  // Cancel the original http navigation.
}

void MercuryClient::OnLoadError(CefRefPtr<CefBrowser> /*browser*/,
                                CefRefPtr<CefFrame> frame,
                                ErrorCode /*error_code*/,
                                const CefString& /*error_text*/,
                                const CefString& failed_url) {
  CEF_REQUIRE_UI_THREAD();
  if (!frame || !frame->IsMain()) {
    return;
  }
  auto it = https_fallback_.find(failed_url.ToString());
  if (it != https_fallback_.end()) {
    const std::string fallback = it->second;
    https_fallback_.erase(it);
    allow_plain_http_.insert(fallback);  // Do not upgrade this retry.
    frame->LoadURL(fallback);  // HTTPS-first failed: retry plain http once.
  }
}

bool MercuryClient::OnRequestMediaAccessPermission(
    CefRefPtr<CefBrowser> /*browser*/,
    CefRefPtr<CefFrame> /*frame*/,
    const CefString& requesting_origin,
    uint32_t requested_permissions,
    CefRefPtr<CefMediaAccessCallback> callback) {
  using mercury::privacy::PrivacyEngine;
  const std::string origin = requesting_origin.ToString();
  const PrivacyEngine& privacy = PrivacyEngine::Instance();

  bool allowed = requested_permissions != CEF_MEDIA_PERMISSION_NONE;
  if (requested_permissions & CEF_MEDIA_PERMISSION_DEVICE_AUDIO_CAPTURE) {
    allowed = allowed && privacy.OriginAllowed(origin, "microphone");
  }
  if (requested_permissions & CEF_MEDIA_PERMISSION_DEVICE_VIDEO_CAPTURE) {
    allowed = allowed && privacy.OriginAllowed(origin, "camera");
  }
  if (requested_permissions &
      (CEF_MEDIA_PERMISSION_DESKTOP_AUDIO_CAPTURE |
       CEF_MEDIA_PERMISSION_DESKTOP_VIDEO_CAPTURE)) {
    allowed = allowed && privacy.OriginAllowed(origin, "screen");
  }

  if (allowed) {
    callback->Continue(requested_permissions);
  } else {
    callback->Cancel();
  }
  return true;
}

bool MercuryClient::OnShowPermissionPrompt(
    CefRefPtr<CefBrowser> /*browser*/,
    uint64_t /*prompt_id*/,
    const CefString& requesting_origin,
    uint32_t requested_permissions,
    CefRefPtr<CefPermissionPromptCallback> callback) {
  using mercury::privacy::PrivacyEngine;
  const std::string origin = requesting_origin.ToString();
  const PrivacyEngine& privacy = PrivacyEngine::Instance();

  // Deny by default: every requested permission must be allowed in policy.
  bool allowed = requested_permissions != CEF_PERMISSION_TYPE_NONE;
  uint32_t bit = 1;
  while (bit != 0 && allowed) {
    if (requested_permissions & bit) {
      allowed = privacy.OriginAllowed(origin,
                                      PrivacyEngine::PermissionName(bit));
    }
    bit <<= 1;
  }

  callback->Continue(allowed ? CEF_PERMISSION_RESULT_ACCEPT
                             : CEF_PERMISSION_RESULT_DENY);
  return true;
}
