// MERCURY — Per-tab browser callbacks (Milestone 4).
#ifndef MERCURY_CLIENT_H_
#define MERCURY_CLIENT_H_

#include <list>
#include <string>

#include "include/cef_client.h"

class MercuryClient : public CefClient,
                      public CefDisplayHandler,
                      public CefLifeSpanHandler {
 public:
  explicit MercuryClient(int tab_id);
  ~MercuryClient() override;

  int tab_id() const { return tab_id_; }
  CefRefPtr<CefBrowser> browser() const { return browser_; }

  // CefClient:
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }

  // CefDisplayHandler:
  void OnTitleChange(CefRefPtr<CefBrowser> browser,
                     const CefString& title) override;

  // CefLifeSpanHandler:
  void OnAfterCreated(CefRefPtr<CefBrowser> browser) override;
  void OnBeforeClose(CefRefPtr<CefBrowser> browser) override;
  bool DoClose(CefRefPtr<CefBrowser> browser) override;

  // Navigation commands issued by the browser chrome.
  void GoBack();
  void GoForward();
  void Reload();
  void StopLoad();
  void LoadURL(const std::string& url);

 private:
  const int tab_id_;
  CefRefPtr<CefBrowser> browser_;

  IMPLEMENT_REFCOUNTING(MercuryClient);
};

#endif  // MERCURY_CLIENT_H_
