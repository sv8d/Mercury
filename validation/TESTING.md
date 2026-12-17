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

The feature is controlled by three prefs (open `about:config`):

| Pref | Type | Meaning |
|---|---|---|
| `mercury.history.tab_paused` | bool | Pause history for the current tab |
| `mercury.history.paused_sites` | string | Comma-separated sites to pause, e.g. `example.com,bbc.co.uk` |
| `mercury.history.pause_all` | bool | Pause history globally |

Steps:

1. Open `about:config` and set `mercury.history.pause_all` to `true`.
2. Visit any page (e.g. `https://example.com`).
3. Open history (`Ctrl+H`): the visit should NOT be listed.
4. Set `mercury.history.pause_all` back to `false`, visit another page:
   it appears in history.
5. For site pause: set `mercury.history.paused_sites` to `example.com`,
   visit `https://example.com` (not listed) and another site (listed).
6. Cookies and logins are unaffected: a site paused in history still
   keeps its cookies, logins and storage.

Automated equivalent (Marionette): `validation/history-prototype/firefox/run-test.ps1`.
