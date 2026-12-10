// MERCURY — ASCII tab strip: tabs, group headers, collapse and close actions.
#include "src/ui/tab_strip_view.h"

#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/tabs/tab_manager.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

namespace {

CefBoxLayoutSettings StripSettings() {
  CefBoxLayoutSettings settings;
  settings.horizontal = true;
  settings.inside_border_insets =
      CefInsets(kSpaceS, kSpaceXS, kSpaceS, kSpaceXS);
  settings.between_child_spacing = kSpaceXS;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  return settings;
}

void AddStatic(CefRefPtr<CefPanel> host, const std::string& text, int width,
               cef_color_t color, const char* font) {
  CefRefPtr<CefLabelButton> label =
      MakeButton(text, width, nullptr, text);
  StyleButton(label, color, font);
  host->AddChildView(label);
}

void AddTabRow(CefRefPtr<CefPanel> host, const TabManager::Tab& tab,
               bool active, int width) {
  TabManager& manager = TabManager::Instance();
  const std::string marker = active ? "> " : "  ";
  const std::string privacy = tab.private_mode ? "[P] " : "";
  CefRefPtr<CefLabelButton> label = MakeButton(
      marker + privacy + "[" + std::to_string(tab.id) + "] " + tab.title, width,
      [&manager, id = tab.id]() { manager.ActivateTab(id); },
      "Activate tab " + std::to_string(tab.id) +
          (tab.private_mode ? " (private)" : ""));
  StyleButton(label, active ? kPhosphor : kTextMuted, kFontUICompact);
  host->AddChildView(label);

  CefRefPtr<CefLabelButton> close = MakeButton(
      "[x]", 30,
      [&manager, id = tab.id]() { manager.CloseTab(id); },
      "Close tab " + std::to_string(tab.id));
  StyleButton(close, kAmber, kFontUICompact);
  host->AddChildView(close);
}

}  // namespace

TabStripView::TabStripView() {
  view_ = CefPanel::CreatePanel(new ChromeHeightDelegate(kTabHeight));
  view_->SetBackgroundColor(kSurface);
  view_->SetToBoxLayout(StripSettings());
  Rebuild();
}

void TabStripView::Rebuild() {
  if (!view_) {
    return;
  }
  view_->RemoveAllChildViews();
  view_->SetToBoxLayout(StripSettings());

  AddStatic(view_, "[MERCURY]", 110, kPhosphor, kFontBrand);

  TabManager& manager = TabManager::Instance();

  // Ungrouped tabs first.
  for (const TabManager::Tab& tab : manager.tabs()) {
    if (!tab.group_id.empty()) {
      continue;
    }
    AddTabRow(view_, tab, tab.id == manager.active_id(), 180);
  }

  // Groups preserve identity/color/collapse state across tab closure.
  for (const TabManager::Group& group : manager.groups()) {
    const std::string collapse = group.collapsed ? "[+] " : "[-] ";
    CefRefPtr<CefLabelButton> header = MakeButton(
        collapse + group.name, 92,
        [&manager, id = group.id]() { manager.ToggleGroup(id); },
        "Toggle group " + group.name);
    StyleButton(header, static_cast<cef_color_t>(group.color), kFontUICompact);
    view_->AddChildView(header);

    CefRefPtr<CefLabelButton> color = MakeButton(
        "[C]", 30,
        [&manager, id = group.id]() { manager.CycleGroupColor(id); },
        "Change group color");
    StyleButton(color, kTextMuted, kFontUICompact);
    view_->AddChildView(color);

    CefRefPtr<CefLabelButton> close = MakeButton(
        "[xG]", 40,
        [&manager, id = group.id]() { manager.CloseGroupTabs(id); },
        "Close all tabs in group (keeps group)");
    StyleButton(close, kAmber, kFontUICompact);
    view_->AddChildView(close);

    if (group.collapsed) {
      continue;
    }
    for (const TabManager::Tab& tab : manager.tabs()) {
      if (tab.group_id != group.id) {
        continue;
      }
      AddTabRow(view_, tab, tab.id == manager.active_id(), 150);
    }
  }

  // New tab and new group controls.
  CefRefPtr<CefLabelButton> add_tab = MakeButton(
      "[+]", static_cast<int>(kButtonWidth * 1.5), []() {
        const auto& groups = TabManager::Instance().groups();
        const std::string group_id =
            groups.empty() ? std::string() : groups.back().id;
        TabManager::Instance().CreateTab("https://example.com", group_id);
      }, "New tab");
  StyleButton(add_tab, kPhosphorMuted, kFontUI);
  view_->AddChildView(add_tab);

  CefRefPtr<CefLabelButton> add_group = MakeButton(
      "[G+]", 48,
      []() { TabManager::Instance().CreateGroup("GROUP", kPhosphorMuted); },
      "New tab group");
  StyleButton(add_group, kPhosphorMuted, kFontUICompact);
  view_->AddChildView(add_group);
}

}  // namespace ui
}  // namespace mercury
