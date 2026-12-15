// MERCURY — Performance policy implementation.
#include "src/performance/performance_manager.h"

#include <cstdlib>
#include <fstream>
#include <map>
#include <sstream>

#include "src/storage/database.h"

namespace mercury {
namespace performance {

namespace {

std::string Trim(const std::string& s) {
  size_t a = s.find_first_not_of(" \t\r\n");
  if (a == std::string::npos) {
    return std::string();
  }
  size_t b = s.find_last_not_of(" \t\r\n");
  return s.substr(a, b - a + 1);
}

bool IsOn(const std::string& value) {
  return value == "on" || value == "1" || value == "true" ||
         value == "enabled";
}

std::map<std::string, std::string> ParseLegacyConfig(
    const std::string& path) {
  std::map<std::string, std::string> result;
  std::ifstream in(path);
  if (!in.good()) {
    return result;
  }
  std::string line;
  while (std::getline(in, line)) {
    line = Trim(line);
    if (line.empty() || line[0] == '#') {
      continue;
    }
    std::istringstream ss(line);
    std::string key;
    std::string value;
    ss >> key >> value;
    if (!key.empty()) {
      result[key] = value;
    }
  }
  return result;
}

}  // namespace

PerformanceManager& PerformanceManager::Instance() {
  static PerformanceManager instance;
  return instance;
}

void PerformanceManager::Initialize(const std::string& data_directory) {
  if (initialized_) {
    return;
  }
  initialized_ = true;
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  db.EnsureInitialized(data_directory);

  // The database holds the settings; the legacy performance.txt is used
  // as a fallback for keys the database does not provide.
  std::map<std::string, std::string> legacy;
  legacy = ParseLegacyConfig((data_directory.empty() ? "" : data_directory + "/") +
                             "performance.txt");

  auto read = [&db, &legacy](const std::string& key,
                              const std::string& fallback) -> std::string {
    std::string value;
    if (db.GetSetting(key, value) && !value.empty()) {
      return value;
    }
    std::map<std::string, std::string>::const_iterator it = legacy.find(key);
    if (it != legacy.end()) {
      return it->second;
    }
    return fallback;
  };

  tab_suspension_ = IsOn(read("tab_suspension", "on"));
  suspend_after_seconds_ = std::atoi(read("suspend_after_seconds", "60").c_str());
  max_live_tabs_ = std::atoi(read("max_live_tabs", "4").c_str());

  // Persist the effective policy so later runs load it from the database.
  db.SetSetting("tab_suspension", tab_suspension_ ? "on" : "off");
  db.SetSetting("suspend_after_seconds", std::to_string(suspend_after_seconds_));
  db.SetSetting("max_live_tabs", std::to_string(max_live_tabs_));
}

void PerformanceManager::SetTabSuspension(bool enabled) {
  tab_suspension_ = enabled;
  mercury::storage::Database::Instance().SetSetting(
      "tab_suspension", enabled ? "on" : "off");
}

bool PerformanceManager::ShouldSuspend(int64_t hidden_since, int64_t now,
                                       int live_tabs) const {
  if (!tab_suspension_) {
    return false;
  }
  if (live_tabs > max_live_tabs_) {
    return true;
  }
  return now - hidden_since >= suspend_after_seconds_;
}

}  // namespace performance
}  // namespace mercury
