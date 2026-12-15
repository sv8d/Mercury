// MERCURY -- Built-in home / new-tab page (mercury://home) implementation.
#include "src/app/home_page.h"

#include <algorithm>
#include <cstring>
#include <string>

#include "include/cef_request.h"
#include "include/cef_resource_handler.h"
#include "include/cef_response.h"

namespace {

const char* kHomePageHtml = R"HTML(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MERCURY Home</title>
<style>
  body { background:#0b0e0c; color:#e8e6d8; font-family:Consolas,"Courier New",monospace;
         margin:0; padding:48px 24px; }
  main { max-width:640px; margin:0 auto; }
  h1 { color:#7cff9b; font-size:28px; letter-spacing:2px; margin:0 0 4px 0; }
  .sub { color:#4fa36a; font-size:13px; margin:0 0 32px 0; }
  .box { border:1px solid #3a463b; background:#141815; padding:16px 20px; margin:0 0 16px 0; }
  h2 { color:#7cff9b; font-size:13px; margin:0 0 10px 0; letter-spacing:1px; }
  a { color:#e8e6d8; text-decoration:none; }
  a:hover { color:#7cff9b; text-decoration:underline; }
  ul { list-style:none; margin:0; padding:0; }
  li { margin:6px 0; font-size:14px; }
  .key { color:#e0b464; }
  p { color:#9aa49a; font-size:13px; line-height:1.5; }
</style>
</head>
<body>
<main>
  <h1>MERCURY</h1>
  <p class="sub">// speed without compromise</p>
  <div class="box">
    <h2>START</h2>
    <ul>
      <li><a href="https://example.com">&gt; Example Domain</a></li>
      <li><a href="https://duckduckgo.com">&gt; DuckDuckGo</a></li>
      <li><a href="https://en.wikipedia.org">&gt; Wikipedia</a></li>
    </ul>
  </div>
  <div class="box">
    <h2>SHORTCUTS</h2>
    <ul>
      <li><span class="key">Ctrl+T</span> new tab&nbsp;&nbsp;<span class="key">Ctrl+W</span> close tab</li>
      <li><span class="key">Ctrl+L</span> address bar&nbsp;&nbsp;<span class="key">Ctrl+Tab</span> next tab</li>
      <li><span class="key">Alt+Left/Right</span> back / forward&nbsp;&nbsp;<span class="key">F5</span> reload</li>
      <li><span class="key">Ctrl+H</span> history&nbsp;&nbsp;<span class="key">Ctrl+D</span> bookmark this page</li>
    </ul>
  </div>
  <p>Type an address or a search in the bar above. MERCURY blocks ads and
  trackers by default, remembers tabs and groups between sessions, and
  never stores private-tab pages.</p>
</main>
</body>
</html>
)HTML";

class HomeResourceHandler : public CefResourceHandler {
 public:
  explicit HomeResourceHandler(std::string contents)
      : contents_(std::move(contents)) {}

  bool Open(CefRefPtr<CefRequest> /*request*/,
            bool& handle_request,
            CefRefPtr<CefCallback> /*callback*/) override {
    handle_request = true;
    return true;
  }

  void GetResponseHeaders(CefRefPtr<CefResponse> response,
                          int64_t& response_length,
                          CefString& /*redirect_url*/) override {
    response->SetMimeType("text/html");
    response->SetStatus(200);
    response_length = static_cast<int64_t>(contents_.size());
  }

  bool Read(void* data_out,
            int bytes_to_read,
            int& bytes_read,
            CefRefPtr<CefResourceReadCallback> /*callback*/) override {
    if (offset_ >= contents_.size()) {
      bytes_read = 0;
      return true;
    }
    const size_t remaining = contents_.size() - offset_;
    const size_t count =
        std::min(remaining, static_cast<size_t>(bytes_to_read));
    std::memcpy(data_out, contents_.data() + offset_, count);
    offset_ += count;
    bytes_read = static_cast<int>(count);
    return true;
  }

  void Cancel() override { offset_ = contents_.size(); }

 private:
  std::string contents_;
  size_t offset_ = 0;

  IMPLEMENT_REFCOUNTING(HomeResourceHandler);
};

class HomeSchemeHandlerFactory : public CefSchemeHandlerFactory {
 public:
  CefRefPtr<CefResourceHandler> Create(
      CefRefPtr<CefBrowser> /*browser*/,
      CefRefPtr<CefFrame> /*frame*/,
      const CefString& /*scheme_name*/,
      CefRefPtr<CefRequest> /*request*/) override {
    return new HomeResourceHandler(kHomePageHtml);
  }

 private:
  IMPLEMENT_REFCOUNTING(HomeSchemeHandlerFactory);
};

}  // namespace

const char* HomePageUrl() {
  return "mercury://home/";
}

void RegisterHomeScheme(CefRawPtr<CefSchemeRegistrar> registrar) {
  registrar->AddCustomScheme(
      "mercury", CEF_SCHEME_OPTION_STANDARD | CEF_SCHEME_OPTION_SECURE);
}

bool RegisterHomeSchemeHandlerFactory() {
  return CefRegisterSchemeHandlerFactory("mercury", "",
                                         new HomeSchemeHandlerFactory());
}

CefRefPtr<CefSchemeHandlerFactory> CreateHomeSchemeHandlerFactory() {
  return new HomeSchemeHandlerFactory();
}
