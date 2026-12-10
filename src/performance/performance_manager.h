// MERCURY — Performance policy: tab suspension and live-tab limits.
// Config: performance.txt (tab_suspension, suspend_after_seconds, max_live_tabs).
#ifndef MERCURY_PERFORMANCE_PERFORMANCE_MANAGER_H_
#define MERCURY_PERFORMANCE_PERFORMANCE_MANAGER_H_

#include <cstdint>
#include <string>

namespace mercury {
namespace performance {

class PerformanceManager {
 public:
  static PerformanceManager& Instance();

  void Initialize(const std::string& data_directory);

  bool tab_suspension() const { return tab_suspension_; }
  int suspend_after_seconds() const { return suspend_after_seconds_; }
  int max_live_tabs() const { return max_live_tabs_; }

  // True when a hidden tab should be suspended: either past the idle
  // threshold or beyond the live-tab budget.
  bool ShouldSuspend(int64_t hidden_since, int64_t now, int live_tabs) const;

 private:
  PerformanceManager() = default;

  bool initialized_ = false;
  bool tab_suspension_ = true;
  int suspend_after_seconds_ = 60;
  int max_live_tabs_ = 4;
};

}  // namespace performance
}  // namespace mercury

#endif  // MERCURY_PERFORMANCE_PERFORMANCE_MANAGER_H_
