// MERCURY -- Bookmarks service implementation.
#include "src/bookmarks/bookmarks_service.h"

namespace mercury {
namespace bookmarks {

BookmarksService& BookmarksService::Instance() {
  static BookmarksService instance;
  return instance;
}

void BookmarksService::Initialize(const std::string& data_directory) {
  data_directory_ = data_directory.empty() ? "." : data_directory;
  storage::Database::Instance().EnsureInitialized(data_directory_);
  if (!initialized_) {
    initialized_ = true;
    Reload();
  }
}

bool BookmarksService::Add(const std::string& title, const std::string& url) {
  if (url.empty()) {
    return false;
  }
  Initialize(data_directory_);
  const std::string effective_title = title.empty() ? url : title;
  if (!storage::Database::Instance().AddBookmark(effective_title, url)) {
    return false;
  }
  Reload();
  Notify();
  return true;
}

bool BookmarksService::Remove(int64_t id) {
  Initialize(data_directory_);
  if (!storage::Database::Instance().DeleteBookmark(id)) {
    return false;
  }
  Reload();
  Notify();
  return true;
}

bool BookmarksService::IsBookmarked(const std::string& url) const {
  for (const storage::BookmarkRecord& record : bookmarks_) {
    if (record.url == url) {
      return true;
    }
  }
  return false;
}

void BookmarksService::Reload() {
  bookmarks_ = storage::Database::Instance().LoadBookmarks();
}

void BookmarksService::Notify() {
  if (changed_) {
    changed_();
  }
}

}  // namespace bookmarks
}  // namespace mercury
