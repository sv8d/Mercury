// MERCURY — ASCII toolbar: navigation, address field, indicators, menu.
#include "src/ui/toolbar_view.h"

#include <functional>
#include <string>

#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/app/home_page.h"
#include "src/app/mercury_client.h"
#include "src/tabs/tab_manager.h"
#include "src/ui/search_engine.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

namespace {

using NavCallback = std::function<void(MercuryClient*)>;

MercuryClient* ActiveClient() {
  return static_cast<MercuryClient*>(
      TabManager::Instance().ActiveClient().get());
}

// Submits the address field on Enter (CefTextfieldDelegate receives a
// CefKeyEvent; VK_RETURN is 13).
class AddressFieldDelegate : public CefTextfieldDelegate {
 public:
  using SubmitCallback = std::function<void()>;
  explicit AddressFieldDelegate(SubmitCallback submit)
      : submit_(std::move(submit)) {}

  bool OnKeyEvent(CefRefPtr<CefTextfield> /*textfield*/,
                  const CefKeyEvent& event) override {
    if (event.type == KEYEVENT_KEYUP) {
      return false;
    }
    if (event.windows_key_code == 13 /* VK_RETURN */) {
      if (submit_) {
        submit_();
      }
      return true;
    }
    return false;
  }

 private:
  SubmitCallback submit_;
  IMPLEMENT_REFCOUNTING(AddressFieldDelegate);
};

// Address panel: preferred wide, flexible in the toolbar box layout, but
// never narrower than kAddressMinWidth.
class AddressPanelDelegate : public CefPanelDelegate {
 public:
  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(800, kToolbarHeight);
  }
  CefSize GetMinimumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(kAddressMinWidth, kToolbarHeight);
  }

 private:
  IMPLEMENT_REFCOUNTING(AddressPanelDelegate);
};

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

  view_->AddChildView(NavButton("[<]", "Back", [](MercuryClient* c) { c->GoBack(); }));
  view_->AddChildView(NavButton("[>]", "Forward",
                                [](MercuryClient* c) { c->GoForward(); }));
  view_->AddChildView(NavButton("[R]", "Reload",
                                [](MercuryClient* c) { c->Reload(); }));
  view_->AddChildView(NavButton("[X]", "Stop loading",
                                [](MercuryClient* c) { c->StopLoad(); }));

  CefRefPtr<CefPanel> address_border =
      CefPanel::CreatePanel(new AddressPanelDelegate());
  address_border->SetBackgroundColor(kBorder);
  CefBoxLayoutSettings address_settings;
  address_settings.horizontal = true;
  address_settings.inside_border_insets =
      CefInsets(kBorderPx, kBorderPx, kBorderPx, kBorderPx);
  address_border->SetToBoxLayout(address_settings);

  address_delegate_ = new AddressFieldDelegate([this]() { SubmitAddress(); });
  address_ = CefTextfield::CreateTextfield(address_delegate_);
  address_->SetBackgroundColor(kBackground);
  address_->SetFontList(kFontAddress);
  address_->SetAccessibleName("Address and search bar");
  address_->SetPlaceholderText("Search or enter address");
  address_border->AddChildView(address_);
  address_border->GetLayout()->AsBoxLayout()->SetFlexForView(address_, 1);
  view_->AddChildView(address_border);
  layout->SetFlexForView(address_border, 1);

  CefRefPtr<CefLabelButton> go = MakeButton(
      "GO >", 52, [this]() { SubmitAddress(); }, "Go to address or search");
  StyleButton(go, kPhosphor, kFontUICompact);
  view_->AddChildView(go);

  secure_ = MakeButton("[SECURE]", 80, nullptr, "Connection is secure");
  StyleButton(secure_, kPhosphor, kFontUICompact);
  view_->AddChildView(secure_);

  ads_ = MakeButton("[ADS:0]", 72, nullptr, "Blocked ads counter");
  StyleButton(ads_, kAmber, kFontUICompact);
  view_->AddChildView(ads_);

  CefRefPtr<CefLabelButton> privacy = MakeButton(
      "[PRIV]", 60,
      []() {
        TabManager::Instance().CreateTab(HomePageUrl(), std::string(), true);
      },
      "New private tab");
  StyleButton(privacy, kPhosphorMuted, kFontUICompact);
  view_->AddChildView(privacy);

  CefRefPtr<CefLabelButton> bookmarks = MakeButton(
      "[BM]", 44,
      [this]() { NotifyCommand(TabManager::UiCommand::kToggleBookmarks); },
      "Bookmarks");
  view_->AddChildView(bookmarks);

  downloads_ = MakeButton(
      "[DL]", 52,
      [this]() { NotifyCommand(TabManager::UiCommand::kToggleDownloads); },
      "Downloads");
  view_->AddChildView(downloads_);

  CefRefPtr<CefLabelButton> menu = MakeButton(
      "[MENU]", 66,
      [this]() { NotifyCommand(TabManager::UiCommand::kToggleMenu); },
      "Browser menu");
  view_->AddChildView(menu);

  Sync();
}

void ToolbarView::NotifyCommand(TabManager::UiCommand command) {
  if (command_callback_) {
    command_callback_(command);
  }
}

void ToolbarView::SubmitAddress() {
  MercuryClient* client = ActiveClient();
  if (!client || !address_) {
    return;
  }
  client->LoadURL(ResolveAddressInput(address_->GetText().ToString()));
}

void ToolbarView::FocusAddress() {
  if (!address_) {
    return;
  }
  address_->RequestFocus();
  address_->SelectAll(true);
}

void ToolbarView::SetStats(const mercury::adblock::Stats& stats) {
  const std::string text = "[ADS:" + std::to_string(stats.total()) + "]";
  ads_->SetText(text);
  ads_->SetAccessibleName(text + " ads and trackers blocked");
  StyleButton(ads_, kAmber, kFontUICompact);
}

void ToolbarView::SetDownloadsActive(int active_count) {
  downloads_active_ = active_count;
  if (!downloads_) {
    return;
  }
  const std::string text = active_count > 0
                               ? "[DL:" + std::to_string(active_count) + "]"
                               : "[DL]";
  downloads_->SetText(text);
  downloads_->SetAccessibleName(
      active_count > 0 ? text + " downloads in progress" : "Downloads");
  StyleButton(downloads_, active_count > 0 ? kPhosphor : kText,
              kFontUICompact);
}

void ToolbarView::Sync() {
  TabManager::Tab* tab =
      TabManager::Instance().Find(TabManager::Instance().active_id());
  const std::string url = tab ? tab->url : "about:blank";

  // Never clobber text the user is editing (e.g. while a load completes).
  if (address_ && !address_->HasFocus()) {
    address_->SetText(url);
    address_->ApplyTextColor(tab && tab->private_mode ? kAmber : kPhosphor,
                             CefRange());
  }

  std::string text;
  std::string accessible;
  cef_color_t color = kTextMuted;
  if (url.rfind("https://", 0) == 0 || url.rfind("mercury://", 0) == 0) {
    text = "[SECURE]";
    accessible = "Connection is secure";
    color = kPhosphor;
  } else if (url.rfind("http://", 0) == 0) {
    text = "[INSECURE]";
    accessible = "Connection is not encrypted";
    color = kDanger;
  } else {
    text = "[LOCAL]";
    accessible = "Local or internal page";
  }
  secure_->SetText(text);
  secure_->SetAccessibleName(accessible);
  StyleButton(secure_, color, kFontUICompact);
}

}  // namespace ui
}  // namespace mercury
