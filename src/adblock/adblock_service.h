// MERCURY — Built-in ad/tracker blocking service (Milestone 5).
// Browser-side; called on CEF's IO thread, stats exposed to UI via callbacks.
#ifndef MERCURY_ADBLOCK_ADBLOCK_SERVICE_H_
#define MERCURY_ADBLOCK_ADBLOCK_SERVICE_H_

#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <vector>

namespace mercury {
namespace adblock {

enum class Category { kAd, kTracker, kMalicious };

struct Decision {
  bool blocked = false;
  Category category = Category::kAd;
  std::string rule;
};

struct Stats {
  int ads = 0;
  int trackers = 0;
  int malicious = 0;
  int total() const { return ads + trackers + malicious; }
};

class AdBlockService {
 public:
  using StatsCallback = std::function<void(const Stats&)>;

  static AdBlockService& Instance();

  // Loads built-in rules plus optional filter/exception/malicious files.
  void Initialize(const std::string& data_directory);

  // Called on the CEF IO thread for every resource request.
  Decision ShouldBlock(const std::string& url,
                       const std::string& initiator,
                       const std::string& page_url);

  Stats stats() const;
  std::map<std::string, int> top_blocked_domains(int limit) const;

  // Cosmetic selectors (from `domain##selector` rules) for injection.
  std::vector<std::string> CosmeticSelectors(const std::string& page_url) const;

  void SetOnStatsChanged(StatsCallback callback);

 private:
  AdBlockService() = default;

  struct NetworkRule {
    std::string pattern;
    bool exception = false;
    bool domain_anchor = false;  // ABP `||domain^` form
    Category category = Category::kTracker;
  };
  struct CosmeticRule {
    std::string domain;
    std::string selector;
  };

  void LoadFiles(const std::string& dir);
  void AddDefaultRules();
  void AddRuleLine(const std::string& line);
  bool IsException(const std::string& host) const;
  static std::string HostOf(const std::string& url);
  static std::string RegistrableDomain(const std::string& host);
  void Record(const Decision& decision, const std::string& url);

  mutable std::mutex mutex_;
  std::vector<NetworkRule> network_rules_;
  std::vector<CosmeticRule> cosmetic_rules_;
  std::vector<std::string> malicious_domains_;
  std::map<std::string, bool> site_exceptions_;
  std::map<std::string, int> blocked_by_domain_;
  Stats stats_;
  StatsCallback on_stats_changed_;
};

}  // namespace adblock
}  // namespace mercury

#endif  // MERCURY_ADBLOCK_ADBLOCK_SERVICE_H_
