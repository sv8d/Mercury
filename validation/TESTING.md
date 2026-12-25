# Launch and test the MERCURY build

The current build is the source-built Firefox at
`E:\browsers\firefox-src\firefox-162.0\obj-mercury\dist\bin\firefox.exe`
with the profile at `E:\bench\mercury-built-profile`.

## Run

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File validation\librewolf\run-mercury-built.ps1
```

It copies the theme (`userChrome.css`, `userContent.css`), the chrome JS
(`chrome-js/*.uc.js`) and regenerates the profile's `user.js` prefs, then
launches the browser.

## Automated checks

Regression suite (7 checks):

```powershell
powershell -ExecutionPolicy Bypass -File validation\librewolf\run-all-tests.ps1
```

One-off probe (launches the build with Marionette, runs the probe, quits):

```powershell
powershell -ExecutionPolicy Bypass -File validation\librewolf\capture-built-firefox.ps1 -Probe -ProbeScript history-pause-probe.js
```

Useful probes: `history-pause-probe.js`, `pause-probe.js`, `pause-persist-probe.js`,
`group-pause-probe.js`, `inherit-probe.js`, `search-drop-probe.js`,
`favicon-probe.js`, `rcl-probe.js`, `memory-probe.js`, `layout-probe.js`,
`glance-probe.js`, `keylogic-probe.js`, `sidebar-state-probe.js`, `shot.js`
(screenshot). `decode-session.js` (not a Marionette probe) reads
`sessionstore` `.jsonlz4` files directly to inspect/restore sessions.

## Test the history pause by hand

The tab context menu and the page context menu both have **Pause History for
This Tab** and **Pause History for This Site** (checkbox items). The same
state is in `about:config`:

| Pref / attribute | Type | Meaning |
|---|---|---|
| `mercury-history-paused` (tab attribute) | bool-like | Pause history for one tab (set via the menu) |
| `mercury.history.paused_sites` | string | Comma-separated sites to pause, e.g. `example.com,bbc.co.uk` |
| `mercury.history.paused_tabs` | string (JSON) | URLs with per-tab pause persisted across tab close/restart |
| `mercury.history.pause_all` | bool | Pause history globally |
| `mercury.favicon.variant` | string | `auto` (default, follows ink/paper) / `paper` / `ink` / `roman` |

Steps:

1. Open a tab, right-click it (or the page), choose **Pause History for This Tab**.
2. Visit any page in that tab (e.g. `https://example.com`).
3. Open history (`Ctrl+H`): the visit should NOT be listed.
4. Uncheck the item, visit another page: it appears in history.
5. For site pause: choose **Pause History for This Site**; every tab on that
   host stops recording (still shown checked in the menu).
6. Cookies and logins are unaffected: a site paused in history still keeps
   its cookies, logins and storage.
7. Per-tab pause persists: close a paused tab and reopen the same URL - it
   comes back paused until you unpause it. Searches in *other* tabs record
   normally even while a Google tab is paused (per-tab matching is by exact
   URL, site pause is the host-wide one).
8. Group pause: right-click a Sidebery group/panel tab (or any tab inside
   it) → **Pause history for group**; the whole panel/branch pauses (dashed
   pill on the active tab), **Resume history for group** clears it.
9. Opener inheritance: open a link (new tab) from a paused tab - the child
   is paused too, and clears when the opener is unpaused.

## Session rescue

If a force-quit loses the live session, older snapshots usually survive in
`<profile>\sessionstore-backups\` (`upgrade.jsonlz4-*`, `previous.jsonlz4`).
Inspect them with `validation\librewolf\decode-session.js <file>...` (pure-JS
mozLz40 reader; lists tabs and Sidebery extData), then restore by copying
the chosen backup to `<profile>\sessionstore.jsonlz4`, moving
`recovery*.jsonlz4` aside, and adding
`user_pref("browser.sessionstore.resume_session_once", true);` to `prefs.js`
before launching.
