# Launch the MERCURY test build

This starts the source-built Zen with a dedicated test profile that already
has the MERCURY theme and the history-pause prefs preloaded.

## Run

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File validation\run-mercury-test.ps1
```

The browser opens with the MERCURY monochrome theme.

## Test the history pause

The tab context menu now has **Pause History for This Tab** and
**Pause History for This Site** (checkbox items). The same state can be set
in `about:config`:

| Pref / attribute | Type | Meaning |
|---|---|---|
| `mercury-history-paused` (tab attribute) | bool-like | Pause history for one tab (set via the menu) |
| `mercury.history.paused_sites` | string | Comma-separated sites to pause, e.g. `example.com,bbc.co.uk` |
| `mercury.history.pause_all` | bool | Pause history globally |

Steps:

1. Open a tab, right-click it, choose **Pause History for This Tab**.
2. Visit any page in that tab (e.g. `https://example.com`).
3. Open history (`Ctrl+H`): the visit should NOT be listed.
4. Uncheck the item, visit another page: it appears in history.
5. For site pause: right-click a tab on a site and choose
   **Pause History for This Site**; every tab on that host stops recording
   (still listed in the checked state of the menu).
6. Cookies and logins are unaffected: a site paused in history still
   keeps its cookies, logins and storage.

Automated equivalent (Marionette): `validation/history-prototype/firefox/run-test.ps1`.
