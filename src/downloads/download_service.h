// MERCURY -- Download tracking service. MercuryClient (CefDownloadHandler)
// records progress here; the chrome reads List()/ActiveCount() and observes
// changes. Session-only: completed downloads are not persisted.
#ifndef MERCURY_DOWNLOADS_DOWNLOAD_SERVICE_H_
#define MERCURY_DOWNLOADS_DOWNLOAD_SERVICE_H_

#include <cstdint>
#include <functional>
#include <mutex>
#include <string>
#include <vector>

namespace mercury {
namespace downloads {

struct DownloadRecord {
  uint32_t id = 0;
  std::string url;
  std::string filename;
  std::string path;
  // downloading | complete | canceled | interrupted | paused
  std::string state = "downloading";
  int percent = -1;  // -1 when the total size is unknown
  int64_t received_bytes = 0;
  int64_t total_bytes = 0;
};

class DownloadService {
 public:
  using ChangedCallback = std::function<void()>;

  static DownloadService& Instance();

  void Upsert(const DownloadRecord& record);
  std::vector<DownloadRecord> List() const;
  int ActiveCount() const;
  void ClearFinished();

  void SetOnChanged(ChangedCallback callback) {
    std::lock_guard<std::mutex> lock(mutex_);
    changed_ = std::move(callback);
  }

 private:
  DownloadService() = default;
  void Notify();

  mutable std::mutex mutex_;
  std::vector<DownloadRecord> records_;
  ChangedCallback changed_;
};

}  // namespace downloads
}  // namespace mercury

#endif  // MERCURY_DOWNLOADS_DOWNLOAD_SERVICE_H_
