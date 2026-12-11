// MERCURY — History service: recording, pause, auto-delete and rules.
// All methods must be called on the browser UI thread.
#ifndef MERCURY_HISTORY_HISTORY_SERVICE_H_
#define MERCURY_HISTORY_HISTORY_SERVICE_H_

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

#include "src/history/history_rules.h"

namespace mercury {
namespace history {

struct Entry {
  int64_t time = 0;
  std::string url;
  std::string title;
};

class HistoryService {
 public:
  using ChangedCallback = std::function<void()>;

  static HistoryService& Instance();

  // Loads history, rules and pause state from the SQLite database
  // (data_directory); legacy text files are imported on first run.
  void Initialize(const std::string& data_directory);

  // Applies rules/pause state. Never touches cookies or login state.
  void RecordNavigation(const std::string& url, const std::string& title);

  bool IsRecording();
  bool IsPaused() const { return paused_; }
  bool IsTemporarilyPaused() const;
  int TemporaryRemainingMinutes() const;

  void Pause();
  void Resume();
  // Starts (or extends) a temporary pause; toggles off if already temporary.
  void ToggleTemporaryPause(int minutes);

  void AddRule(RuleAction action, const std::string& domain,
               const std::string& path);
  bool RemoveRule(std::size_t index);
  const RuleSet& rules() const { return rules_; }

  std::vector<Entry> Recent(int limit) const;
  std::size_t entry_count() const { return entries_.size(); }
  int blocked_count() const { return blocked_count_; }

  void ClearAll();
  void ClearDomain(const std::string& domain);

  void SetOnChanged(ChangedCallback callback) {
    changed_ = std::move(callback);
  }

 private:
  HistoryService() = default;

  void Load();
  void SaveEntries();
  void SaveRules();
  void SaveState();
  void PurgeAutoDelete();
  void Notify();

  std::string data_dir_;
  std::vector<Entry> entries_;
  RuleSet rules_;
  bool paused_ = false;
  int64_t temp_until_ = 0;
  int blocked_count_ = 0;
  bool initialized_ = false;
  ChangedCallback changed_;
};

}  // namespace history
}  // namespace mercury

#endif  // MERCURY_HISTORY_HISTORY_SERVICE_H_
