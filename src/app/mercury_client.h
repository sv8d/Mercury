// MERCURY — Browser foundation
// Per-browser callbacks: life span and page-title display.

#ifndef MERCURY_CLIENT_H_
#define MERCURY_CLIENT_H_

#include <list>

#include "include/cef_client.h"

class MercuryClient : public CefClient,
                      public CefDisplayHandler,
                      public CefLifeSpanHandler {
 public:
  MercuryClient();
  ~MercuryClient() override;

  static MercuryClient* GetInstance();

  // CefClient:
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }

  // CefDisplayHandler:
  void OnTitleChange(CefRefPtr<CefBrowser> browser,
                     const CefString& title) override;

  // CefLifeSpanHandler:
  void OnAfterCreated(CefRefPtr<CefBrowser> browser) override;
  void OnBeforeClose(CefRefPtr<CefBrowser> browser) override;

  // Navigation commands issued by the browser chrome (Milestone 3).
  void GoBack();
  void GoForward();
  void Reload();
  void StopLoad();
  void LoadURL(const std::string& url);

 private:
  using BrowserList = std::list<CefRefPtr<CefBrowser>>;
  BrowserList browser_list_;
  bool is_closing_ = false;

  IMPLEMENT_REFCOUNTING(MercuryClient);
};

#endif  // MERCURY_CLIENT_H_
