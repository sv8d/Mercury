// MERCURY — ASCII toolbar: navigation, address field, indicators, menu.
#include "src/ui/toolbar_view.h"

#include <functional>

#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/app/mercury_client.h"
#include "src/tabs/tab_manager.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

namespace {

using NavCallback = std::function<void(MercuryClient*)>;

MercuryClient* ActiveClient() {
  return static_cast<MercuryClient*>(
      TabManager::Instance().ActiveClient().get());
}

CefRefPtr<CefLabelButton> NavButton(const std::string& glyph,
                                    const std::string& name,
                                    NavCallback callback) {
  CefRefPtr<CefLabelButton> button = MakeButton(
      glyph, kButtonWidth, [callback]() {
        MercuryClient* client = ActiveClient();
        if (client) {
          callback(client);
        }
      }, name);
  return button;
}

}  // namespace

ToolbarView::ToolbarView() {
  view_ = CefPanel::CreatePanel(new ChromeHeightDelegate(kToolbarHeight));
  view_->SetBackgroundColor(kSurface);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets = CefInsets(kSpaceM, kSpaceS, kSpaceS, kSpaceS);
  settings.between_child_spacing = kSpaceXS;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = view_->SetToBoxLayout(settings);

  view_->AddChildView(NavButton("[<]", "Back",
      [](MercuryClient* c) { c->GoBack(); }));
  view_->AddChildView(NavButton("[>]", "Forward",
      [](MercuryClient* c) { c->GoForward(); }));
  view_->AddChildView(NavButton("[R]", "Reload",
      [](MercuryClient* c) { c->Reload(); }));
  view_->AddChildView(NavButton("[X]", "Stop loading",
      [](MercuryClient* c) { c->StopLoad(); }));

  CefRefPtr<CefPanel> address_border =
      CefPanel::CreatePanel(new FixedSizeDelegate(560, kToolbarHeight));
  address_border->SetBackgroundColor(kPhosphorMuted);
  CefBoxLayoutSettings address_settings;
  address_settings.horizontal = true;
  address_settings.inside_border_insets =
      CefInsets(kBorderPx, kBorderPx, kBorderPx, kBorderPx);
  address_border->SetToBoxLayout(address_settings);

  address_ = CefTextfield::CreateTextfield(nullptr);
  address_->SetBackgroundColor(kBackground);
  address_->SetFontList(kFontAddress);
  address_->SetAccessibleName("Address and search bar");
  address_border->AddChildView(address_);
  address_border->GetLayout()->AsBoxLayout()->SetFlexForView(address_, 1);
  view_->AddChildView(address_border);

  CefRefPtr<CefLabelButton> go = MakeButton("GO >", 52, [this]() {
    MercuryClient* client = ActiveClient();
    if (client) {
      client->LoadURL(address_->GetText().ToString());
    }
  }, "Go to address");
  StyleButton(go, kPhosphor, kFontUICompact);
  view_->AddChildView(go);

  secure_ = MakeButton("[SECURE]", 80, nullptr, "Connection is secure");
  StyleButton(secure_, kPhosphor, kFontUICompact);
  view_->AddChildView(secure_);

  ads_ = MakeButton("[ADS:0]", 72, nullptr, "Blocked ads counter");
  StyleButton(ads_, kAmber, kFontUICompact);
  view_->AddChildView(ads_);

  CefRefPtr<CefLabelButton> privacy = MakeButton("[PRIV]", 60, []() {
    TabManager::Instance().CreateTab("https://example.com", std::string(),
                                     true);
  }, "Open private tab");
  StyleButton(privacy, kPhosphorMuted, kFontUICompact);
  view_->AddChildView(privacy);

  CefRefPtr<CefLabelButton> bookmarks = MakeButton("[BM]", 44, nullptr,
                                                   "Bookmarks");
  CefRefPtr<CefLabelButton> downloads = MakeButton("[DL]", 44, nullptr,
                                                   "Downloads");
  CefRefPtr<CefLabelButton> menu = MakeButton("[MENU]", 66, nullptr,
                                              "Browser menu");
  view_->AddChildView(bookmarks);
  view_->AddChildView(downloads);
  view_->AddChildView(menu);

  Sync();
}

void ToolbarView::SetStats(const mercury::adblock::Stats& stats) {
  const std::string text = "[ADS:" + std::to_string(stats.total()) + "]";
  ads_->SetText(text);
  ads_->SetAccessibleName(text + " ads and trackers blocked");
  StyleButton(ads_, kAmber, kFontUICompact);
}

void ToolbarView::Sync() {
  TabManager::Tab* tab = TabManager::Instance().Find(
      TabManager::Instance().active_id());
  const std::string url = tab ? tab->url : "about:blank";
  address_->SetText(url);
  address_->ApplyTextColor(kPhosphor, CefRange());

  const bool secure = url.rfind("https://", 0) == 0;
  secure_->SetText(secure ? "[SECURE]" : "[INSECURE]");
  StyleButton(secure_, secure ? kPhosphor : kDanger, kFontUICompact);
}

}  // namespace ui
}  // namespace mercury
