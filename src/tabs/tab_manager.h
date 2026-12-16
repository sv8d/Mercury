// MERCURY — Tab and persistent group management (Milestones 4 + 8).
// Browser-side subsystem; the UI only observes and issues commands.
// Tabs are restored lazily and hidden tabs can be suspended to free memory.
#ifndef MERCURY_TABS_TAB_MANAGER_H_
#define MERCURY_TABS_TAB_MANAGER_H_

#include <cstdint>
#include <functional>
#include <set>
#include <string>
#include <vector>

#include "include/cef_base.h"
#include "include/cef_client.h"
#include "include/cef_request_context.h"
#include "include/views/cef_browser_view.h"

class TabManager {
 public:
  struct Group {
    std::string id;
    std::string name;
    unsigned int color = 0xFF7CFF9B;
    bool collapsed = false;
  };

  struct Tab {
    int id = 0;
    std::string title;
    std::string url;
    std::string group_id;
    bool private_mode = false;
    bool browser_ready = false;
    bool suspended = false;
    bool loading = false;
    int64_t hidden_since = 0;
    CefRefPtr<CefClient> client;
    CefRefPtr<CefBrowserView> view;
    CefRefPtr<CefRequestContext> request_context;
  };

  using ChangeCallback = std::function<void()>;

  // UI commands dispatched from browser-process keyboard/context handling
  // (MercuryClient) to the chrome, which owns the views they operate on.
  enum class UiCommand {
    kFocusAddress,
    kNewTab,
    kNewPrivateTab,
    kCloseActiveTab,
    kToggleMenu,
    kToggleBookmarks,
    kToggleDownloads,
    kToggleHistory,
    kToggleSettings,
    kBookmarkActivePage,
  };
  using UiCommandCallback = std::function<void(UiCommand)>;

  static TabManager& Instance();

  // Loads persisted groups/tabs from the SQLite database
  // (browsers are created lazily).
  void Initialize(const std::string& data_directory,
                  const std::string& fallback_url);

  void SetOnChanged(ChangeCallback callback);
  void SetUiCommandCallback(UiCommandCallback callback);
  void DispatchUiCommand(UiCommand command);
  std::vector<Tab>& tabs() { return tabs_; }
  std::vector<Group>& groups() { return groups_; }
  Tab* Find(int id);
  Group* FindGroup(const std::string& id);
  int active_id() const { return active_id_; }
  int suspended_count() const;
  CefRefPtr<CefClient> ActiveClient();

  int CreateTab(const std::string& url,
                const std::string& group_id = std::string(),
                bool private_mode = false);
  void CloseTab(int id);
  void ActivateTab(int id);
  void SetTitle(int id, const std::string& title);
  void SetURL(int id, const std::string& url);
  void SetLoading(int id, bool loading);
  // Activates the next (forward=true) or previous tab in strip order.
  void ActivateAdjacentTab(bool forward);

  std::string CreateGroup(const std::string& name, unsigned int color);
  void RenameGroup(const std::string& id, const std::string& name);
  void CycleGroupColor(const std::string& id);
  void ToggleGroup(const std::string& id);
  // Closes all tabs in the group but preserves the group's identity/metadata.
  void CloseGroupTabs(const std::string& id);

  void BindBrowser(int id);
  void OnBrowserClosing(int id);

  // Set when the window is closing: browsers tear down but tabs stay in the
  // persisted session so they are restored on the next launch.
  void SetShuttingDown(bool shutting_down) { shutting_down_ = shutting_down; }
  bool shutting_down() const { return shutting_down_; }
  // True once every tab's browser has been destroyed (shutdown quit check).
  bool AllBrowsersClosed() const;

  // "Restore tabs on startup" option (persisted in the settings table).
  bool RestoreSession() const { return restore_session_; }
  void SetRestoreSession(bool enabled);

 private:
  TabManager() = default;
  void Load();
  void Save();
  void Notify();
  void ShowActive();
  bool EnsureView(Tab& tab);
  void SweepSuspension();
  void SuspendTab(int id);

  std::vector<Tab> tabs_;
  std::vector<Group> groups_;
  int active_id_ = 0;
  int next_id_ = 1;
  std::string data_directory_;
  ChangeCallback on_changed_;
  UiCommandCallback on_ui_command_;
  std::set<int> suspending_;
  bool shutting_down_ = false;
  bool restore_session_ = true;
};

#endif  // MERCURY_TABS_TAB_MANAGER_H_
