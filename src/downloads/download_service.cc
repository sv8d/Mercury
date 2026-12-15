// MERCURY -- Download tracking service implementation.
#include "src/downloads/download_service.h"

namespace mercury {
namespace downloads {

namespace {
constexpr size_t kMaxRecords = 50;
}

DownloadService& DownloadService::Instance() {
  static DownloadService instance;
  return instance;
}

void DownloadService::Upsert(const DownloadRecord& record) {
  ChangedCallback callback;
  {
    std::lock_guard<std::mutex> lock(mutex_);
    for (DownloadRecord& existing : records_) {
      if (existing.id == record.id) {
        existing = record;
        callback = changed_;
        break;
      }
    }
    if (!callback) {
      records_.insert(records_.begin(), record);
      if (records_.size() > kMaxRecords) {
        records_.resize(kMaxRecords);
      }
      callback = changed_;
    }
  }
  if (callback) {
    callback();
  }
}

std::vector<DownloadRecord> DownloadService::List() const {
  std::lock_guard<std::mutex> lock(mutex_);
  return records_;
}

int DownloadService::ActiveCount() const {
  std::lock_guard<std::mutex> lock(mutex_);
  int count = 0;
  for (const DownloadRecord& record : records_) {
    if (record.state == "downloading") {
      ++count;
    }
  }
  return count;
}

void DownloadService::ClearFinished() {
  ChangedCallback callback;
  {
    std::lock_guard<std::mutex> lock(mutex_);
    std::vector<DownloadRecord> kept;
    for (const DownloadRecord& record : records_) {
      if (record.state == "downloading") {
        kept.push_back(record);
      }
    }
    records_.swap(kept);
    callback = changed_;
  }
  if (callback) {
    callback();
  }
}

void DownloadService::Notify() {
  ChangedCallback callback;
  {
    std::lock_guard<std::mutex> lock(mutex_);
    callback = changed_;
  }
  if (callback) {
    callback();
  }
}

}  // namespace downloads
}  // namespace mercury
