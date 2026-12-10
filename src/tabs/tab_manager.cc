// MERCURY — Tab and persistent group management.
#include "src/tabs/tab_manager.h"

#include <algorithm>
#include <ctime>
#include <fstream>
#include <iterator>
#include <sstream>

#include "include/views/cef_browser_view.h"
#include "include/cef_browser.h"
#include "include/cef_app.h"
#include "src/app/mercury_client.h"
#include "src/performance/performance_manager.h"

namespace {

const char kGroupLine = 'G';
const char kTabLine = 'T';

std::vector<std::string> Split(const std::string& line) {
  std::vector<std::string> parts;
  std::stringstream ss(line);
  std::string item;
  while (std::getline(ss, item, '|')) {
    parts.push_back(item);
  }
  return parts;
}

}  // namespace

TabManager& TabManager::Instance() {
  static TabManager instance;
  return instance;
}

void TabManager::Initialize(const std::string& session_file,
                            const std::string& fallback_url) {
  session_file_ = session_file;
  Load(session_file_);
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
  tab.title = url;
  tab.group_id = group_id;
  tab.private_mode = private_mode;
  tab.hidden_since = static_cast<int64_t>(std::time(nullptr));
  tab.client = new MercuryClient(tab.id);
  // Private tabs use an off-the-record, in-memory request context.
  if (private_mode) {
    tab.request_context = CefRequestContext::CreateContext(
        CefRequestContextSettings(), nullptr);
  }
  tabs_.push_back(tab);
  active_id_ = tab.id;
  ShowActive();
  Notify();
  Save();
  return tab.id;
}

void TabManager::CloseTab(int id) {
  auto it = std::find_if(tabs_.begin(), tabs_.end(),
                         [id](const Tab& t) { return t.id == id; });
  if (it == tabs_.end()) {
    return;
  }

  CefRefPtr<CefBrowser> browser = it->view ? it->view->GetBrowser() : nullptr;
  if (browser) {
    browser->GetHost()->TryCloseBrowser();
  }
  tabs_.erase(it);

  if (tabs_.empty()) {
    active_id_ = 0;
  } else if (active_id_ == id) {
    active_id_ = tabs_.front().id;
  }
  ShowActive();
  Notify();
  Save();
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
  tab.view = CefBrowserView::CreateBrowserView(tab.client, tab.url, settings,
                                               nullptr, tab.request_context,
                                               nullptr);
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

void TabManager::Load(const std::string& session_file) {
  std::ifstream in(session_file);
  if (!in.good()) {
    return;
  }
  std::string line;
  while (std::getline(in, line)) {
    std::vector<std::string> p = Split(line);
    if (p.size() >= 5 && p[0][0] == kGroupLine) {
      Group group;
      group.id = p[1];
      group.name = p[2];
      group.color = static_cast<unsigned int>(std::stoul(p[3], nullptr, 0));
      group.collapsed = p[4] == "1";
      groups_.push_back(group);
    } else if (p.size() >= 4 && p[0][0] == kTabLine) {
      Tab tab;
      tab.id = std::stoi(p[1]);
      tab.group_id = p[2];
      tab.url = p[3];
      tab.title = p.size() >= 5 ? p[4] : p[3];
      tab.hidden_since = static_cast<int64_t>(std::time(nullptr));
      tab.client = new MercuryClient(tab.id);
      // Lazy restore: the browser view is created on first activation.
      tabs_.push_back(tab);
      next_id_ = std::max(next_id_, tab.id + 1);
    }
  }
}

void TabManager::Save() {
  if (session_file_.empty()) {
    return;
  }
  std::ofstream out(session_file_, std::ios::trunc);
  if (!out.good()) {
    return;
  }
  for (const Group& group : groups_) {
    out << kGroupLine << '|' << group.id << '|' << group.name << '|'
        << group.color << '|' << (group.collapsed ? 1 : 0) << '\n';
  }
  for (const Tab& tab : tabs_) {
    if (tab.private_mode) {
      continue;  // Private tabs are never persisted.
    }
    out << kTabLine << '|' << tab.id << '|' << tab.group_id << '|'
        << tab.url << '|' << tab.title << '\n';
  }
}
