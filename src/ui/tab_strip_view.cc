// MERCURY — ASCII tab strip: flexible tab pills (label + inline close),
// group headers with collapse/color/close actions, new tab/group controls.
#include "src/ui/tab_strip_view.h"

#include <algorithm>
#include <string>

#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/app/home_page.h"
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

// Tab pill sizing: fixed computed width (see Rebuild) so a single tab does
// not stretch across the window and the close glyph stays next to its label.
class TabPillDelegate : public CefPanelDelegate {
 public:
  explicit TabPillDelegate(int width) : width_(width) {}

  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, 22);
  }
  CefSize GetMinimumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, 22);
  }
  CefSize GetMaximumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, 22);
  }

 private:
  const int width_;
  IMPLEMENT_REFCOUNTING(TabPillDelegate);
};

void AddStatic(CefRefPtr<CefPanel> host, const std::string& text, int width,
               cef_color_t color, const char* font) {
  CefRefPtr<CefLabelButton> label =
      MakeButton(text, width, nullptr, text);
  StyleButton(label, color, font);
  host->AddChildView(label);
}

// One visual unit per tab: a pill panel holding the activating label
// (flexible) plus its [x] close button. Active pills are raised/phosphor;
// suspended tabs are dimmed; loading tabs carry a [*] marker.
void AddTabPill(CefRefPtr<CefPanel> host, const TabManager::Tab& tab,
                bool active, int pill_width) {
  TabManager& manager = TabManager::Instance();
  const cef_color_t pill_background = active ? kSurfaceRaised : kSurface;
  const std::string marker = active ? "> " : "  ";
  const std::string state_prefix =
      tab.loading ? "[*] " : (tab.suspended ? "[~] " : "");
  const std::string privacy = tab.private_mode ? "[P] " : "";
  const std::string title = tab.title.empty() ? tab.url : tab.title;

  CefRefPtr<CefPanel> pill =
      CefPanel::CreatePanel(new TabPillDelegate(pill_width));
  pill->SetBackgroundColor(pill_background);
  CefBoxLayoutSettings pill_settings;
  pill_settings.horizontal = true;
  pill_settings.inside_border_insets =
      CefInsets(kSpaceXS, 0, kSpaceXS, 0);
  pill_settings.between_child_spacing = 0;
  pill_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> pill_layout = pill->SetToBoxLayout(pill_settings);

  std::string accessible = "Tab: " + title;
  if (active) {
    accessible += " (active)";
  }
  if (tab.private_mode) {
    accessible += " (private)";
  }
  if (tab.suspended) {
    accessible += " (suspended)";
  }
  if (tab.loading) {
    accessible += " (loading)";
  }

  CefRefPtr<CefLabelButton> label = MakeButton(
      marker + state_prefix + privacy + title, 0,
      [&manager, id = tab.id]() { manager.ActivateTab(id); }, accessible);
  StyleButtonOn(label, active ? kPhosphor : kTextMuted, kFontUICompact,
                pill_background);
  label->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  pill->AddChildView(label);
  pill_layout->SetFlexForView(label, 1);

  CefRefPtr<CefLabelButton> close = MakeButton(
      "[x]", 26,
      [&manager, id = tab.id]() { manager.CloseTab(id); },
      "Close tab: " + title);
  StyleButtonOn(close, active ? kAmber : kTextMuted, kFontUICompact,
                pill_background);
  pill->AddChildView(close);

  host->AddChildView(pill);
}

int GroupTabCount(TabManager& manager, const std::string& group_id) {
  int count = 0;
  for (const TabManager::Tab& tab : manager.tabs()) {
    if (tab.group_id == group_id) {
      ++count;
    }
  }
  return count;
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

  // Pill width: share the estimated strip width equally among visible tabs,
  // clamped to [72, 220] so a lone tab is a pill, not a full-width bar.
  int strip_width = view_->GetBounds().width;
  if (strip_width <= 0) {
    strip_width = 1180;  // Window preferred width until first layout.
  }
  int fixed_width = 110 + 39 + 48 + 16;
  int visible_tabs = 0;
  for (const TabManager::Tab& tab : manager.tabs()) {
    if (tab.group_id.empty()) {
      ++visible_tabs;
    }
  }
  for (const TabManager::Group& group : manager.groups()) {
    const int header_estimate =
        std::max(92, 28 + (static_cast<int>(group.name.size()) + 8) * 7);
    fixed_width += header_estimate + 30 + 40;
    if (!group.collapsed) {
      visible_tabs += GroupTabCount(manager, group.id);
    }
  }
  fixed_width += (visible_tabs + static_cast<int>(manager.groups().size()) * 3 +
                  3) *
                 kSpaceXS;
  int pill_width = 220;
  if (visible_tabs > 0) {
    pill_width = (strip_width - fixed_width) / visible_tabs;
    pill_width = std::max(72, std::min(220, pill_width));
  }

  // Ungrouped tabs first.
  for (const TabManager::Tab& tab : manager.tabs()) {
    if (!tab.group_id.empty()) {
      continue;
    }
    AddTabPill(view_, tab, tab.id == manager.active_id(), pill_width);
  }

  // Groups preserve identity/color/collapse state across tab closure.
  // Tree convention: [+] collapsed (tabs hidden), [-] expanded.
  for (const TabManager::Group& group : manager.groups()) {
    const int count = GroupTabCount(manager, group.id);
    const std::string collapse = group.collapsed ? "[+] " : "[-] ";
    const std::string label = collapse + group.name + " (" +
                              std::to_string(count) + ")";
    const int header_width =
        std::max(92, 28 + static_cast<int>(label.size()) * 7);
    CefRefPtr<CefLabelButton> header = MakeButton(
        label, header_width,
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
      AddTabPill(view_, tab, tab.id == manager.active_id(), pill_width);
    }
  }

  // New tab (always ungrouped, opens the home page) and new group. An empty
  // group name defaults to the generated id (e.g. "G1"), matching [G+].
  CefRefPtr<CefLabelButton> add_tab = MakeButton(
      "[+]", static_cast<int>(kButtonWidth * 1.5),
      []() {
        TabManager::Instance().DispatchUiCommand(
            TabManager::UiCommand::kNewTab);
      },
      "New tab");
  StyleButton(add_tab, kPhosphorMuted, kFontUI);
  view_->AddChildView(add_tab);

  CefRefPtr<CefLabelButton> add_group = MakeButton(
      "[G+]", 48,
      []() { TabManager::Instance().CreateGroup("", kPhosphorMuted); },
      "New tab group");
  StyleButton(add_group, kPhosphorMuted, kFontUICompact);
  view_->AddChildView(add_group);
}

}  // namespace ui
}  // namespace mercury
