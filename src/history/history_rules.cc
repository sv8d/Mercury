// MERCURY — History rules implementation.
#include "src/history/history_rules.h"

namespace mercury {
namespace history {

std::string HostOf(const std::string& url) {
  size_t pos = url.find("://");
  size_t start = pos == std::string::npos ? 0 : pos + 3;
  size_t end = url.find_first_of("/:?#", start);
  std::string host =
      url.substr(start, end == std::string::npos ? std::string::npos
                                                : end - start);
  if (host.rfind("www.", 0) == 0) {
    host = host.substr(4);
  }
  return host;
}

std::string PathOf(const std::string& url) {
  size_t pos = url.find("://");
  size_t start = pos == std::string::npos ? 0 : pos + 3;
  size_t slash = url.find('/', start);
  if (slash == std::string::npos) {
    return "/";
  }
  size_t end = url.find_first_of("?#", slash);
  return url.substr(slash, end == std::string::npos ? std::string::npos
                                                   : end - slash);
}

bool MatchesDomain(const std::string& domain, const std::string& host) {
  if (domain.empty() || host.empty()) {
    return false;
  }
  if (host == domain) {
    return true;
  }
  return host.size() > domain.size() + 1 &&
         host.compare(host.size() - domain.size() - 1,
                      domain.size() + 1, "." + domain) == 0;
}

bool RuleMatches(const Rule& rule, const std::string& url) {
  if (!MatchesDomain(rule.domain, HostOf(url))) {
    return false;
  }
  if (rule.path.empty()) {
    return true;
  }
  const std::string path = PathOf(url);
  return path.rfind(rule.path, 0) == 0;
}

void RuleSet::Add(const Rule& rule) {
  for (const Rule& existing : rules_) {
    if (existing.action == rule.action && existing.domain == rule.domain &&
        existing.path == rule.path) {
      return;
    }
  }
  rules_.push_back(rule);
}

bool RuleSet::Remove(std::size_t index) {
  if (index >= rules_.size()) {
    return false;
  }
  rules_.erase(rules_.begin() + static_cast<std::ptrdiff_t>(index));
  return true;
}

bool RuleSet::ShouldRecord(const std::string& url) const {
  for (const Rule& rule : rules_) {
    if (rule.action == RuleAction::kBlockRecord && RuleMatches(rule, url)) {
      return false;
    }
  }
  return true;
}

bool RuleSet::MatchesAutoDelete(const std::string& url) const {
  for (const Rule& rule : rules_) {
    if (rule.action == RuleAction::kAutoDelete && RuleMatches(rule, url)) {
      return true;
    }
  }
  return false;
}

std::string RuleSet::ActionName(RuleAction action) {
  return action == RuleAction::kAutoDelete ? "autodelete" : "block";
}

}  // namespace history
}  // namespace mercury
