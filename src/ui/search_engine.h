// MERCURY -- Address bar input resolution: turns typed text into a URL or a
// search query URL. The search engine choice persists in the SQLite
// settings table (key "search_engine").
#ifndef MERCURY_UI_SEARCH_ENGINE_H_
#define MERCURY_UI_SEARCH_ENGINE_H_

#include <string>

namespace mercury {
namespace ui {

enum class SearchEngine { kDuckDuckGo, kBing, kGoogle };

SearchEngine LoadSearchEngine();
void SaveSearchEngine(SearchEngine engine);
SearchEngine NextSearchEngine(SearchEngine engine);
const char* SearchEngineName(SearchEngine engine);

// Resolves address-bar text to a navigable URL: explicit schemes pass
// through, host-like input gets an https:// prefix, anything else becomes a
// search on the configured engine. Empty input resolves to about:blank.
std::string ResolveAddressInput(const std::string& input);

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_SEARCH_ENGINE_H_
