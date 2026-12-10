// MERCURY — Per-tab browser callbacks.
// Ad/tracker blocking, HTTPS-first, cookie restriction, permissions, history.
#ifndef MERCURY_CLIENT_H_
#define MERCURY_CLIENT_H_

#include <map>
#include <set>
#include <string>

#include "include/cef_client.h"
#include "include/cef_load_handler.h"
#include "include/cef_permission_handler.h"
#include "include/cef_request_handler.h"

class MercuryClient : public CefClient,
                      public CefDisplayHandler,
                      public CefLifeSpanHandler,
                      public CefRequestHandler,
                      public CefLoadHandler,
                      public CefPermissionHandler {
 public:
  explicit MercuryClient(int tab_id);
  ~MercuryClient() override;

  int tab_id() const { return tab_id_; }
  CefRefPtr<CefBrowser> browser() const { return browser_; }

  // CefClient:
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }
  CefRefPtr<CefRequestHandler> GetRequestHandler() override { return this; }
  CefRefPtr<CefLoadHandler> GetLoadHandler() override { return this; }
  CefRefPtr<CefPermissionHandler> GetPermissionHandler() override {
    return this;
  }

  // CefDisplayHandler:
  void OnTitleChange(CefRefPtr<CefBrowser> browser,
                     const CefString& title) override;

  // CefLifeSpanHandler:
  void OnAfterCreated(CefRefPtr<CefBrowser> browser) override;
  void OnBeforeClose(CefRefPtr<CefBrowser> browser) override;
  bool DoClose(CefRefPtr<CefBrowser> browser) override;

  // CefRequestHandler:
  bool OnBeforeBrowse(CefRefPtr<CefBrowser> browser,
                      CefRefPtr<CefFrame> frame,
                      CefRefPtr<CefRequest> request,
                      bool user_gesture,
                      bool is_redirect) override;
  CefRefPtr<CefResourceRequestHandler> GetResourceRequestHandler(
      CefRefPtr<CefBrowser> browser,
      CefRefPtr<CefFrame> frame,
      CefRefPtr<CefRequest> request,
      bool is_navigation,
      bool is_download,
      const CefString& request_initiator,
      bool& disable_default_handling) override;

  // CefLoadHandler:
  void OnLoadEnd(CefRefPtr<CefBrowser> browser,
                 CefRefPtr<CefFrame> frame,
                 int http_status_code) override;
  void OnLoadError(CefRefPtr<CefBrowser> browser,
                   CefRefPtr<CefFrame> frame,
                   ErrorCode error_code,
                   const CefString& error_text,
                   const CefString& failed_url) override;

  // CefPermissionHandler:
  bool OnRequestMediaAccessPermission(
      CefRefPtr<CefBrowser> browser,
      CefRefPtr<CefFrame> frame,
      const CefString& requesting_origin,
      uint32_t requested_permissions,
      CefRefPtr<CefMediaAccessCallback> callback) override;
  bool OnShowPermissionPrompt(
      CefRefPtr<CefBrowser> browser,
      uint64_t prompt_id,
      const CefString& requesting_origin,
      uint32_t requested_permissions,
      CefRefPtr<CefPermissionPromptCallback> callback) override;

  // Navigation commands issued by the browser chrome.
  void GoBack();
  void GoForward();
  void Reload();
  void StopLoad();
  void LoadURL(const std::string& url);

 private:
  const int tab_id_;
  CefRefPtr<CefBrowser> browser_;
  // https URL -> original http URL, for one-shot HTTPS-first fallback.
  std::map<std::string, std::string> https_fallback_;
  // URLs retried over plain http after a failed https upgrade.
  std::set<std::string> allow_plain_http_;

  IMPLEMENT_REFCOUNTING(MercuryClient);
};

#endif  // MERCURY_CLIENT_H_
