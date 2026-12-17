# History-Control Prototype — Implementation Design

**Status:** design only; not yet applied to a browser tree. (See the
implementation notes in `firefox/PATCH_PLAN.md` for the simplification
applied to the Zen tree: tab pause is a pref, site pause matches the URI
host against a comma-separated list.)
**Goal:** demonstrate per-tab and per-site history suppression that cannot affect
cookies, logins, or site storage.

---

## 1. Semantics

```
exclude if private
exclude if tab paused
exclude if site paused
exclude if global pause (extension; see OD-3 in MERCURY_TARGET_ARCHITECTURE.md)
otherwise record
```

Both tab and site pauses are exclusions. There is no combination that re-enables
recording.

## 2. Where history is recorded

### Firefox / Gecko (Zen, Floorp)

Content-process navigation:
`IHistory::VisitURI` (docshell) → `BrowserChild::SendVisitURI`
→ parent `BrowserParent::RecvVisitURI` (`dom/ipc/BrowserParent.cpp`)
→ `History::VisitURI` (`toolkit/components/places/History.cpp`)
→ Places visit insert.

Prototype gate: at the top of `BrowserParent::RecvVisitURI`, before the call to
`History::VisitURI`. This is the parent process, has the browsing context and URI,
and runs exactly once per recorded visit.

Parent-process visits (non-remote frames) bypass `BrowserParent`. They are out of
scope for the prototype and must be listed as a limitation unless the same policy
is also added inside `History::VisitURI`.

### Chromium (Brave, CEF)

`HistoryTabHelper::DidNavigateMainFrame` →
`history::HistoryService::AddPage` / `AddPageWithDetails`.

Prototype gate: in `HistoryTabHelper`, before the `HistoryService` call, using the
`WebContents`'s tab policy. `WebContents` is the tab identity.

## 3. State model

| State | Owner | Lifetime | Storage |
|---|---|---|---|
| Tab paused | browser chrome (JS) | tab lifetime, survives navigation and session restore | `historypaused` attribute on `<browser>`; persisted by session store |
| Site paused | MERCURY settings service | across restarts | SQLite `history_site_rules` (source of truth), mirrored to a C++-readable pref/map |
| Private | engine | window lifetime | engine origin attributes |
| Global pause | MERCURY settings | across restarts | SQLite `history_policy_settings` |

The engine gate must be cheap and synchronous. The prototype mirrors the small rule
set into a pref (`mercury.history.paused_sites` = comma-separated registrable
domains, `mercury.history.pause_all` = bool) that C++ reads directly. The SQLite
database remains authoritative; the pref is a cache updated whenever rules change.

## 4. Firefox patch sketch

### 4.1 `dom/ipc/BrowserParent.cpp` in `RecvVisitURI`

```cpp
// MERCURY: history policy gate (prototype).
if (mozilla::mercury::HistoryPolicy::ShouldExclude(aURI, mBrowsingContext)) {
  return IPC_OK();
}
```

### 4.2 New `mercury/HistoryPolicy.{h,cpp}` (in the fork)

```cpp
static bool ShouldExclude(nsIURI* aURI, CanonicalBrowsingContext* aBC) {
  // 1. private browsing always wins
  if (aBC->OriginAttributesRef().mPrivateBrowsingId != 0) return true;

  // 2. per-tab pause from the top-level <browser> element
  RefPtr<Element> tabBrowser = aBC->Top()->GetEmbedderElement();
  if (tabBrowser && tabBrowser->GetAttribute(u"historypaused"_ns) == u"true"_ns)
    return true;

  // 3. per-site pause (registrable domain against the mirrored rule set)
  if (SiteIsPaused(aURI)) return true;

  // 4. global pause
  return Preferences::GetBool("mercury.history.pause_all", false);
}
```

Notes:
- `aBC->Top()->GetEmbedderElement()` is the XUL `<browser>` for a tab; confirm this
  in the first build (assert its tag name).
- Site matching uses `nsIEffectiveTLDService::GetBaseDomain` (correct for
  `co.uk`), not string splitting.
- No cookie or storage API is touched anywhere in this path.

### 4.3 Chrome/UI

- `browser/base/content/tabbrowser` / tab context menu: "Pause history for this
  tab" toggles the `historypaused` attribute and updates the tab's visual state.
- Session restore: add `historypaused` to the session store's persisted tab
  attributes.
- Site control: address-bar page action / menu item that toggles the site rule
  through MERCURY's settings service.
- Settings page lists paused sites with remove actions.
- Effective-state indicator in the status area: `Recording`, `Paused: tab`,
  `Paused: site`, `Private`.

## 5. Chromium patch sketch

- `chrome/browser/history/history_tab_helper.cc`: before adding the page to
  `HistoryService`, ask `HistoryPolicy` for the `WebContents`'s tab/site state.
- Per-tab state on the `TabStripModel`/`WebContents` user data; site rules from
  MERCURY's SQLite via a keyed service; private (`OffTheRecord`) profiles are
  already excluded by Chromium.
- UI in the tab context menu and a page action; use Chrome's own `HistoryService`
  for display so no parallel history store is created.

## 6. Verification plan

Automated (CDP for Chromium, Marionette for Firefox):

1. Open a local fixture site that sets:
   - a cookie,
   - `localStorage`, `sessionStorage`,
   - IndexedDB data,
   - a service-worker registration.
2. Snapshot site data and Places/History count.
3. Pause the tab; navigate to a second page on the same fixture.
4. Assert: no new history visit; site-data snapshot unchanged (byte-for-byte for
   the cookie jar and storage values, ignoring timestamps).
5. Resume; navigate; assert a new visit is recorded.
6. Pause the site; repeat in a different tab; assert exclusion and precedence.
7. Private window; assert exclusion regardless of tab/site state.
8. Restart; assert tab pause state survived (session restore) and site rules
   survived (database).

Manual: verify logins persist while paused, downloads still work, and autofill
still works.

## 7. Prototype scope and limitations

- The first prototype demonstrates the gate on the chosen foundation only.
- Parent-process (non-remote) visits and history writes from extensions are
  documented rather than covered unless the gate is moved into
  `History::VisitURI`/`HistoryService`.
- The pref mirror is a prototype shortcut; the final product reads rules from a
  parent-process service, not a pref.
- Post-hoc deletion of history entries is explicitly not acceptable as an
  implementation: the entry must never be written.
