// MERCURY — History rules (Milestone 6).
// Domain/subdomain and optional path-prefix rules with per-rule actions.
#ifndef MERCURY_HISTORY_HISTORY_RULES_H_
#define MERCURY_HISTORY_HISTORY_RULES_H_

#include <cstddef>
#include <string>
#include <vector>

namespace mercury {
namespace history {

enum class RuleAction { kBlockRecord, kAutoDelete };

struct Rule {
  RuleAction action = RuleAction::kBlockRecord;
  std::string domain;  // matches the domain and all subdomains
  std::string path;    // empty = all paths; otherwise path prefix
};

// Returns the host (no scheme/port) of |url|.
std::string HostOf(const std::string& url);

// Returns the path (without query/fragment) of |url|.
std::string PathOf(const std::string& url);

// True if |domain| equals host or is a parent domain of host.
bool MatchesDomain(const std::string& domain, const std::string& host);

// True if the rule's domain and optional path match |url|.
bool RuleMatches(const Rule& rule, const std::string& url);

class RuleSet {
 public:
  void Add(const Rule& rule);
  bool Remove(std::size_t index);
  void ReplaceAll(const std::vector<Rule>& rules) { rules_ = rules; }

  const std::vector<Rule>& rules() const { return rules_; }

  // False if any kBlockRecord rule matches.
  bool ShouldRecord(const std::string& url) const;

  // True if any kAutoDelete rule matches.
  bool MatchesAutoDelete(const std::string& url) const;

  static std::string ActionName(RuleAction action);

 private:
  std::vector<Rule> rules_;
};

}  // namespace history
}  // namespace mercury

#endif  // MERCURY_HISTORY_HISTORY_RULES_H_
