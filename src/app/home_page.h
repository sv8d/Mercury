// MERCURY -- Built-in home / new-tab page served from the mercury:// scheme.
// Keeps "new tab" useful without a network round trip or a placeholder site.
#ifndef MERCURY_APP_HOME_PAGE_H_
#define MERCURY_APP_HOME_PAGE_H_

#include "include/cef_base.h"
#include "include/cef_scheme.h"

// URL opened for new tabs and first-run tabs.
const char* HomePageUrl();

// Registers the "mercury" custom scheme. Call from
// CefApp::OnRegisterCustomSchemes in every process.
void RegisterHomeScheme(CefRawPtr<CefSchemeRegistrar> registrar);

// Registers the scheme handler factory serving the home page. Call from the
// browser process after context initialization.
bool RegisterHomeSchemeHandlerFactory();

// Creates a new factory instance (for non-global request contexts, e.g.
// private tabs must register their own).
CefRefPtr<CefSchemeHandlerFactory> CreateHomeSchemeHandlerFactory();

#endif  // MERCURY_APP_HOME_PAGE_H_
