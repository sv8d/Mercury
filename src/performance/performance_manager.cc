// MERCURY — Performance policy implementation.
#include "src/performance/performance_manager.h"

#include <fstream>
#include <sstream>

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
  const std::string path =
      (data_directory.empty() ? "" : data_directory + "/") + "performance.txt";
  std::ifstream in(path);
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
    if (key == "tab_suspension") {
      tab_suspension_ =
          value == "on" || value == "1" || value == "true";
    } else if (key == "suspend_after_seconds") {
      suspend_after_seconds_ = std::stoi(value);
    } else if (key == "max_live_tabs") {
      max_live_tabs_ = std::stoi(value);
    }
  }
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
