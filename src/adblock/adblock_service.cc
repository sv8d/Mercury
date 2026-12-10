// MERCURY — Built-in ad/tracker blocking service.
#include "src/adblock/adblock_service.h"

#include <algorithm>
#include <fstream>
#include <sstream>

#include "include/cef_task.h"

namespace mercury {
namespace adblock {

namespace {

std::string Trim(const std::string& s) {
  size_t a = s.find_first_not_of(" \t\r\n");
  if (a == std::string::npos) {
    return std::string();
  }
  size_t b = s.find_last_not_of(" \t\r\n");
  return s.substr(a, b - a + 1);
}

class StatsChangedTask : public CefTask {
 public:
  StatsChangedTask(Stats stats, AdBlockService::StatsCallback callback)
      : stats_(stats), callback_(std::move(callback)) {}

  void Execute() override {
    if (callback_) {
      callback_(stats_);
    }
  }

 private:
  Stats stats_;
  AdBlockService::StatsCallback callback_;

  IMPLEMENT_REFCOUNTING(StatsChangedTask);
};

}  // namespace

AdBlockService& AdBlockService::Instance() {
  static AdBlockService instance;
  return instance;
}

void AdBlockService::Initialize(const std::string& data_directory) {
  std::lock_guard<std::mutex> lock(mutex_);
  AddDefaultRules();
  LoadFiles(data_directory);
}

void AdBlockService::AddDefaultRules() {
  const std::vector<std::pair<std::string, Category>> kAdRules = {
      {"doubleclick.net", Category::kAd},
      {"googlesyndication.com", Category::kAd},
      {"googleadservices.com", Category::kAd},
      {"adservice.google.com", Category::kAd},
      {"amazon-adsystem.com", Category::kAd},
      {"adsrvr.org", Category::kAd},
      {"criteo.com", Category::kAd},
      {"taboola.com", Category::kAd},
      {"outbrain.com", Category::kAd},
      {"pubmatic.com", Category::kAd},
      {"rubiconproject.com", Category::kAd},
      {"openx.net", Category::kAd},
      {"casalemedia.com", Category::kAd},
      {"adnxs.com", Category::kAd},
      {"moatads.com", Category::kAd},
  };
  const std::vector<std::string> kTrackerRules = {
      "google-analytics.com", "analytics.google.com", "googletagmanager.com",
      "scorecardresearch.com", "quantserve.com",       "hotjar.com",
      "segment.io",           "doubleverify.com",      "ads-twitter.com",
      "connect.facebook.net",
  };

  for (const auto& entry : kAdRules) {
    network_rules_.push_back({entry.first, false, true, entry.second});
  }
  for (const std::string& domain : kTrackerRules) {
    network_rules_.push_back({domain, false, true, Category::kTracker});
  }
}

void AdBlockService::AddRuleLine(const std::string& raw) {
  std::string line = Trim(raw);
  if (line.empty() || line[0] == '#') {
    return;
  }

  size_t cosmetic = line.find("##");
  if (cosmetic != std::string::npos) {
    CosmeticRule rule;
    rule.domain = Trim(line.substr(0, cosmetic));
    rule.selector = Trim(line.substr(cosmetic + 2));
    if (!rule.selector.empty()) {
      cosmetic_rules_.push_back(rule);
    }
    return;
  }

  NetworkRule rule;
  if (line.rfind("@@", 0) == 0) {
    rule.exception = true;
    line = line.substr(2);
  }
  if (line.rfind("||", 0) == 0) {
    rule.domain_anchor = true;
    line = line.substr(2);
    if (!line.empty() && line.back() == '^') {
      line.pop_back();
    }
  }
  rule.pattern = line;
  if (!rule.pattern.empty()) {
    network_rules_.push_back(rule);
  }
}

void AdBlockService::LoadFiles(const std::string& dir) {
  const std::string prefix = dir.empty() ? std::string() : dir + "/";
  const std::vector<std::string> lists = {"filters.txt", "custom_filters.txt"};
  for (const std::string& name : lists) {
    std::ifstream in(prefix + name);
    std::string line;
    while (std::getline(in, line)) {
      AddRuleLine(line);
    }
  }

  std::ifstream exceptions(prefix + "site_exceptions.txt");
  std::string host;
  while (std::getline(exceptions, host)) {
    host = Trim(host);
    if (!host.empty() && host[0] != '#') {
      site_exceptions_[host] = true;
    }
  }

  std::ifstream malicious(prefix + "malicious.txt");
  while (std::getline(malicious, host)) {
    host = Trim(host);
    if (!host.empty() && host[0] != '#') {
      malicious_domains_.push_back(host);
    }
  }
}

std::string AdBlockService::HostOf(const std::string& url) {
  size_t pos = url.find("://");
  size_t start = pos == std::string::npos ? 0 : pos + 3;
  size_t end = url.find_first_of("/:?#", start);
  std::string host = url.substr(start, end == std::string::npos
                                            ? std::string::npos
                                            : end - start);
  if (host.rfind("www.", 0) == 0) {
    host = host.substr(4);
  }
  return host;
}

std::string AdBlockService::RegistrableDomain(const std::string& host) {
  if (host.empty()) {
    return host;
  }
  size_t last = host.rfind('.');
  if (last == std::string::npos || last == 0) {
    return host;
  }
  size_t second = host.rfind('.', last - 1);
  return second == std::string::npos ? host : host.substr(second + 1);
}

bool AdBlockService::IsException(const std::string& host) const {
  if (host.empty()) {
    return false;
  }
  if (site_exceptions_.count(host)) {
    return true;
  }
  const std::string registrable = RegistrableDomain(host);
  auto it = site_exceptions_.find(registrable);
  return it != site_exceptions_.end();
}

Decision AdBlockService::ShouldBlock(const std::string& url,
                                     const std::string& initiator,
                                     const std::string& page_url) {
  Decision decision;
  const std::string host = HostOf(url);
  if (host.empty()) {
    return decision;
  }

  std::lock_guard<std::mutex> lock(mutex_);
  const std::string site = !page_url.empty() ? HostOf(page_url)
                                             : HostOf(initiator);
  if (IsException(site) || IsException(host)) {
    return decision;
  }

  const std::string registrable = RegistrableDomain(host);
  const std::string initiator_host = HostOf(initiator);
  const bool third_party = !initiator_host.empty() &&
                           RegistrableDomain(initiator_host) != registrable;

  for (const std::string& malicious : malicious_domains_) {
    if (host == malicious || host.find("." + malicious) != std::string::npos) {
      decision.blocked = true;
      decision.category = Category::kMalicious;
      decision.rule = malicious;
      Record(decision, url);
      return decision;
    }
  }

  for (const NetworkRule& rule : network_rules_) {
    bool match = rule.domain_anchor
                     ? host.find(rule.pattern) != std::string::npos
                     : url.find(rule.pattern) != std::string::npos;
    if (!match) {
      continue;
    }
    if (rule.exception) {
      return Decision();
    }
    decision.blocked = true;
    decision.category = third_party ? Category::kTracker : rule.category;
    decision.rule = rule.pattern;
    Record(decision, url);
    return decision;
  }
  return decision;
}

std::vector<std::string> AdBlockService::CosmeticSelectors(
    const std::string& page_url) const {
  std::lock_guard<std::mutex> lock(mutex_);
  const std::string host = HostOf(page_url);
  const std::string registrable = RegistrableDomain(host);
  std::vector<std::string> result;
  for (const CosmeticRule& rule : cosmetic_rules_) {
    if (rule.domain == "*" || rule.domain == host ||
        rule.domain == registrable ||
        (!rule.domain.empty() && host.find(rule.domain) != std::string::npos)) {
      result.push_back(rule.selector);
    }
  }
  return result;
}

void AdBlockService::Record(const Decision& decision, const std::string& url) {
  if (decision.category == Category::kAd) {
    ++stats_.ads;
  } else if (decision.category == Category::kTracker) {
    ++stats_.trackers;
  } else {
    ++stats_.malicious;
  }
  ++blocked_by_domain_[HostOf(url)];

  if (on_stats_changed_) {
    CefPostTask(TID_UI, new StatsChangedTask(stats_, on_stats_changed_));
  }
}

Stats AdBlockService::stats() const {
  std::lock_guard<std::mutex> lock(mutex_);
  return stats_;
}

std::map<std::string, int> AdBlockService::top_blocked_domains(
    int limit) const {
  std::lock_guard<std::mutex> lock(mutex_);
  std::vector<std::pair<std::string, int>> entries(blocked_by_domain_.begin(),
                                                   blocked_by_domain_.end());
  std::sort(entries.begin(), entries.end(),
            [](const std::pair<std::string, int>& a,
               const std::pair<std::string, int>& b) {
              return a.second > b.second;
            });
  std::map<std::string, int> result;
  for (int i = 0; i < limit && i < static_cast<int>(entries.size()); ++i) {
    result[entries[i].first] = entries[i].second;
  }
  return result;
}

void AdBlockService::SetOnStatsChanged(StatsCallback callback) {
  std::lock_guard<std::mutex> lock(mutex_);
  on_stats_changed_ = std::move(callback);
}

}  // namespace adblock
}  // namespace mercury
