// MERCURY — History service implementation.
#include "src/history/history_service.h"

#include <algorithm>
#include <cstdlib>
#include <ctime>
#include <fstream>
#include <sstream>

#include "src/storage/database.h"

namespace mercury {
namespace history {

namespace {

constexpr std::size_t kMaxEntries = 20000;

std::vector<std::string> SplitTabs(const std::string& line) {
  std::vector<std::string> parts;
  std::stringstream ss(line);
  std::string item;
  while (std::getline(ss, item, '\t')) {
    parts.push_back(item);
  }
  return parts;
}

int64_t Now() {
  return static_cast<int64_t>(std::time(nullptr));
}

// Parses the legacy history.txt format: "time\turl\ttitle".
bool ImportLegacyHistoryFile(const std::string& path,
                             std::vector<Entry>& entries) {
  std::ifstream in(path);
  if (!in.good()) {
    return false;
  }
  std::string line;
  while (std::getline(in, line)) {
    if (line.empty()) {
      continue;
    }
    std::vector<std::string> parts = SplitTabs(line);
    if (parts.size() < 2) {
      continue;
    }
    Entry entry;
    entry.time = std::stoll(parts[0]);
    entry.url = parts[1];
    entry.title = parts.size() >= 3 ? parts[2] : parts[1];
    entries.push_back(entry);
  }
  return true;
}

// Parses the legacy history_rules.txt format: "action\tdomain\tpath".
bool ImportLegacyRulesFile(const std::string& path,
                           std::vector<Rule>& rules) {
  std::ifstream in(path);
  if (!in.good()) {
    return false;
  }
  std::string line;
  while (std::getline(in, line)) {
    if (line.empty()) {
      continue;
    }
    std::vector<std::string> parts = SplitTabs(line);
    if (parts.size() < 2) {
      continue;
    }
    Rule rule;
    rule.action =
        parts[0] == "autodelete" ? RuleAction::kAutoDelete
                                  : RuleAction::kBlockRecord;
    rule.domain = parts[1];
    rule.path = parts.size() >= 3 ? parts[2] : std::string();
    rules.push_back(rule);
  }
  return true;
}

// Parses the legacy history_state.txt format: "key\tvalue".
bool ImportLegacyStateFile(const std::string& path,
                           std::vector<std::pair<std::string, int64_t>>& state) {
  std::ifstream in(path);
  if (!in.good()) {
    return false;
  }
  std::string line;
  while (std::getline(in, line)) {
    if (line.empty()) {
      continue;
    }
    std::vector<std::string> parts = SplitTabs(line);
    if (parts.size() < 2) {
      continue;
    }
    const char* begin = parts[1].c_str();
    char* end = nullptr;
    const long parsed = std::strtol(begin, &end, 10);
    if (end == begin || *end != '\0') {
      continue;
    }
    state.push_back({parts[0], static_cast<int64_t>(parsed)});
  }
  return true;
}

}  // namespace

HistoryService& HistoryService::Instance() {
  static HistoryService instance;
  return instance;
}

void HistoryService::Initialize(const std::string& data_directory) {
  if (initialized_) {
    return;
  }
  initialized_ = true;
  data_dir_ = data_directory;
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  db.EnsureInitialized(data_directory);

  // One-time migration from the legacy text files, when the database has
  // not been populated yet.
  if (db.LoadHistory().empty()) {
    std::vector<Entry> entries;
    if (ImportLegacyHistoryFile(data_dir_ + "/history.txt", entries)) {
      std::vector<mercury::storage::HistoryRecord> records;
      for (const Entry& entry : entries) {
        mercury::storage::HistoryRecord record;
        record.time = entry.time;
        record.url = entry.url;
        record.title = entry.title;
        records.push_back(record);
      }
      db.SaveHistory(records);
    }
  }
  if (db.LoadRules().empty()) {
    std::vector<Rule> rules;
    if (ImportLegacyRulesFile(data_dir_ + "/history_rules.txt", rules)) {
      std::vector<mercury::storage::RuleRecord> records;
      for (const Rule& rule : rules) {
        mercury::storage::RuleRecord record;
        record.action = RuleSet::ActionName(rule.action);
        record.domain = rule.domain;
        record.path = rule.path;
        records.push_back(record);
      }
      db.SaveRules(records);
    }
  }
  // History state migrates from history_state.txt when present.
  {
    std::vector<std::pair<std::string, int64_t>> state;
    if (ImportLegacyStateFile(data_dir_ + "/history_state.txt", state)) {
      for (const auto& item : state) {
        db.SetStateInt(item.first, item.second);
      }
    }
  }

  Load();
  PurgeAutoDelete();
}

bool HistoryService::IsTemporarilyPaused() const {
  return temp_until_ > Now();
}

int HistoryService::TemporaryRemainingMinutes() const {
  const int64_t remaining = temp_until_ - Now();
  if (remaining <= 0) {
    return 0;
  }
  return static_cast<int>((remaining + 59) / 60);
}

bool HistoryService::IsRecording() {
  return !paused_ && !IsTemporarilyPaused();
}

void HistoryService::Pause() {
  paused_ = true;
  SaveState();
  Notify();
}

void HistoryService::Resume() {
  paused_ = false;
  temp_until_ = 0;
  SaveState();
  Notify();
}

void HistoryService::ToggleTemporaryPause(int minutes) {
  if (IsTemporarilyPaused()) {
    temp_until_ = 0;
  } else {
    temp_until_ = Now() + static_cast<int64_t>(minutes) * 60;
  }
  SaveState();
  Notify();
}

void HistoryService::RecordNavigation(const std::string& url,
                                      const std::string& title) {
  if (url.empty() || url.rfind("file://", 0) == 0) {
    return;
  }

  // Auto-delete rules remove matching history on every visit.
  if (rules_.MatchesAutoDelete(url)) {
    const std::string host = HostOf(url);
    entries_.erase(
        std::remove_if(entries_.begin(), entries_.end(),
                       [&](const Entry& entry) {
                         return rules_.MatchesAutoDelete(entry.url) ||
                                MatchesDomain(host, HostOf(entry.url));
                       }),
        entries_.end());
    SaveEntries();
    Notify();
    return;
  }

  if (!IsRecording() || !rules_.ShouldRecord(url)) {
    ++blocked_count_;
    SaveState();
    Notify();
    return;
  }

  Entry entry;
  entry.time = Now();
  entry.url = url;
  entry.title = title;
  if (!entries_.empty() && entries_.back().url == url) {
    entries_.back() = entry;  // refresh title/time instead of duplicating
  } else {
    entries_.push_back(entry);
  }
  if (entries_.size() > kMaxEntries) {
    entries_.erase(entries_.begin(),
                   entries_.begin() +
                       static_cast<std::ptrdiff_t>(entries_.size() -
                                                   kMaxEntries));
  }
  SaveEntries();
  Notify();
}

void HistoryService::AddRule(RuleAction action, const std::string& domain,
                             const std::string& path) {
  if (domain.empty()) {
    return;
  }
  rules_.Add({action, domain, path});
  if (action == RuleAction::kAutoDelete) {
    PurgeAutoDelete();
  }
  SaveRules();
  Notify();
}

bool HistoryService::RemoveRule(std::size_t index) {
  if (!rules_.Remove(index)) {
    return false;
  }
  SaveRules();
  Notify();
  return true;
}

std::vector<Entry> HistoryService::Recent(int limit) const {
  std::vector<Entry> result;
  for (auto it = entries_.rbegin();
       it != entries_.rend() && static_cast<int>(result.size()) < limit;
       ++it) {
    result.push_back(*it);
  }
  return result;
}

void HistoryService::ClearAll() {
  entries_.clear();
  SaveEntries();
  Notify();
}

void HistoryService::ClearDomain(const std::string& domain) {
  entries_.erase(std::remove_if(entries_.begin(), entries_.end(),
                                [&](const Entry& entry) {
                                  return MatchesDomain(domain,
                                                       HostOf(entry.url));
                                }),
                 entries_.end());
  SaveEntries();
  Notify();
}

void HistoryService::PurgeAutoDelete() {
  entries_.erase(std::remove_if(entries_.begin(), entries_.end(),
                                [&](const Entry& entry) {
                                  return rules_.MatchesAutoDelete(entry.url);
                                }),
                 entries_.end());
  SaveEntries();
}

void HistoryService::Load() {
  const mercury::storage::Database& db = mercury::storage::Database::Instance();
  for (const mercury::storage::HistoryRecord& record : db.LoadHistory()) {
    Entry entry;
    entry.time = record.time;
    entry.url = record.url;
    entry.title = record.title;
    entries_.push_back(entry);
  }
  std::vector<Rule> rules;
  for (const mercury::storage::RuleRecord& record : db.LoadRules()) {
    Rule rule;
    rule.action =
        record.action == "autodelete" ? RuleAction::kAutoDelete
                                       : RuleAction::kBlockRecord;
    rule.domain = record.domain;
    rule.path = record.path;
    rules.push_back(rule);
  }
  rules_.ReplaceAll(rules);
  int64_t value = 0;
  if (db.GetStateInt("paused", value)) {
    paused_ = value != 0;
  }
  if (db.GetStateInt("temp_until", value)) {
    temp_until_ = value;
  }
  if (db.GetStateInt("blocked", value)) {
    blocked_count_ = static_cast<int>(value);
  }
  // Persist the loaded state (also creates the state rows).
  SaveState();
}

void HistoryService::SaveEntries() {
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  std::vector<mercury::storage::HistoryRecord> records;
  records.reserve(entries_.size());
  for (const Entry& entry : entries_) {
    mercury::storage::HistoryRecord record;
    record.time = entry.time;
    record.url = entry.url;
    record.title = entry.title;
    records.push_back(record);
  }
  db.SaveHistory(records);
}

void HistoryService::SaveRules() {
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  std::vector<mercury::storage::RuleRecord> records;
  records.reserve(rules_.rules().size());
  for (const Rule& rule : rules_.rules()) {
    mercury::storage::RuleRecord record;
    record.action = RuleSet::ActionName(rule.action);
    record.domain = rule.domain;
    record.path = rule.path;
    records.push_back(record);
  }
  db.SaveRules(records);
}

void HistoryService::SaveState() {
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  db.SetStateInt("paused", paused_ ? 1 : 0);
  db.SetStateInt("temp_until", temp_until_);
  db.SetStateInt("blocked", static_cast<int64_t>(blocked_count_));
}

void HistoryService::Notify() {
  if (changed_) {
    changed_();
  }
}

}  // namespace history
}  // namespace mercury
