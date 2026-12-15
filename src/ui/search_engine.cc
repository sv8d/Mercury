// MERCURY -- Address bar input resolution implementation.
#include "src/ui/search_engine.h"

#include <cctype>

#include "src/storage/database.h"

namespace mercury {
namespace ui {

namespace {

std::string Trim(const std::string& s) {
  size_t a = s.find_first_not_of(" \t\r\n");
  if (a == std::string::npos) {
    return std::string();
  }
  size_t b = s.find_last_not_of(" \t\r\n");
  return s.substr(a, b - a + 1);
}

bool StartsWith(const std::string& s, const char* prefix) {
  const size_t n = std::string(prefix).size();
  return s.size() >= n && s.compare(0, n, prefix) == 0;
}

std::string UrlEncodeQuery(const std::string& query) {
  static const char* kHex = "0123456789ABCDEF";
  std::string out;
  for (unsigned char c : query) {
    const bool unreserved = std::isalnum(c) || c == '-' || c == '_' ||
                            c == '.' || c == '~';
    if (unreserved) {
      out.push_back(static_cast<char>(c));
    } else if (c == ' ') {
      out.push_back('+');
    } else {
      out.push_back('%');
      out.push_back(kHex[(c >> 4) & 0xF]);
      out.push_back(kHex[c & 0xF]);
    }
  }
  return out;
}

bool LooksLikeHost(const std::string& input) {
  // Any whitespace means this is a phrase, hence a search.
  for (char c : input) {
    if (c == ' ' || c == '\t') {
      return false;
    }
  }
  const std::string host = input.substr(0, input.find_first_of("/?#"));
  if (host == "localhost" || StartsWith(host, "localhost:")) {
    return true;
  }
  if (host.find('.') != std::string::npos) {
    return true;
  }
  // host:port without a dot (e.g. an intranet name) is a host, not a search.
  return host.find(':') != std::string::npos;
}

std::string SearchTemplate(SearchEngine engine) {
  switch (engine) {
    case SearchEngine::kBing:
      return "https://www.bing.com/search?q=";
    case SearchEngine::kGoogle:
      return "https://www.google.com/search?q=";
    case SearchEngine::kDuckDuckGo:
    default:
      return "https://duckduckgo.com/?q=";
  }
}

}  // namespace

SearchEngine LoadSearchEngine() {
  mercury::storage::Database::Instance().EnsureInitialized(".");
  std::string value;
  if (mercury::storage::Database::Instance().GetSetting("search_engine",
                                                        value)) {
    if (value == "bing") {
      return SearchEngine::kBing;
    }
    if (value == "google") {
      return SearchEngine::kGoogle;
    }
  }
  return SearchEngine::kDuckDuckGo;
}

void SaveSearchEngine(SearchEngine engine) {
  const char* key = "duckduckgo";
  if (engine == SearchEngine::kBing) {
    key = "bing";
  } else if (engine == SearchEngine::kGoogle) {
    key = "google";
  }
  mercury::storage::Database::Instance().EnsureInitialized(".");
  mercury::storage::Database::Instance().SetSetting("search_engine", key);
}

SearchEngine NextSearchEngine(SearchEngine engine) {
  switch (engine) {
    case SearchEngine::kDuckDuckGo:
      return SearchEngine::kBing;
    case SearchEngine::kBing:
      return SearchEngine::kGoogle;
    case SearchEngine::kGoogle:
    default:
      return SearchEngine::kDuckDuckGo;
  }
}

const char* SearchEngineName(SearchEngine engine) {
  switch (engine) {
    case SearchEngine::kBing:
      return "Bing";
    case SearchEngine::kGoogle:
      return "Google";
    case SearchEngine::kDuckDuckGo:
    default:
      return "DuckDuckGo";
  }
}

std::string ResolveAddressInput(const std::string& input) {
  const std::string text = Trim(input);
  if (text.empty()) {
    return "about:blank";
  }
  if (text.find("://") != std::string::npos || StartsWith(text, "about:") ||
      StartsWith(text, "data:") || StartsWith(text, "file:") ||
      StartsWith(text, "mercury:")) {
    return text;
  }
  if (LooksLikeHost(text)) {
    return "https://" + text;
  }
  return SearchTemplate(LoadSearchEngine()) + UrlEncodeQuery(text);
}

}  // namespace ui
}  // namespace mercury
