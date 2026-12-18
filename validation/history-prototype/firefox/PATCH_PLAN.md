# Firefox History-Control Prototype — Patch Plan

Target: Zen/Firefox tree at `E:\browsers\zen\engine` (Firefox 162).
Status: draft; apply after the first successful stock build so failures are attributable.

## 1. Gate point

`dom/ipc/BrowserParent.cpp`, `BrowserParent::RecvVisitURI` (parent process, has the
browsing context, URI, and private-browsing origin attributes). Skip the
`history->VisitURI(...)` call when the policy excludes the visit.

```cpp
nsCOMPtr<IHistory> history = components::History::Service();
if (history &&
    !mozilla::mercury::HistoryPolicy::ShouldExclude(aURI, mBrowsingContext)) {
  (void)history->VisitURI(widget, aURI, aLastVisitedURI, aFlags, aBrowserId,
                          mBrowsingContext->OriginAttributesRef().mUserContextId);
}
```

## 2. Policy module

File: `toolkit/components/places/MercuryHistoryPolicy.h/.cpp` (add to
`toolkit/components/places/moz.build`).

```cpp
namespace mozilla::mercury {

// History-only policy. Never touches cookies, storage or sessions.
static bool ShouldExclude(nsIURI* aURI,
                          dom::CanonicalBrowsingContext* aBC) {
  // 1. private browsing always wins
  if (aBC->OriginAttributesRef().mPrivateBrowsingId != 0) {
    return true;
  }
  // 2. per-tab pause, stored on the tab's <browser> element
  RefPtr<dom::Element> el = aBC->Top()->GetEmbedderElement();
  if (el) {
    nsAutoString paused;
    el->GetAttribute(NS_ConvertASCIItoUTF16("mercury-history-paused"), paused);
    if (paused.EqualsLiteral("true")) {
      return true;
    }
  }
  // 3. per-site pause
  if (SiteIsPaused(aURI)) {
    return true;
  }
  // 4. global pause (existing product control)
  return Preferences::GetBool("mercury.history.pause_all", false);
}

}  // namespace mozilla::mercury
```

`SiteIsPaused`:

```cpp
static bool SiteIsPaused(nsIURI* aURI) {
  nsAutoCString host, base;
  if (NS_FAILED(aURI->GetHost(host)) || host.IsEmpty()) {
    return false;
  }
  nsCOMPtr<nsIEffectiveTLDService> tld =
      do_GetService(NS_EFFECTIVETLDSERVICE_CONTRACTID);
  if (!tld || NS_FAILED(tld->GetBaseDomain(aURI, 0, base))) {
    base = host;
  }
  nsAutoCString list;
  Preferences::GetCString("mercury.history.paused_sites", list);
  // comma-separated, case-insensitive, exact domain match
  for (const auto& token : list.Split(',')) {
    nsAutoCString item(token);
    item.Trim(" \t");
    if (item.Equals(base, nsCaseInsensitiveCStringComparator)) {
      return true;
    }
  }
  return false;
}
```

Notes:
- `OriginAttributesRef()` and `GetEmbedderElement()` both exist on the browsing
  context (verified in `docshell/base/BrowsingContext.h` and `BrowserParent.cpp`).
- Pref values are a prototype cache; the SQLite rule store remains authoritative.
- No site-data API appears anywhere in this path.

## 3. Chrome UI

### 3.1 Tab context menu (`browser/base/content/main-popupset.inc.xhtml`)

```xml
<menuitem id="context_pauseHistoryTab"
          data-lazy-l10n-id="tab-context-pause-history"/>
<menuitem id="context_pauseHistorySite"
          data-lazy-l10n-id="tab-context-pause-history-site"/>
<menuseparator id="context_historySeparator"/>
```

### 3.2 Command handling (`browser/base/content/main-popupset.js`)

```js
case "context_pauseHistoryTab": {
  const browser = TabContextMenu.contextTab.linkedBrowser;
  const paused = browser.getAttribute("mercury-history-paused") === "true";
  browser.toggleAttribute("mercury-history-paused", !paused);
  TabContextMenu.contextTab.toggleAttribute("mercury-history-paused", !paused);
  break;
}
case "context_pauseHistorySite": {
  const uri = TabContextMenu.contextTab.linkedBrowser.currentURI;
  const domain = Services.eTLD.getBaseDomain(uri);
  const list = Services.prefs
    .getStringPref("mercury.history.paused_sites", "")
    .split(",").map(s => s.trim()).filter(Boolean);
  const next = list.includes(domain)
    ? list.filter(d => d !== domain)
    : [...list, domain];
  Services.prefs.setStringPref("mercury.history.paused_sites", next.join(","));
  break;
}
```

### 3.3 Checked state on popupshowing

In `TabContextMenu.updateContextMenu(target)` or the `popupshowing` listener,
set `checked` on both menu items from the browser attribute / pref.

### 3.4 Session persistence

`browser/components/sessionstore/TabAttributes.sys.mjs`:

```js
const PERSISTED_ATTRIBUTES = ["customizemode", "mercury-history-paused"];
```

On restore, copy the tab attribute to the linked browser once the browser exists
(`SSTabRestored` and `TabSelect` listeners), so the C++ gate sees it after a
restart without waiting for a navigation.

### 3.5 Localization

`browser/locales/en-US/browser/mercury.ftl`:

```ftl
tab-context-pause-history =
    .label = Pause History for This Tab
tab-context-pause-history-site =
    .label = Pause History for This Site
```

## 4. Test plan

Fixture: local HTTP server with two pages that set a cookie, localStorage,
sessionStorage, IndexedDB and a service worker.

1. Snapshot site data + Places visit count.
2. Pause the tab; navigate; assert no new visit and an unchanged site-data snapshot.
3. Resume; navigate; assert a new visit.
4. Pause the site in tab A; browse it in tab B; assert no visit.
5. While the site is paused, resume the tab; assert still excluded (precedence).
6. Private window; assert excluded.
7. Restart; assert tab pause restored and site rule persisted.
8. Assert bookmarks, downloads and logins are unaffected.

## Implementation notes (2026-12-18)

Final mechanism after probing the real navigation path:

- **Gate point: `History::VisitURI`** (`toolkit/components/places/History.cpp`).
  A probe showed that ordinary top-level navigations record history in the
  *parent* process via `nsDocShell::InternalAddURIVisit` →
  `History::VisitURI`, never reaching `BrowserParent::RecvVisitURI`. Gating
  `History::VisitURI` covers both the direct parent path and the
  content-process IPC path (`History::VisitURI` → `BrowserChild::SendVisitURI`
  → `BrowserParent::RecvVisitURI` → `History::VisitURI` in the parent).
- **Shared policy: `toolkit/components/places/MercuryHistoryPolicy.h`**,
  exported as `mozilla/places/MercuryHistoryPolicy.h`. It implements the
  pref checks (tab pause, paused-site host match, global pause) and is
  included by both `History.cpp` and `BrowserParent.cpp`.
- `BrowserParent::RecvVisitURI` keeps a short-circuit check that also adds
  the private-browsing exclusion (`BrowsingContext::IsPrivateBrowsing()`,
  a new public accessor) before the IPC round trip.
- Tab pause is controlled by the pref `mercury.history.tab_paused` (bool)
  instead of a `<browser>` attribute; the test toggles it via
  `Services.prefs.setBoolPref`.
- Site pause compares the URI's host against the comma-separated list in
  `mercury.history.paused_sites` (exact match, trimmed, ASCII
  case-insensitive via `nsCaseInsensitiveCStringComparator` on
  `nsAutoCString` values).
- Global pause is the pref `mercury.history.pause_all`.

Precedence: private browsing (callers/BrowserParent) > tab pause > site
pause > global pause > record.

## Horizontal (Chrome/Helium-style) layout (2026-12-18, source surgery)

The layout is now handled in the engine source, gated on
`zen.tabs.vertical`:

- `zen/tabs/zen-tabs/vertical-tabs.css`: the whole file (the sidebar
  layout: column direction on `#titlebar`/`#TabsToolbar`/`#tabbrowser-tabs`,
  collapsed-sidebar rules, `--tab-min-width` overrides, tab internals) is
  wrapped in `@media -moz-pref("zen.tabs.vertical")`. With the pref off,
  Firefox's native horizontal tab strip layout applies.
- `zen/tabs/zen-tabs.css`: the "Very Special Occasions" collapsed-sidebar
  fixes are wrapped in the same media query. The remaining horizontal-layout
  rules (browser column stacking, workspace section flattening, sidebar
  furniture hiding) are prototyped in
  `validation/theme/userChrome.css`; moving them into a dedicated engine
  stylesheet is the next milestone.
- `zen/common/modules/ZenVerticalTabsManager.mjs`: `isSidebarExpanded` no
  longer forced true when tabs are horizontal, single-toolbar mode requires
  its own pref, and the workspace containers
  (`.workspace-arrowscrollbox`, `.zen-workspace-tabs-section`) get their XUL
  `orient` attribute aligned with the tab strip (they are created
  vertical, which CSS cannot override).
- Profile prefs for horizontal: `zen.tabs.vertical=false`,
  `zen.view.use-single-toolbar=false` (see `run-mercury-test.ps1`).
- `validation/theme/userChrome.css` is purely aesthetic now; it does not
  restructure the window.

## Horizontal top-bar (2026-12-18, continued)

The workspace containers are also created with the tab-strip orientation
(they are XUL boxes whose layout follows their orient attribute, so CSS
cannot flip them). zen/spaces/ZenSpace.mjs now derives the orient of the
workspace arrowscrollbox and its tab-section vboxes from the
zen.tabs.vertical pref at markup time.

## Horizontal strip geometry (2026-12-19, source patch)

CSS alone could not make the horizontal strip behave, because two pieces
of Zen's strip are XUL boxes whose geometry ignores CSS height/max-width:

- `#tabbrowser-arrowscrollbox`'s shadow scrollbox stretches to its content
  (max-width locked), so overflowing tabs widened the toolbar past the
  window instead of scrolling. Inline `min-width:0; max-width:100%` fixes
  it (verified: clientWidth 1269 vs scrollWidth 2757, scrollLeft works).
- The workspace scrollbox is a tiny box at the bottom of the row, so tab
  sections drift vertically (measured y=-58 after tabs changed). Any
  vertical scroll is reset and each section is shifted into the strip with
  an accumulated `translateY` to a 3px top, re-measured after mutations.

Implemented in `zen/common/modules/ZenVerticalTabsManager.mjs`:
`_mercuryScheduleHorizontalLayout()` (runs only when
`zen.tabs.vertical=false`; MutationObserver on the tab container +
rAF/timeouts) and `_mercuryHorizontalTabsLayout()`. Vertical mode returns
early and is unchanged (re-verified: 186px sidebar column, nav-bar beside).

## Per-tab UI (added 2026-12-18)

- Tab context menu gains "Pause History for This Tab" / "Pause History for
  This Site" (`main-popupset.inc.xhtml`), handled in `main-popupset.js`
  (checkbox state synced on `popupshowing`).
- Per-tab pause is stored as the attribute `mercury-history-paused` on the
  tab element and mirrored to its `<browser>` element, which is what
  `BrowserParent::RecvVisitURI` and `nsDocShell::InternalAddURIVisit` read
  (via `BrowsingContext::Top()->GetEmbedderElement()`).
- The attribute is persisted across restarts via SessionStore
  (`TabAttributes.sys.mjs`) and mirrored back to the browser element on
  restore.
- Strings: `browser/locales/en-US/browser/tabContextMenu.ftl`.


