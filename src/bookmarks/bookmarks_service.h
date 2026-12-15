// MERCURY -- Bookmarks service: user-saved pages persisted in SQLite
// (src/storage/database.h, "bookmarks" table). UI observes via List() and
// the changed callback.
#ifndef MERCURY_BOOKMARKS_BOOKMARKS_SERVICE_H_
#define MERCURY_BOOKMARKS_BOOKMARKS_SERVICE_H_

#include <functional>
#include <string>
#include <vector>

#include "src/storage/database.h"

namespace mercury {
namespace bookmarks {

class BookmarksService {
 public:
  using ChangedCallback = std::function<void()>;

  static BookmarksService& Instance();

  void Initialize(const std::string& data_directory);
  // Adds (or updates, by URL) a bookmark. Empty URLs are rejected.
  bool Add(const std::string& title, const std::string& url);
  bool Remove(int64_t id);
  bool IsBookmarked(const std::string& url) const;
  std::vector<storage::BookmarkRecord> List() const { return bookmarks_; }

  void SetOnChanged(ChangedCallback callback) {
    changed_ = std::move(callback);
  }

 private:
  BookmarksService() = default;
  void Reload();
  void Notify();

  std::string data_directory_ = ".";
  bool initialized_ = false;
  std::vector<storage::BookmarkRecord> bookmarks_;
  ChangedCallback changed_;
};

}  // namespace bookmarks
}  // namespace mercury

#endif  // MERCURY_BOOKMARKS_BOOKMARKS_SERVICE_H_
