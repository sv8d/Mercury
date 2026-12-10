// MERCURY — ASCII toolbar: navigation, address field, indicators, menu.
#include "src/ui/toolbar_view.h"

#include "include/views/cef_box_layout.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_textfield.h"
#include "src/app/mercury_client.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

CefRefPtr<CefPanel> ToolbarView::Create() {
  CefRefPtr<CefPanel> toolbar =
      CefPanel::CreatePanel(new ChromeHeightDelegate(kToolbarHeight));
  toolbar->SetBackgroundColor(kSurface);

  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets = CefInsets(kSpaceM, kSpaceS, kSpaceS, kSpaceS);
  settings.between_child_spacing = kSpaceXS;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> layout = toolbar->SetToBoxLayout(settings);

  MercuryClient* client = MercuryClient::GetInstance();

  // Navigation controls: ASCII command glyphs.
  CefRefPtr<CefLabelButton> back = MakeButton("[<]", kButtonWidth,
      [client]() { if (client) client->GoBack(); }, "Back");
  CefRefPtr<CefLabelButton> forward = MakeButton("[>]", kButtonWidth,
      [client]() { if (client) client->GoForward(); }, "Forward");
  CefRefPtr<CefLabelButton> reload = MakeButton("[R]", kButtonWidth,
      [client]() { if (client) client->Reload(); }, "Reload");
  CefRefPtr<CefLabelButton> stop = MakeButton("[X]", kButtonWidth,
      [client]() { if (client) client->StopLoad(); }, "Stop loading");
  toolbar->AddChildView(back);
  toolbar->AddChildView(forward);
  toolbar->AddChildView(reload);
  toolbar->AddChildView(stop);

  // Address field inside a 1px phosphor border.
  CefRefPtr<CefPanel> address_border =
      CefPanel::CreatePanel(new FixedSizeDelegate(560, kToolbarHeight));
  address_border->SetBackgroundColor(kPhosphorMuted);
  CefBoxLayoutSettings address_settings;
  address_settings.horizontal = true;
  address_settings.inside_border_insets = CefInsets(kBorderPx, kBorderPx,
                                                    kBorderPx, kBorderPx);
  address_border->SetToBoxLayout(address_settings);

  CefRefPtr<CefTextfield> address = CefTextfield::CreateTextfield(nullptr);
  address->SetBackgroundColor(kBackground);
  address->SetFontList(kFontAddress);
  address->SetText("https://example.com");
  // CEF 150 removed SetTextColor(); an empty CefRange applies to all text.
  address->ApplyTextColor(kPhosphor, CefRange());
  address->SetAccessibleName("Address and search bar");
  address_border->AddChildView(address);
  address_border->GetLayout()->AsBoxLayout()->SetFlexForView(address, 1);
  toolbar->AddChildView(address_border);

  // GO button: submits the address field (Enter-key delegate is unavailable
  // in the public Views API — see VIEWS_STYLING_RESEARCH.md).
  CefRefPtr<CefLabelButton> go = MakeButton("GO >", 52,
      [client, address]() {
        if (client) {
          client->LoadURL(address->GetText().ToString());
        }
      }, "Go to address");
  StyleButton(go, kPhosphor, kFontUICompact);
  toolbar->AddChildView(go);

  // Privacy / blocking indicators (values arrive in Milestones 5-7).
  CefRefPtr<CefLabelButton> secure = MakeButton("[SECURE]", 80, nullptr,
                                                 "Connection is secure");
  StyleButton(secure, kPhosphor, kFontUICompact);
  toolbar->AddChildView(secure);

  CefRefPtr<CefLabelButton> ads = MakeButton("[ADS:0]", 72, nullptr,
                                             "Blocked ads counter");
  StyleButton(ads, kAmber, kFontUICompact);
  toolbar->AddChildView(ads);

  CefRefPtr<CefLabelButton> privacy = MakeButton("[PRIV]", 60, nullptr,
                                                 "Privacy status");
  StyleButton(privacy, kPhosphorMuted, kFontUICompact);
  toolbar->AddChildView(privacy);

  // Bookmarks, downloads, browser menu.
  CefRefPtr<CefLabelButton> bookmarks = MakeButton("[BM]", 44, nullptr,
                                                   "Bookmarks");
  CefRefPtr<CefLabelButton> downloads = MakeButton("[DL]", 44, nullptr,
                                                   "Downloads");
  CefRefPtr<CefLabelButton> menu = MakeButton("[MENU]", 66, nullptr,
                                              "Browser menu");
  toolbar->AddChildView(bookmarks);
  toolbar->AddChildView(downloads);
  toolbar->AddChildView(menu);

  return toolbar;
}

}  // namespace ui
}  // namespace mercury
