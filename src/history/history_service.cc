// MERCURY — History service implementation.
#include "src/history/history_service.h"

#include <algorithm>
#include <ctime>
#include <fstream>
#include <sstream>

namespace mercury {
namespace history {

namespace {

constexpr std::size_t kMaxEntries = 20000;
const char kFieldSep = '\t';

std::string Sanitize(std::string value) {
  for (char& c : value) {
    if (c == kFieldSep || c == '\n' || c == '\r') {
      c = ' ';
    }
  }
  return value;
}

std::vector<std::string> Split(const std::string& line) {
  std::vector<std::string> parts;
  std::stringstream ss(line);
  std::string item;
  while (std::getline(ss, item, kFieldSep)) {
    parts.push_back(item);
  }
  return parts;
}

int64_t Now() {
  return static_cast<int64_t>(std::time(nullptr));
}

}  // namespace

HistoryService& HistoryService::Instance() {
  static HistoryService instance;
  return instance;
}

void HistoryService::Initialize(const std::string& data_directory) {
  data_dir_ = data_directory;
  Load();
  PurgeAutoDelete();
  initialized_ = true;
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
  if (data_dir_.empty()) {
    return;
  }
  const std::string prefix = data_dir_ + "/";

  std::ifstream history(prefix + "history.txt");
  std::string line;
  while (std::getline(history, line)) {
    const std::vector<std::string> parts = Split(line);
    if (parts.size() >= 2) {
      Entry entry;
      entry.time = std::stoll(parts[0]);
      entry.url = parts[1];
      entry.title = parts.size() >= 3 ? parts[2] : parts[1];
      entries_.push_back(entry);
    }
  }

  std::vector<Rule> rules;
  std::ifstream rule_file(prefix + "history_rules.txt");
  while (std::getline(rule_file, line)) {
    const std::vector<std::string> parts = Split(line);
    if (parts.size() >= 2) {
      Rule rule;
      rule.action = parts[0] == "autodelete" ? RuleAction::kAutoDelete
                                            : RuleAction::kBlockRecord;
      rule.domain = parts[1];
      rule.path = parts.size() >= 3 ? parts[2] : std::string();
      rules.push_back(rule);
    }
  }
  rules_.ReplaceAll(rules);

  std::ifstream state(prefix + "history_state.txt");
  while (std::getline(state, line)) {
    const std::vector<std::string> parts = Split(line);
    if (parts.size() < 2) {
      continue;
    }
    if (parts[0] == "paused") {
      paused_ = parts[1] == "1";
    } else if (parts[0] == "temp_until") {
      temp_until_ = std::stoll(parts[1]);
    } else if (parts[0] == "blocked") {
      blocked_count_ = std::stoi(parts[1]);
    }
  }
}

void HistoryService::SaveEntries() {
  if (data_dir_.empty()) {
    return;
  }
  std::ofstream out(data_dir_ + "/history.txt", std::ios::trunc);
  for (const Entry& entry : entries_) {
    out << entry.time << kFieldSep << Sanitize(entry.url) << kFieldSep
        << Sanitize(entry.title) << '\n';
  }
}

void HistoryService::SaveRules() {
  if (data_dir_.empty()) {
    return;
  }
  std::ofstream out(data_dir_ + "/history_rules.txt", std::ios::trunc);
  for (const Rule& rule : rules_.rules()) {
    out << RuleSet::ActionName(rule.action) << kFieldSep
        << Sanitize(rule.domain) << kFieldSep << Sanitize(rule.path) << '\n';
  }
}

void HistoryService::SaveState() {
  if (data_dir_.empty()) {
    return;
  }
  std::ofstream out(data_dir_ + "/history_state.txt", std::ios::trunc);
  out << "paused" << kFieldSep << (paused_ ? 1 : 0) << '\n';
  out << "temp_until" << kFieldSep << temp_until_ << '\n';
  out << "blocked" << kFieldSep << blocked_count_ << '\n';
}

void HistoryService::Notify() {
  if (changed_) {
    changed_();
  }
}

}  // namespace history
}  // namespace mercury
