// MERCURY — Privacy and security policy engine (Milestone 7).
// Central policy for HTTPS-first, third-party cookies, fingerprinting
// mitigation, DoH and site permissions. Policy lives in the SQLite
// database (src/storage/database.h); config/privacy.txt and
// config/permissions.txt are imported on first run.
#ifndef MERCURY_PRIVACY_PRIVACY_ENGINE_H_
#define MERCURY_PRIVACY_PRIVACY_ENGINE_H_

#include <cstdint>
#include <map>
#include <set>
#include <string>

namespace mercury {
namespace privacy {

class PrivacyEngine {
 public:
  static PrivacyEngine& Instance();

  // Loads config/privacy.txt and config/permissions.txt (idempotent).
  void Initialize(const std::string& data_directory);

  bool https_first() const { return https_first_; }
  bool block_third_party_cookies() const { return block_third_party_cookies_; }
  bool fingerprint_mitigation() const { return fingerprint_mitigation_; }
  bool doh_enabled() const { return doh_enabled_; }
  const std::string& doh_template() const { return doh_template_; }

  // Runtime setters used by the Settings panel; each persists to the
  // database settings table immediately.
  void SetHttpsFirst(bool enabled);
  void SetBlockThirdPartyCookies(bool enabled);
  void SetFingerprintMitigation(bool enabled);
  void SetDoHEnabled(bool enabled);  // Takes effect on next launch.

  // True if |origin|'s host is explicitly allowed the named permission.
  bool OriginAllowed(const std::string& origin,
                     const std::string& permission) const;

  // Maps a cef_permission_request_types_t bit to a policy name.
  static std::string PermissionName(uint32_t permission_type);

  // JavaScript injected at document start to blunt canvas fingerprinting.
  static std::string FingerprintScript();

  static std::string HostOf(const std::string& url);
  static std::string RegistrableDomain(const std::string& host);
  static bool MatchesDomain(const std::string& domain,
                            const std::string& host);
  static bool IsSameSite(const std::string& host_a,
                         const std::string& host_b);

 private:
  PrivacyEngine() = default;

  void LoadPrivacyFile(const std::string& path);
  void LoadPermissionsFile(const std::string& path);

  bool initialized_ = false;
  bool https_first_ = true;
  bool block_third_party_cookies_ = true;
  bool fingerprint_mitigation_ = true;
  bool doh_enabled_ = true;
  std::string doh_template_ = "https://cloudflare-dns.com/dns-query";
  std::map<std::string, std::set<std::string>> permissions_;
};

}  // namespace privacy
}  // namespace mercury

#endif  // MERCURY_PRIVACY_PRIVACY_ENGINE_H_
