// MERCURY — SQLite-backed persistence layer (Milestone 9).
// Owns the single mercury.db database file and all persisted state:
// settings, tabs, groups, history entries, history rules and history state.
#ifndef MERCURY_STORAGE_DATABASE_H_
#define MERCURY_STORAGE_DATABASE_H_

#include <cstdint>
#include <string>
#include <vector>

// Forward declaration only: the database object stores a pointer.
struct sqlite3;

namespace mercury {
namespace storage {

struct TabRecord {
  int id = 0;
  std::string url;
  std::string title;
  std::string group_id;
  bool private_mode = false;
};

struct GroupRecord {
  std::string id;
  std::string name;
  unsigned int color = 0xFF7CFF9B;
  bool collapsed = false;
};

struct HistoryRecord {
  int64_t time = 0;
  std::string url;
  std::string title;
};

struct RuleRecord {
  std::string action;  // "block" or "autodelete"
  std::string domain;
  std::string path;
};

struct PermissionRecord {
  std::string origin;
  std::string permission;
  bool allowed = false;
};

struct BookmarkRecord {
  int64_t id = 0;
  std::string title;
  std::string url;
  int64_t created = 0;
};

class Database {
 public:
  static Database& Instance();

  // Opens/creates <data_directory>/mercury.db and the schema.
  // Idempotent: safe to call before every subsystem.
  void EnsureInitialized(std::string data_directory);

  bool IsInitialized() const { return initialized_; }

  // --- generic key/value settings ---
  bool GetSetting(const std::string& key, std::string& value) const;
  void SetSetting(const std::string& key, const std::string& value);
  bool DeleteSetting(const std::string& key) const;

  // --- tabs ---
  std::vector<TabRecord> LoadTabs() const;
  void SaveTabs(const std::vector<TabRecord>& tabs);
  void DeleteTab(int id);
  bool TabExists(int id) const;

  // --- groups ---
  std::vector<GroupRecord> LoadGroups() const;
  void SaveGroups(const std::vector<GroupRecord>& groups);

  // --- history entries and rules ---
  std::vector<HistoryRecord> LoadHistory() const;
  void SaveHistory(const std::vector<HistoryRecord>& entries);
  std::vector<RuleRecord> LoadRules() const;
  void SaveRules(const std::vector<RuleRecord>& rules);

  // --- history state (integer keys) ---
  bool GetStateInt(const std::string& key, int64_t& value) const;
  void SetStateInt(const std::string& key, int64_t value);

  // --- permissions (origin -> permission -> allowed) ---
  std::vector<PermissionRecord> LoadPermissions() const;
  void SetPermission(const std::string& origin,
                      const std::string& permission, bool allowed);
  bool PermissionAllowed(const std::string& origin,
                         const std::string& permission) const;

  // --- bookmarks (url is unique; re-adding a url updates its title) ---
  std::vector<BookmarkRecord> LoadBookmarks() const;
  bool AddBookmark(const std::string& title, const std::string& url);
  bool DeleteBookmark(int64_t id);

 private:
  Database();
  ~Database();
  Database(const Database&) = delete;
  Database& operator=(const Database&) = delete;

  sqlite3* db_ = nullptr;
  bool initialized_ = false;
};

}  // namespace storage
}  // namespace mercury

#endif  // MERCURY_STORAGE_DATABASE_H_
