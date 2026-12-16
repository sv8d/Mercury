// MERCURY — Per-tab browser callback implementation.
#include "src/app/mercury_client.h"

#include <windows.h>

#include <shlobj.h>

#include <fstream>
#include <string>
#include <vector>

#include "include/cef_app.h"
#include "include/cef_browser.h"
#include "include/cef_download_item.h"
#include "include/cef_frame.h"
#include "include/cef_menu_model.h"
#include "include/cef_request.h"
#include "include/cef_resource_request_handler.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_helpers.h"
#include "src/adblock/adblock_service.h"
#include "src/app/home_page.h"
#include "src/downloads/download_service.h"
#include "src/history/history_service.h"
#include "src/privacy/privacy_engine.h"
#include "src/tabs/tab_manager.h"

namespace {

// User-defined page context-menu commands (above the default menu).
constexpr int kMenuNewTab = MENU_ID_USER_FIRST + 1;
constexpr int kMenuNewPrivateTab = MENU_ID_USER_FIRST + 2;
constexpr int kMenuOpenLinkNewTab = MENU_ID_USER_FIRST + 3;

// User's Downloads folder via the Windows known-folder API; empty on failure
// (the download callback then uses its default location).
std::string DownloadsDirectory() {
  PWSTR wide_path = nullptr;
  if (FAILED(::SHGetKnownFolderPath(FOLDERID_Downloads, 0, nullptr,
                                     &wide_path)) ||
      !wide_path) {
    return std::string();
  }
  const int needed = ::WideCharToMultiByte(CP_UTF8, 0, wide_path, -1, nullptr,
                                           0, nullptr, nullptr);
  std::string result;
  if (needed > 0) {
    std::string buffer(static_cast<size_t>(needed), '\0');
    ::WideCharToMultiByte(CP_UTF8, 0, wide_path, -1, &buffer[0], needed,
                          nullptr, nullptr);
    result = buffer.c_str();
  }
  ::CoTaskMemFree(wide_path);
  return result;
}

std::string SafeFileName(std::string name) {
  const size_t slash = name.find_last_of("/\\");
  if (slash != std::string::npos) {
    name = name.substr(slash + 1);
  }
  if (name.empty() || name == "." || name == "..") {
    return "download";
  }
  return name;
}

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
  // Only the active tab may drive the window title; background tabs (e.g. a
  // Facebook notification title) must not clobber it.
  if (tab_id_ == TabManager::Instance().active_id()) {
    SetWindowTitle(browser, text);
  }
}

void MercuryClient::OnAfterCreated(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  browser_ = browser;
  TabManager::Instance().BindBrowser(tab_id_);
  if (!pending_url_.empty()) {
    std::string url = pending_url_;
    pending_url_.clear();
    if (CefRefPtr<CefFrame> frame = browser_->GetMainFrame()) {
      frame->LoadURL(url);
    }
  }
}

void MercuryClient::OnBeforeClose(CefRefPtr<CefBrowser> browser) {
  CEF_REQUIRE_UI_THREAD();
  TabManager& tabs = TabManager::Instance();
  tabs.OnBrowserClosing(tab_id_);
  browser_ = nullptr;
  // A closed tab (even the last one) keeps the window alive; only a window
  // shutdown ends the message loop.
  if (tabs.shutting_down() && tabs.AllBrowsersClosed()) {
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

void MercuryClient::OnLoadingStateChange(CefRefPtr<CefBrowser> /*browser*/,
                                         bool is_loading,
                                         bool /*can_go_back*/,
                                         bool /*can_go_forward*/) {
  CEF_REQUIRE_UI_THREAD();
  TabManager::Instance().SetLoading(tab_id_, is_loading);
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
  // Internal pages (home, blank) are not history.
  const std::string url = frame->GetURL().ToString();
  if (url.rfind("mercury://", 0) == 0 || url == "about:blank") {
    return;
  }
  std::string title;
  TabManager::Tab* tab = TabManager::Instance().Find(tab_id_);
  if (tab) {
    title = tab->title;
  }
  // Private tabs are never recorded in history.
  if (!tab || !tab->private_mode) {
    mercury::history::HistoryService::Instance().RecordNavigation(
        frame->GetURL().ToString(), title);
  }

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
  // The browser may not exist yet for a just-created tab (its BrowserView
  // has not been laid out). Remember the request and apply it as soon as
  // OnAfterCreated fires instead of dropping it on the floor.
  pending_url_ = url;
  if (browser_) {
    CefRefPtr<CefFrame> frame = browser_->GetMainFrame();
    if (frame) {
      frame->LoadURL(url);
      pending_url_.clear();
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
                                ErrorCode error_code,
                                const CefString& error_text,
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

bool MercuryClient::OnPreKeyEvent(CefRefPtr<CefBrowser> /*browser*/,
                                  const CefKeyEvent& event,
                                  CefEventHandle /*os_event*/,
                                  bool* is_keyboard_shortcut) {
  CEF_REQUIRE_UI_THREAD();
  if (event.type == KEYEVENT_KEYUP || event.type == KEYEVENT_CHAR) {
    return false;
  }
  const bool control = (event.modifiers & EVENTFLAG_CONTROL_DOWN) != 0;
  const bool alt = (event.modifiers & EVENTFLAG_ALT_DOWN) != 0;
  const bool shift = (event.modifiers & EVENTFLAG_SHIFT_DOWN) != 0;
  const int key = event.windows_key_code;
  TabManager& tabs = TabManager::Instance();

  auto handled = [&is_keyboard_shortcut](bool value) {
    if (value && is_keyboard_shortcut) {
      *is_keyboard_shortcut = true;
    }
    return value;
  };

  if (control) {
    switch (key) {
      case 'T':
        tabs.DispatchUiCommand(TabManager::UiCommand::kNewTab);
        return handled(true);
      case 'W':
        tabs.DispatchUiCommand(TabManager::UiCommand::kCloseActiveTab);
        return handled(true);
      case 'L':
        tabs.DispatchUiCommand(TabManager::UiCommand::kFocusAddress);
        return handled(true);
      case 'H':
        tabs.DispatchUiCommand(TabManager::UiCommand::kToggleHistory);
        return handled(true);
      case 'D':
        tabs.DispatchUiCommand(TabManager::UiCommand::kBookmarkActivePage);
        return handled(true);
      case 'R':
        Reload();
        return handled(true);
      case VK_TAB:
        tabs.ActivateAdjacentTab(!shift);
        return handled(true);
      default:
        break;
    }
  }
  if (alt) {
    if (key == VK_LEFT) {
      GoBack();
      return handled(true);
    }
    if (key == VK_RIGHT) {
      GoForward();
      return handled(true);
    }
  }
  if (key == VK_F5) {
    Reload();
    return handled(true);
  }
  return false;
}

void MercuryClient::OnBeforeContextMenu(
    CefRefPtr<CefBrowser> /*browser*/,
    CefRefPtr<CefFrame> /*frame*/,
    CefRefPtr<CefContextMenuParams> params,
    CefRefPtr<CefMenuModel> model) {
  CEF_REQUIRE_UI_THREAD();
  size_t index = 0;
  if (params && !params->GetLinkUrl().ToString().empty()) {
    model->InsertItemAt(index++, kMenuOpenLinkNewTab, "Open Link in New Tab");
  }
  model->InsertItemAt(index++, kMenuNewPrivateTab, "New Private Tab");
  model->InsertItemAt(index++, kMenuNewTab, "New Tab");
  if (model->GetCount() > index) {
    model->InsertSeparatorAt(index);
  }
}

bool MercuryClient::OnContextMenuCommand(
    CefRefPtr<CefBrowser> /*browser*/,
    CefRefPtr<CefFrame> /*frame*/,
    CefRefPtr<CefContextMenuParams> params,
    int command_id,
    EventFlags /*event_flags*/) {
  CEF_REQUIRE_UI_THREAD();
  switch (command_id) {
    case kMenuNewTab:
      TabManager::Instance().CreateTab(HomePageUrl());
      return true;
    case kMenuNewPrivateTab:
      TabManager::Instance().CreateTab(HomePageUrl(), std::string(), true);
      return true;
    case kMenuOpenLinkNewTab: {
      const std::string link =
          params ? params->GetLinkUrl().ToString() : std::string();
      if (!link.empty()) {
        TabManager::Instance().CreateTab(link);
      }
      return true;
    }
    default:
      return false;
  }
}

bool MercuryClient::CanDownload(CefRefPtr<CefBrowser> /*browser*/,
                                const CefString& /*url*/,
                                const CefString& /*request_method*/) {
  return true;
}

bool MercuryClient::OnBeforeDownload(
    CefRefPtr<CefBrowser> /*browser*/,
    CefRefPtr<CefDownloadItem> download_item,
    const CefString& suggested_name,
    CefRefPtr<CefBeforeDownloadCallback> callback) {
  CEF_REQUIRE_UI_THREAD();
  const std::string filename = SafeFileName(suggested_name.ToString());
  const std::string directory = DownloadsDirectory();
  const std::string path =
      directory.empty() ? std::string() : directory + "\\" + filename;

  mercury::downloads::DownloadRecord record;
  if (download_item && download_item->IsValid()) {
    record.id = download_item->GetId();
    record.url = download_item->GetURL().ToString();
  }
  record.filename = filename;
  record.path = path;
  record.state = "downloading";
  mercury::downloads::DownloadService::Instance().Upsert(record);

  callback->Continue(path, false);
  return true;
}

void MercuryClient::OnDownloadUpdated(
    CefRefPtr<CefBrowser> /*browser*/,
    CefRefPtr<CefDownloadItem> download_item,
    CefRefPtr<CefDownloadItemCallback> /*callback*/) {
  CEF_REQUIRE_UI_THREAD();
  if (!download_item || !download_item->IsValid()) {
    return;
  }
  mercury::downloads::DownloadRecord record;
  record.id = download_item->GetId();
  record.url = download_item->GetURL().ToString();
  record.filename = download_item->GetSuggestedFileName().ToString();
  record.path = download_item->GetFullPath().ToString();
  record.percent = download_item->GetPercentComplete();
  record.received_bytes = download_item->GetReceivedBytes();
  record.total_bytes = download_item->GetTotalBytes();
  if (download_item->IsComplete()) {
    record.state = "complete";
  } else if (download_item->IsCanceled()) {
    record.state = "canceled";
  } else if (download_item->IsInterrupted()) {
    record.state = "interrupted";
  } else if (download_item->IsPaused()) {
    record.state = "paused";
  } else {
    record.state = "downloading";
  }
  mercury::downloads::DownloadService::Instance().Upsert(record);
}
