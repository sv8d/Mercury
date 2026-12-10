// MERCURY — Browser foundation
// Application-level browser-process callbacks.

#ifndef MERCURY_APP_H_
#define MERCURY_APP_H_

#include "include/cef_app.h"

class MercuryApp : public CefApp, public CefBrowserProcessHandler {
 public:
  MercuryApp();

  // CefApp:
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override {
    return this;
  }

  // CefBrowserProcessHandler:
  void OnContextInitialized() override;
  CefRefPtr<CefClient> GetDefaultClient() override;

 private:
  IMPLEMENT_REFCOUNTING(MercuryApp);
};

#endif  // MERCURY_APP_H_
