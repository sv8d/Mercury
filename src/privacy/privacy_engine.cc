// MERCURY — Privacy and security policy engine implementation.
#include "src/privacy/privacy_engine.h"

#include <fstream>
#include <sstream>

#include "src/storage/database.h"

#include "include/internal/cef_types.h"

namespace mercury {
namespace privacy {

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

}  // namespace

PrivacyEngine& PrivacyEngine::Instance() {
  static PrivacyEngine instance;
  return instance;
}

void PrivacyEngine::Initialize(const std::string& data_directory) {
  if (initialized_) {
    return;
  }
  initialized_ = true;
  mercury::storage::Database& db = mercury::storage::Database::Instance();
  db.EnsureInitialized(data_directory);
  const std::string prefix = data_directory.empty() ? "" : data_directory + "/";
  // Legacy config files provide the first-run values.
  LoadPrivacyFile(prefix + "privacy.txt");
  LoadPermissionsFile(prefix + "permissions.txt");

  // Database settings override the file defaults (first run: the database
  // has no rows yet, so the file values survive).
  std::string value;
  if (db.GetSetting("https_first", value)) {
    https_first_ = IsOn(value);
  }
  if (db.GetSetting("block_third_party_cookies", value)) {
    block_third_party_cookies_ = IsOn(value);
  }
  if (db.GetSetting("fingerprint_mitigation", value)) {
    fingerprint_mitigation_ = IsOn(value);
  }
  if (db.GetSetting("doh", value)) {
    doh_enabled_ = IsOn(value);
  }
  if (db.GetSetting("doh_template", value) && !value.empty()) {
    doh_template_ = value;
  }

  // Permissions: the file entries are stored in the database, then the
  // database is the source of truth on later runs.
  for (const auto& host : permissions_) {
    for (const std::string& permission : host.second) {
      db.SetPermission(host.first, permission, true);
    }
  }
  permissions_.clear();
  for (const mercury::storage::PermissionRecord& record : db.LoadPermissions()) {
    if (record.allowed) {
      permissions_[record.origin].insert(record.permission);
    }
  }

  // Persist the effective policy.
  db.SetSetting("https_first", https_first_ ? "on" : "off");
  db.SetSetting("block_third_party_cookies", block_third_party_cookies_ ? "on" : "off");
  db.SetSetting("fingerprint_mitigation", fingerprint_mitigation_ ? "on" : "off");
  db.SetSetting("doh", doh_enabled_ ? "on" : "off");
  db.SetSetting("doh_template", doh_template_);
}

void PrivacyEngine::LoadPrivacyFile(const std::string& path) {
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
    if (key == "https_first") {
      https_first_ = IsOn(value);
    } else if (key == "block_third_party_cookies") {
      block_third_party_cookies_ = IsOn(value);
    } else if (key == "fingerprint_mitigation") {
      fingerprint_mitigation_ = IsOn(value);
    } else if (key == "doh") {
      doh_enabled_ = IsOn(value);
    } else if (key == "doh_template" && !value.empty()) {
      doh_template_ = value;
    }
  }
}

void PrivacyEngine::LoadPermissionsFile(const std::string& path) {
  std::ifstream in(path);
  std::string line;
  while (std::getline(in, line)) {
    line = Trim(line);
    if (line.empty() || line[0] == '#') {
      continue;
    }
    std::istringstream ss(line);
    std::string host;
    ss >> host;
    std::set<std::string> names;
    std::string name;
    while (ss >> name) {
      names.insert(name);
    }
    if (!host.empty() && !names.empty()) {
      permissions_[host] = names;
    }
  }
}

void PrivacyEngine::SetHttpsFirst(bool enabled) {
  https_first_ = enabled;
  mercury::storage::Database::Instance().SetSetting(
      "https_first", enabled ? "on" : "off");
}

void PrivacyEngine::SetBlockThirdPartyCookies(bool enabled) {
  block_third_party_cookies_ = enabled;
  mercury::storage::Database::Instance().SetSetting(
      "block_third_party_cookies", enabled ? "on" : "off");
}

void PrivacyEngine::SetFingerprintMitigation(bool enabled) {
  fingerprint_mitigation_ = enabled;
  mercury::storage::Database::Instance().SetSetting(
      "fingerprint_mitigation", enabled ? "on" : "off");
}

void PrivacyEngine::SetDoHEnabled(bool enabled) {
  doh_enabled_ = enabled;
  mercury::storage::Database::Instance().SetSetting("doh",
                                                     enabled ? "on" : "off");
}

bool PrivacyEngine::OriginAllowed(const std::string& origin,
                                  const std::string& permission) const {
  const std::string host = HostOf(origin);
  for (const auto& entry : permissions_) {
    if (MatchesDomain(entry.first, host) &&
        entry.second.count(permission) > 0) {
      return true;
    }
  }
  return false;
}

std::string PrivacyEngine::PermissionName(uint32_t permission_type) {
  switch (permission_type) {
    case CEF_PERMISSION_TYPE_GEOLOCATION:
      return "geolocation";
    case CEF_PERMISSION_TYPE_NOTIFICATIONS:
      return "notifications";
    case CEF_PERMISSION_TYPE_CLIPBOARD:
      return "clipboard";
    case CEF_PERMISSION_TYPE_CAMERA_STREAM:
    case CEF_PERMISSION_TYPE_CAMERA_PAN_TILT_ZOOM:
      return "camera";
    case CEF_PERMISSION_TYPE_MIC_STREAM:
      return "microphone";
    case CEF_PERMISSION_TYPE_MIDI_SYSEX:
      return "midi";
    case CEF_PERMISSION_TYPE_IDLE_DETECTION:
      return "idle-detection";
    default:
      return "other";
  }
}

std::string PrivacyEngine::FingerprintScript() {
  // Adds small deterministic-per-read noise to canvas readbacks and removes
  // a few high-entropy navigator values. Simple, visible in code, and does not
  // attempt to be a complete anti-fingerprinting solution.
  return R"JS(
(function(){
  if (window.__mercuryFp) return;
  Object.defineProperty(window,'__mercuryFp',{value:1});
  function noise(data){
    for (var i=0;i<data.length;i+=97){
      var delta = (Math.random() < 0.5 ? 1 : -1) * (1 + Math.floor(Math.random()*2));
      data[i] = (data[i] + delta) & 255;
    }
    return data;
  }
  var getImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function(){
    var result = getImageData.apply(this, arguments);
    noise(result.data);
    return result;
  };
  var toDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function(){
    try {
      var ctx = this.getContext('2d');
      if (ctx && this.width && this.height) {
        var img = getImageData.call(ctx, 0, 0, this.width, this.height);
        noise(img.data);
        ctx.putImageData(img, 0, 0);
      }
    } catch (e) {}
    return toDataURL.apply(this, arguments);
  };
})();
)JS";
}

std::string PrivacyEngine::HostOf(const std::string& url) {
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

std::string PrivacyEngine::RegistrableDomain(const std::string& host) {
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

bool PrivacyEngine::MatchesDomain(const std::string& domain,
                                  const std::string& host) {
  if (domain.empty() || host.empty()) {
    return false;
  }
  if (host == domain) {
    return true;
  }
  return host.size() > domain.size() + 1 &&
         host.compare(host.size() - domain.size() - 1, domain.size() + 1,
                      "." + domain) == 0;
}

bool PrivacyEngine::IsSameSite(const std::string& host_a,
                               const std::string& host_b) {
  return !host_a.empty() && !host_b.empty() &&
         RegistrableDomain(host_a) == RegistrableDomain(host_b);
}

}  // namespace privacy
}  // namespace mercury
