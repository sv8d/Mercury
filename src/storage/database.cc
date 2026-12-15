// MERCURY — SQLite-backed persistence layer implementation (Milestone 9).
#include "src/storage/database.h"

#include <sqlite3.h>

namespace mercury {
namespace storage {

namespace {

const char* kSchemaSql =
    "CREATE TABLE IF NOT EXISTS meta("
    "key TEXT PRIMARY KEY, value TEXT NOT NULL);"
    "CREATE TABLE IF NOT EXISTS settings("
    "key TEXT PRIMARY KEY, value TEXT NOT NULL);"
    "CREATE TABLE IF NOT EXISTS tabs("
    "id INTEGER PRIMARY KEY,"
    "url TEXT NOT NULL,"
    "title TEXT NOT NULL DEFAULT '',"
    "group_id TEXT NOT NULL DEFAULT '',"
    "private_mode INTEGER NOT NULL DEFAULT 0);"
    "CREATE TABLE IF NOT EXISTS groups("
    "id TEXT PRIMARY KEY,"
    "name TEXT NOT NULL,"
    "color INTEGER NOT NULL,"
    "collapsed INTEGER NOT NULL);"
    "CREATE TABLE IF NOT EXISTS history_entries("
    "id INTEGER PRIMARY KEY AUTOINCREMENT,"
    "time INTEGER NOT NULL,"
    "url TEXT NOT NULL,"
    "title TEXT NOT NULL);"
    "CREATE TABLE IF NOT EXISTS history_rules("
    "id INTEGER PRIMARY KEY AUTOINCREMENT,"
    "action TEXT NOT NULL,"
    "domain TEXT NOT NULL,"
    "path TEXT NOT NULL);"
    "CREATE TABLE IF NOT EXISTS history_state("
    "key TEXT PRIMARY KEY,"
    "value INTEGER NOT NULL);"
    "CREATE TABLE IF NOT EXISTS permissions("
    "origin TEXT NOT NULL,"
    "permission TEXT NOT NULL,"
    "allowed INTEGER NOT NULL,"
    "PRIMARY KEY(origin, permission));"
    "CREATE TABLE IF NOT EXISTS bookmarks("
    "id INTEGER PRIMARY KEY AUTOINCREMENT,"
    "title TEXT NOT NULL DEFAULT '',"
    "url TEXT NOT NULL UNIQUE,"
    "created INTEGER NOT NULL DEFAULT 0);";

// RAII wrapper for prepared statements.
class Statement {
 public:
  Statement(sqlite3* db, const char* sql) {
    sqlite3_stmt* prepared = nullptr;
    if (sqlite3_prepare_v2(db, sql, -1, &prepared, nullptr) != SQLITE_OK) {
      stmt_ = nullptr;
    } else {
      stmt_ = prepared;
    }
  }
  ~Statement() {
    if (stmt_) {
      sqlite3_finalize(stmt_);
    }
  }
  sqlite3_stmt* get() const { return stmt_; }
  bool ok() const { return stmt_ != nullptr; }

 private:
  sqlite3_stmt* stmt_ = nullptr;
};

bool ExecSql(sqlite3* db, const char* sql) {
  char* err = nullptr;
  const int rc = sqlite3_exec(db, sql, nullptr, nullptr, &err);
  if (err) {
    sqlite3_free(err);
  }
  return rc == SQLITE_OK;
}

bool BindInt(sqlite3_stmt* stmt, int index, int64_t value) {
  return sqlite3_bind_int64(stmt, index, value) == SQLITE_OK;
}

bool BindInt(sqlite3_stmt* stmt, int index, int value) {
  return sqlite3_bind_int(stmt, index, value) == SQLITE_OK;
}

bool BindText(sqlite3_stmt* stmt, int index, const std::string& value) {
  return sqlite3_bind_text(stmt, index, value.c_str(),
                           static_cast<int>(value.size()),
                           SQLITE_TRANSIENT) == SQLITE_OK;
}

std::string ColumnText(sqlite3_stmt* stmt, int index) {
  const unsigned char* text = sqlite3_column_text(stmt, index);
  if (!text) {
    return std::string();
  }
  return reinterpret_cast<const char*>(text);
}

}  // namespace

Database& Database::Instance() {
  static Database instance;
  return instance;
}

Database::Database() = default;

Database::~Database() {
  if (db_) {
    sqlite3_close(db_);
  }
}

void Database::EnsureInitialized(std::string data_directory) {
  if (initialized_) {
    return;
  }
  if (data_directory.empty()) {
    data_directory = ".";
  }
  if (data_directory[data_directory.size() - 1] != '/' &&
      data_directory[data_directory.size() - 1] != '\\') {
    data_directory += "/";
  }
  const std::string path = data_directory + "mercury.db";
  if (sqlite3_open_v2(path.c_str(), &db_,
                      SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE,
                      nullptr) != SQLITE_OK) {
    return;
  }
  if (!ExecSql(db_, kSchemaSql)) {
    return;
  }
  initialized_ = true;
}

bool Database::GetSetting(const std::string& key, std::string& value) const {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "SELECT value FROM settings WHERE key=?1",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  bool found = false;
  if (sqlite3_bind_text(stmt, 1, key.c_str(), -1,
                        SQLITE_TRANSIENT) == SQLITE_OK &&
      sqlite3_step(stmt) == SQLITE_ROW) {
    value = ColumnText(stmt, 0);
    found = true;
  }
  sqlite3_finalize(stmt);
  return found;
}

void Database::SetSetting(const std::string& key,
                          const std::string& value) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "INSERT OR REPLACE INTO settings(key,value) "
                         "VALUES(?1,?2)",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return;
  }
  sqlite3_bind_text(stmt, 1, key.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, value.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_step(stmt);
  sqlite3_finalize(stmt);
}

bool Database::DeleteSetting(const std::string& key) const {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "DELETE FROM settings WHERE key=?1", -1,
                         &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  sqlite3_bind_text(stmt, 1, key.c_str(), -1, SQLITE_TRANSIENT);
  const int rc = sqlite3_step(stmt);
  sqlite3_finalize(stmt);
  return rc == SQLITE_OK;
}

std::vector<TabRecord> Database::LoadTabs() const {
  std::vector<TabRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT id,url,title,group_id,private_mode "
                         "FROM tabs ORDER BY id",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    TabRecord record;
    record.id = sqlite3_column_int(stmt, 0);
    record.url = ColumnText(stmt, 1);
    record.title = ColumnText(stmt, 2);
    record.group_id = ColumnText(stmt, 3);
    record.private_mode = sqlite3_column_int(stmt, 4) != 0;
    result.push_back(record);
  }
  sqlite3_finalize(stmt);
  return result;
}

void Database::SaveTabs(const std::vector<TabRecord>& tabs) {
  if (!ExecSql(db_, "BEGIN IMMEDIATE")) {
    return;
  }
  ExecSql(db_, "DELETE FROM tabs");
  Statement insert(db_,
                   "INSERT INTO tabs(id,url,title,group_id,private_mode) "
                   "VALUES(?1,?2,?3,?4,?5)");
  if (!insert.ok()) {
    ExecSql(db_, "ROLLBACK");
    return;
  }
  sqlite3_stmt* stmt = insert.get();
  for (const TabRecord& tab : tabs) {
    if (!BindInt(stmt, 1, tab.id) || !BindText(stmt, 2, tab.url) ||
        !BindText(stmt, 3, tab.title) || !BindText(stmt, 4, tab.group_id) ||
        !BindInt(stmt, 5, tab.private_mode ? 1 : 0)) {
      continue;
    }
    const int rc = sqlite3_step(stmt);
    sqlite3_reset(stmt);
    sqlite3_clear_bindings(stmt);
    if (rc != SQLITE_DONE) {
      continue;
    }
  }
  ExecSql(db_, "COMMIT");
}

void Database::DeleteTab(int id) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "DELETE FROM tabs WHERE id=?1", -1,
                         &stmt, nullptr) != SQLITE_OK) {
    return;
  }
  sqlite3_bind_int64(stmt, 1, static_cast<int64_t>(id));
  sqlite3_step(stmt);
  sqlite3_finalize(stmt);
}

bool Database::TabExists(int id) const {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "SELECT 1 FROM tabs WHERE id=?1 LIMIT 1",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  sqlite3_bind_int64(stmt, 1, static_cast<int64_t>(id));
  const int rc = sqlite3_step(stmt);
  sqlite3_finalize(stmt);
  return rc == SQLITE_ROW;
}

std::vector<GroupRecord> Database::LoadGroups() const {
  std::vector<GroupRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT id,name,color,collapsed FROM groups "
                         "ORDER BY id",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    GroupRecord group;
    group.id = ColumnText(stmt, 0);
    group.name = ColumnText(stmt, 1);
    group.color = static_cast<unsigned int>(sqlite3_column_int64(stmt, 2));
    group.collapsed = sqlite3_column_int(stmt, 3) != 0;
    result.push_back(group);
  }
  sqlite3_finalize(stmt);
  return result;
}

void Database::SaveGroups(const std::vector<GroupRecord>& groups) {
  if (!ExecSql(db_, "BEGIN IMMEDIATE")) {
    return;
  }
  ExecSql(db_, "DELETE FROM groups");
  Statement insert(db_,
                   "INSERT INTO groups(id,name,color,collapsed) "
                   "VALUES(?1,?2,?3,?4)");
  if (!insert.ok()) {
    ExecSql(db_, "ROLLBACK");
    return;
  }
  sqlite3_stmt* stmt = insert.get();
  for (const GroupRecord& group : groups) {
    if (!BindText(stmt, 1, group.id) || !BindText(stmt, 2, group.name) ||
        !BindInt(stmt, 3, static_cast<int64_t>(group.color)) ||
        !BindInt(stmt, 4, group.collapsed ? 1 : 0)) {
      continue;
    }
    const int rc = sqlite3_step(stmt);
    sqlite3_reset(stmt);
    sqlite3_clear_bindings(stmt);
    if (rc != SQLITE_DONE) {
      continue;
    }
  }
  ExecSql(db_, "COMMIT");
}

std::vector<HistoryRecord> Database::LoadHistory() const {
  std::vector<HistoryRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT time,url,title FROM history_entries "
                         "ORDER BY id",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    HistoryRecord record;
    record.time = sqlite3_column_int64(stmt, 0);
    record.url = ColumnText(stmt, 1);
    record.title = ColumnText(stmt, 2);
    result.push_back(record);
  }
  sqlite3_finalize(stmt);
  return result;
}

void Database::SaveHistory(const std::vector<HistoryRecord>& entries) {
  if (!ExecSql(db_, "BEGIN IMMEDIATE")) {
    return;
  }
  ExecSql(db_, "DELETE FROM history_entries");
  Statement insert(db_,
                   "INSERT INTO history_entries(time,url,title) "
                   "VALUES(?1,?2,?3)");
  if (!insert.ok()) {
    ExecSql(db_, "ROLLBACK");
    return;
  }
  sqlite3_stmt* stmt = insert.get();
  for (const HistoryRecord& entry : entries) {
    if (!BindInt(stmt, 1, entry.time) || !BindText(stmt, 2, entry.url) ||
        !BindText(stmt, 3, entry.title)) {
      continue;
    }
    const int rc = sqlite3_step(stmt);
    sqlite3_reset(stmt);
    sqlite3_clear_bindings(stmt);
    if (rc != SQLITE_DONE) {
      continue;
    }
  }
  ExecSql(db_, "COMMIT");
}

std::vector<RuleRecord> Database::LoadRules() const {
  std::vector<RuleRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT action,domain,path FROM history_rules "
                         "ORDER BY id",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    RuleRecord rule;
    rule.action = ColumnText(stmt, 0);
    rule.domain = ColumnText(stmt, 1);
    rule.path = ColumnText(stmt, 2);
    result.push_back(rule);
  }
  sqlite3_finalize(stmt);
  return result;
}

void Database::SaveRules(const std::vector<RuleRecord>& rules) {
  if (!ExecSql(db_, "BEGIN IMMEDIATE")) {
    return;
  }
  ExecSql(db_, "DELETE FROM history_rules");
  Statement insert(db_,
                   "INSERT INTO history_rules(action,domain,path) "
                   "VALUES(?1,?2,?3)");
  if (!insert.ok()) {
    ExecSql(db_, "ROLLBACK");
    return;
  }
  sqlite3_stmt* stmt = insert.get();
  for (const RuleRecord& rule : rules) {
    if (!BindText(stmt, 1, rule.action) || !BindText(stmt, 2, rule.domain) ||
        !BindText(stmt, 3, rule.path)) {
      continue;
    }
    const int rc = sqlite3_step(stmt);
    sqlite3_reset(stmt);
    sqlite3_clear_bindings(stmt);
    if (rc != SQLITE_DONE) {
      continue;
    }
  }
  ExecSql(db_, "COMMIT");
}

bool Database::GetStateInt(const std::string& key, int64_t& value) const {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT value FROM history_state WHERE key=?1",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  bool found = false;
  if (sqlite3_bind_text(stmt, 1, key.c_str(), -1,
                        SQLITE_TRANSIENT) == SQLITE_OK &&
      sqlite3_step(stmt) == SQLITE_ROW) {
    value = sqlite3_column_int64(stmt, 0);
    found = true;
  }
  sqlite3_finalize(stmt);
  return found;
}

void Database::SetStateInt(const std::string& key, int64_t value) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "INSERT OR REPLACE INTO history_state(key,value) "
                         "VALUES(?1,?2)",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return;
  }
  sqlite3_bind_text(stmt, 1, key.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(stmt, 2, value);
  sqlite3_step(stmt);
  sqlite3_finalize(stmt);
}

std::vector<PermissionRecord> Database::LoadPermissions() const {
  std::vector<PermissionRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT origin,permission,allowed FROM permissions "
                         "ORDER BY origin, permission",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    PermissionRecord record;
    record.origin = ColumnText(stmt, 0);
    record.permission = ColumnText(stmt, 1);
    record.allowed = sqlite3_column_int(stmt, 2) != 0;
    result.push_back(record);
  }
  sqlite3_finalize(stmt);
  return result;
}

void Database::SetPermission(const std::string& origin,
                             const std::string& permission, bool allowed) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "INSERT OR REPLACE INTO permissions(origin,permission,"
                         "allowed) VALUES(?1,?2,?3)",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return;
  }
  sqlite3_bind_text(stmt, 1, origin.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, permission.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int(stmt, 3, allowed ? 1 : 0);
  sqlite3_step(stmt);
  sqlite3_finalize(stmt);
}

bool Database::PermissionAllowed(const std::string& origin,
                                const std::string& permission) const {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT allowed FROM permissions "
                         "WHERE origin=?1 AND permission=?2",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  bool allowed = false;
  if (sqlite3_bind_text(stmt, 1, origin.c_str(), -1,
                        SQLITE_TRANSIENT) == SQLITE_OK &&
      sqlite3_bind_text(stmt, 2, permission.c_str(), -1,
                        SQLITE_TRANSIENT) == SQLITE_OK &&
      sqlite3_step(stmt) == SQLITE_ROW) {
    allowed = sqlite3_column_int(stmt, 0) != 0;
  }
  sqlite3_finalize(stmt);
  return allowed;
}

std::vector<BookmarkRecord> Database::LoadBookmarks() const {
  std::vector<BookmarkRecord> result;
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "SELECT id,title,url,created FROM bookmarks "
                         "ORDER BY created DESC, id DESC",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return result;
  }
  while (sqlite3_step(stmt) == SQLITE_ROW) {
    BookmarkRecord record;
    record.id = sqlite3_column_int64(stmt, 0);
    record.title = ColumnText(stmt, 1);
    record.url = ColumnText(stmt, 2);
    record.created = sqlite3_column_int64(stmt, 3);
    result.push_back(record);
  }
  sqlite3_finalize(stmt);
  return result;
}

bool Database::AddBookmark(const std::string& title, const std::string& url) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_,
                         "INSERT OR REPLACE INTO bookmarks(title,url,created) "
                         "VALUES(?1,?2,CAST(strftime('%s','now') AS INTEGER))",
                         -1, &stmt, nullptr) != SQLITE_OK) {
    return false;
  }
  sqlite3_bind_text(stmt, 1, title.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, url.c_str(), -1, SQLITE_TRANSIENT);
  const int rc = sqlite3_step(stmt);
  sqlite3_finalize(stmt);
  return rc == SQLITE_DONE;
}

bool Database::DeleteBookmark(int64_t id) {
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "DELETE FROM bookmarks WHERE id=?1", -1, &stmt,
                         nullptr) != SQLITE_OK) {
    return false;
  }
  sqlite3_bind_int64(stmt, 1, id);
  const int rc = sqlite3_step(stmt);
  sqlite3_finalize(stmt);
  return rc == SQLITE_DONE;
}

}  // namespace storage
}  // namespace mercury
