// MERCURY — Tab and persistent group management.
#include "src/tabs/tab_manager.h"

#include <algorithm>
#include <ctime>
#include <fstream>
#include <iterator>
#include <sstream>

#include "include/views/cef_browser_view.h"
#include "include/views/cef_browser_view_delegate.h"
#include "include/cef_browser.h"
#include "include/cef_app.h"
#include "src/app/home_page.h"
#include "src/app/mercury_client.h"
#include "src/performance/performance_manager.h"
#include "src/storage/database.h"

namespace {

struct LegacyGroup {
  std::string id;
  std::string name;
  unsigned int color = 0xFF7CFF9B;
  bool collapsed = false;
};

struct LegacyTab {
  int id = 0;
  std::string group_id;
  std::string url;
  std::string title;
  bool private_mode = false;
};

std::vector<std::string> Split(const std::string& line) {
  std::vector<std::string> parts;
  std::stringstream ss(line);
  std::string item;
  while (std::getline(ss, item, '|')) {
    parts.push_back(item);
  }
  return parts;
}

// Parses the legacy session.txt format (G|id|name|color|collapsed,
// T|id|group_id|url|title). Returns false when the file does not exist.
bool ParseLegacySessionFile(const std::string& path,
                            std::vector<LegacyGroup>& groups,
                            std::vector<LegacyTab>& tabs) {
  std::ifstream in(path);
  if (!in.good()) {
    return false;
  }
  std::string line;
  while (std::getline(in, line)) {
    std::vector<std::string> p = Split(line);
    if (p.empty()) {
      continue;
    }
    if (p[0] == "G" && p.size() >= 5) {
      LegacyGroup group;
      group.id = p[1];
      group.name = p[2];
      group.color = static_cast<unsigned int>(std::stoul(p[3], nullptr, 0));
      group.collapsed = p[4] == "1";
      groups.push_back(group);
    } else if (p[0] == "T" && p.size() >= 4) {
      LegacyTab tab;
      tab.id = std::stoi(p[1]);
      tab.group_id = p[2];
      tab.url = p[3];
      tab.title = p.size() >= 5 ? p[4] : p[3];
      tabs.push_back(tab);
    }
  }
  return true;
}

// Keeps the window alive after the last tab closes: instead of quitting,
// open a fresh home tab once the closing browser has fully torn down.
class ReopenHomeTabTask : public CefTask {
 public:
  void Execute() override {
    TabManager& tabs = TabManager::Instance();
    if (tabs.tabs().empty() && !tabs.shutting_down()) {
      tabs.CreateTab(HomePageUrl());
    }
  }

 private:
  IMPLEMENT_REFCOUNTING(ReopenHomeTabTask);
};

// Alloy-style BrowserView delegate: required so every tab's BrowserView is
// created as a child of the (Alloy) window. Mirrors CEF's own multi-view
// test delegate.
class MercuryBrowserViewDelegate : public CefBrowserViewDelegate {
 public:
  cef_runtime_style_t GetBrowserRuntimeStyle() override {
    return CEF_RUNTIME_STYLE_ALLOY;
  }
  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(800, 600);
  }

 private:
  IMPLEMENT_REFCOUNTING(MercuryBrowserViewDelegate);
};

CefRefPtr<CefBrowserViewDelegate> TabBrowserViewDelegate() {
  static CefRefPtr<CefBrowserViewDelegate> delegate =
      new MercuryBrowserViewDelegate();
  return delegate;
}

}  // namespace

TabManager& TabManager::Instance() {
  static TabManager instance;
  return instance;
}

void TabManager::Initialize(const std::string& data_directory,
                            const std::string& fallback_url) {
  data_directory_ = data_directory;
  mercury::storage::Database::Instance().EnsureInitialized(data_directory);

  // "Restore tabs on startup" option: when disabled, the saved session is
  // discarded and the browser starts on the fallback page.
  std::string restore_value;
  if (mercury::storage::Database::Instance().GetSetting("restore_session",
                                                        restore_value)) {
    restore_session_ = restore_value != "off";
  }
  Load();
  if (!restore_session_) {
    tabs_.clear();
    groups_.clear();
    mercury::storage::Database::Instance().SaveTabs({});
    mercury::storage::Database::Instance().SaveGroups({});
  }
  if (tabs_.empty()) {
    CreateTab(fallback_url);
  } else {
    // Progressive restore: only the first tab gets a browser immediately.
    active_id_ = tabs_.front().id;
    ShowActive();
    Notify();
  }
}

void TabManager::SetOnChanged(ChangeCallback callback) {
  on_changed_ = std::move(callback);
}

void TabManager::SetUiCommandCallback(UiCommandCallback callback) {
  on_ui_command_ = std::move(callback);
}

void TabManager::DispatchUiCommand(UiCommand command) {
  if (on_ui_command_) {
    on_ui_command_(command);
  }
}

TabManager::Tab* TabManager::Find(int id) {
  for (Tab& tab : tabs_) {
    if (tab.id == id) {
      return &tab;
    }
  }
  return nullptr;
}

TabManager::Group* TabManager::FindGroup(const std::string& id) {
  for (Group& group : groups_) {
    if (group.id == id) {
      return &group;
    }
  }
  return nullptr;
}

CefRefPtr<CefClient> TabManager::ActiveClient() {
  Tab* tab = Find(active_id_);
  return tab ? tab->client : nullptr;
}

int TabManager::CreateTab(const std::string& url, const std::string& group_id,
                          bool private_mode) {
  Tab tab;
  tab.id = next_id_++;
  tab.url = url;
  // Unloaded tabs (lazy restore, inactive new tabs) show a readable title
  // for the home page instead of the raw mercury:// URL.
  tab.title = url.rfind("mercury://", 0) == 0 ? "MERCURY Home" : url;
  tab.group_id = group_id;
  tab.private_mode = private_mode;
  tab.hidden_since = static_cast<int64_t>(std::time(nullptr));
  tab.client = new MercuryClient(tab.id);
  // Private tabs use an off-the-record, in-memory request context.
  if (private_mode) {
    tab.request_context = CefRequestContext::CreateContext(
        CefRequestContextSettings(), nullptr);
    // The home-page factory is registered on the global context only;
    // private contexts need their own registration for mercury://home.
    tab.request_context->RegisterSchemeHandlerFactory(
        "mercury", "", CreateHomeSchemeHandlerFactory());
  }
  tabs_.push_back(tab);
  active_id_ = tab.id;
  ShowActive();
  Notify();
  Save();
  return tab.id;
}

void TabManager::CloseTab(int id) {
  Tab* tab = Find(id);
  if (!tab) {
    return;
  }

  CefRefPtr<CefBrowser> browser = tab->view ? tab->view->GetBrowser() : nullptr;
  if (browser) {
    // The browser tears down asynchronously and OnBrowserClosing removes the
    // tab. Never erase it here too: the close can complete synchronously and
    // a double erase of an invalidated iterator crashes the whole app.
    browser->GetHost()->TryCloseBrowser();
    return;
  }

  // No live browser (lazy-restored or suspended tab): remove it directly.
  auto it = std::find_if(tabs_.begin(), tabs_.end(),
                         [id](const Tab& t) { return t.id == id; });
  tabs_.erase(it);
  if (tabs_.empty()) {
    active_id_ = 0;
  } else if (active_id_ == id) {
    active_id_ = tabs_.front().id;
  }
  ShowActive();
  Notify();
  Save();
  if (tabs_.empty()) {
    CefPostTask(TID_UI, new ReopenHomeTabTask());
  }
}

void TabManager::ActivateTab(int id) {
  if (!Find(id) || active_id_ == id) {
    return;
  }
  Tab* previous = Find(active_id_);
  if (previous) {
    previous->hidden_since = static_cast<int64_t>(std::time(nullptr));
  }
  active_id_ = id;
  ShowActive();
  Notify();
  Save();
  SweepSuspension();
}

void TabManager::SetTitle(int id, const std::string& title) {
  Tab* tab = Find(id);
  if (!tab || tab->title == title) {
    return;
  }
  tab->title = title;
  Notify();
  Save();
}

void TabManager::SetURL(int id, const std::string& url) {
  Tab* tab = Find(id);
  if (!tab || tab->url == url) {
    return;
  }
  tab->url = url;
  Notify();
  Save();
}

void TabManager::SetLoading(int id, bool loading) {
  Tab* tab = Find(id);
  if (!tab || tab->loading == loading) {
    return;
  }
  tab->loading = loading;
  Notify();
}

void TabManager::ActivateAdjacentTab(bool forward) {
  if (tabs_.empty()) {
    return;
  }
  size_t index = 0;
  for (size_t i = 0; i < tabs_.size(); ++i) {
    if (tabs_[i].id == active_id_) {
      index = i;
      break;
    }
  }
  const size_t count = tabs_.size();
  const size_t next =
      forward ? (index + 1) % count : (index + count - 1) % count;
  ActivateTab(tabs_[next].id);
}

std::string TabManager::CreateGroup(const std::string& name,
                                    unsigned int color) {
  Group group;
  group.id = "G" + std::to_string(groups_.size() + 1);
  group.name = name.empty() ? group.id : name;
  group.color = color;
  groups_.push_back(group);
  Notify();
  Save();
  return group.id;
}

void TabManager::RenameGroup(const std::string& id, const std::string& name) {
  Group* group = FindGroup(id);
  if (group) {
    group->name = name;
    Notify();
    Save();
  }
}

void TabManager::CycleGroupColor(const std::string& id) {
  static const unsigned int kPalette[] = {0xFF7CFF9B, 0xFFE0B464, 0xFFE2726B,
                                          0xFF4FA36A, 0xFF9AA49A};
  Group* group = FindGroup(id);
  if (!group) {
    return;
  }
  for (size_t i = 0; i < std::size(kPalette); ++i) {
    if (group->color == kPalette[i]) {
      group->color = kPalette[(i + 1) % std::size(kPalette)];
      Notify();
      Save();
      return;
    }
  }
  group->color = kPalette[0];
  Notify();
  Save();
}

void TabManager::ToggleGroup(const std::string& id) {
  Group* group = FindGroup(id);
  if (group) {
    group->collapsed = !group->collapsed;
    Notify();
    Save();
  }
}

void TabManager::CloseGroupTabs(const std::string& id) {
  std::vector<int> ids;
  for (const Tab& tab : tabs_) {
    if (tab.group_id == id) {
      ids.push_back(tab.id);
    }
  }
  for (int tab_id : ids) {
    CloseTab(tab_id);
  }
  // The group itself is deliberately preserved.
}

bool TabManager::AllBrowsersClosed() const {
  for (const Tab& tab : tabs_) {
    if (tab.browser_ready) {
      return false;
    }
  }
  return true;
}

void TabManager::SetRestoreSession(bool enabled) {
  restore_session_ = enabled;
  mercury::storage::Database::Instance().EnsureInitialized(data_directory_);
  mercury::storage::Database::Instance().SetSetting("restore_session",
                                                    enabled ? "on" : "off");
}

void TabManager::BindBrowser(int id) {
  Tab* tab = Find(id);
  if (tab && !tab->browser_ready) {
    tab->browser_ready = true;
    Notify();
  }
}

void TabManager::OnBrowserClosing(int id) {
  Tab* tab = Find(id);
  if (!tab) {
    return;  // Close was initiated by TabManager::CloseTab.
  }

  if (shutting_down_) {
    // The window is closing: tear the browser down but keep the tab in the
    // persisted session so it is restored on the next launch (private tabs
    // are never persisted, so they simply disappear with the process).
    tab->browser_ready = false;
    tab->view = nullptr;
    return;
  }

  if (suspending_.erase(id) > 0) {
    // Intentional suspension: keep the tab, drop its browser.
    tab->browser_ready = false;
    tab->view = nullptr;
    Notify();
    return;
  }

  tab->browser_ready = false;
  tabs_.erase(std::find_if(tabs_.begin(), tabs_.end(),
                           [id](const Tab& t) { return t.id == id; }));
  if (active_id_ == id) {
    active_id_ = tabs_.empty() ? 0 : tabs_.front().id;
  }
  ShowActive();
  Notify();
  Save();
  if (tabs_.empty()) {
    // Last tab closed: keep the window open with a fresh home tab.
    CefPostTask(TID_UI, new ReopenHomeTabTask());
  }
}

void TabManager::ShowActive() {
  for (Tab& tab : tabs_) {
    const bool active = tab.id == active_id_;
    if (active) {
      EnsureView(tab);
    }
    if (tab.view) {
      tab.view->SetVisible(active);
    }
  }
}

bool TabManager::EnsureView(Tab& tab) {
  if (tab.view) {
    return true;
  }
  CefBrowserSettings settings;
  tab.view = CefBrowserView::CreateBrowserView(
      tab.client, tab.url, settings, nullptr, tab.request_context,
      TabBrowserViewDelegate());
  tab.suspended = false;
  return tab.view != nullptr;
}

int TabManager::suspended_count() const {
  int count = 0;
  for (const Tab& tab : tabs_) {
    if (tab.suspended) {
      ++count;
    }
  }
  return count;
}

void TabManager::SweepSuspension() {
  auto& policy = mercury::performance::PerformanceManager::Instance();
  if (!policy.tab_suspension()) {
    return;
  }

  int live = 0;
  std::vector<std::pair<int64_t, int>> candidates;
  for (const Tab& tab : tabs_) {
    if (tab.view) {
      ++live;
    }
    if (tab.id != active_id_ && tab.view) {
      candidates.push_back({tab.hidden_since, tab.id});
    }
  }
  std::sort(candidates.begin(), candidates.end());

  const int64_t now = static_cast<int64_t>(std::time(nullptr));
  for (const auto& candidate : candidates) {
    if (!policy.ShouldSuspend(candidate.first, now, live)) {
      break;
    }
    SuspendTab(candidate.second);
    --live;
  }
}

namespace {

// Defers browser teardown out of the current view-callback stack.
class CloseBrowserTask : public CefTask {
 public:
  explicit CloseBrowserTask(CefRefPtr<CefBrowser> browser)
      : browser_(browser) {}
  void Execute() override {
    if (browser_) {
      browser_->GetHost()->TryCloseBrowser();
    }
  }

 private:
  CefRefPtr<CefBrowser> browser_;
  IMPLEMENT_REFCOUNTING(CloseBrowserTask);
};

}  // namespace

void TabManager::SuspendTab(int id) {
  Tab* tab = Find(id);
  if (!tab || !tab->view || tab->id == active_id_) {
    return;
  }
  CefRefPtr<CefBrowser> browser = tab->view->GetBrowser();
  if (!browser) {
    return;
  }
  suspending_.insert(id);
  tab->suspended = true;
  tab->browser_ready = false;
  // Tear the browser down first; the UI detaches the view afterwards.
  // Forced close crashes Views-hosted browsers, so close gracefully.
  CefPostTask(TID_UI, new CloseBrowserTask(browser));
}

void TabManager::Notify() {
  if (on_changed_) {
    on_changed_();
  }
}

void TabManager::Load() {
  // One-time migration from the legacy session.txt file: import it into
  // the database when the database has not been populated yet.
  if (tabs_.empty() && groups_.empty()) {
    std::vector<LegacyGroup> legacy_groups;
    std::vector<LegacyTab> legacy_tabs;
    if (ParseLegacySessionFile(data_directory_ + "/session.txt",
                               legacy_groups, legacy_tabs)) {
      for (const LegacyGroup& legacy : legacy_groups) {
        Group group;
        group.id = legacy.id;
        group.name = legacy.name.empty() ? group.id : legacy.name;
        group.color = legacy.color;
        group.collapsed = legacy.collapsed;
        groups_.push_back(group);
      }
      for (const LegacyTab& legacy : legacy_tabs) {
        if (legacy.private_mode) {
          continue;  // Private tabs are never persisted.
        }
        Tab tab;
        tab.id = legacy.id;
        tab.url = legacy.url;
        tab.title = legacy.title.empty() ? tab.url : legacy.title;
        tab.group_id = legacy.group_id;
        tab.client = new MercuryClient(tab.id);
        tabs_.push_back(tab);
      }
      Save();
    }
  }

  // Load persisted tabs and groups from the database.
  const std::vector<mercury::storage::TabRecord> tab_records =
      mercury::storage::Database::Instance().LoadTabs();
  for (const mercury::storage::TabRecord& record : tab_records) {
    Tab tab;
    tab.id = record.id;
    tab.url = record.url;
    tab.title = record.title.empty() ? record.url : record.title;
    tab.group_id = record.group_id;
    tab.client = new MercuryClient(tab.id);
    tabs_.push_back(tab);
    next_id_ = std::max(next_id_, tab.id + 1);
  }
  const std::vector<mercury::storage::GroupRecord> group_records =
      mercury::storage::Database::Instance().LoadGroups();
  for (const mercury::storage::GroupRecord& record : group_records) {
    Group group;
    group.id = record.id;
    group.name = record.name.empty() ? group.id : record.name;
    group.color = record.color;
    group.collapsed = record.collapsed;
    groups_.push_back(group);
  }
}

void TabManager::Save() {
  std::vector<mercury::storage::TabRecord> tab_records;
  for (const Tab& tab : tabs_) {
    if (tab.private_mode) {
      continue;  // Private tabs are never persisted.
    }
    mercury::storage::TabRecord record;
    record.id = tab.id;
    record.url = tab.url;
    record.title = tab.title.empty() ? tab.url : tab.title;
    record.group_id = tab.group_id;
    record.private_mode = false;
    tab_records.push_back(record);
  }
  std::vector<mercury::storage::GroupRecord> group_records;
  for (const Group& group : groups_) {
    mercury::storage::GroupRecord record;
    record.id = group.id;
    record.name = group.name.empty() ? group.id : group.name;
    record.color = group.color;
    record.collapsed = group.collapsed;
    group_records.push_back(record);
  }
  mercury::storage::Database::Instance().SaveTabs(tab_records);
  mercury::storage::Database::Instance().SaveGroups(group_records);
}
