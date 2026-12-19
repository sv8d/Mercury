# MERCURY requirements (LibreWolf branch)

Base: LibreWolf portable 162.0-1 (`E:\browsers\librewolf`), MERCURY theme in
`validation/librewolf/userChrome.css`.

## Priority (the six)

1. **Tab groups** - native Firefox/LibreWolf tab groups.
   Status: available natively.
2. **Pause history per tab or site** - implemented in LibreWolf as chrome
   JS (`chrome-js/mercury.uc.js` via fx-autoconfig): page-visited events are
   matched against paused tabs/sites and the visits are removed as they
   happen; context-menu items toggle per-tab/per-site pause.
   Status: VERIFIED (`history-pause-probe.js`): paused tab reload records
   no visit, site pause blocks a new URL on the host, resume records again.
   The C++ gate remains the implementation on the Zen build (ALL_PASS).
3. **Hibernate / shut off unused tabs** - context-menu "Hibernate Tab" and
   "Hibernate Other Tabs" in `mercury.uc.js`, on top of native unloading.
   Status: VERIFIED (`history-pause-probe.js`): a background tab gets
   `pending=true` (unloaded) after the command.
4. **The MERCURY theme** - paper/ink/bronze aesthetic on native horizontal
   chrome.
   Status: ported and rendering; polish pending (selected/hover states,
   bookmarks bar, window controls).
5. **Maximum ad blocking** - uBlock Origin (bundled by LibreWolf) + strict
   content blocking + filtering DNS (AdGuard DoH).
   Status: configured in the test profile.
6. **Speed and low memory use** - unload idle tabs, no bfcache viewers, no
   new-tab preloads, fewer content processes, no autoplay; measure with
   `memory-probe.js`.
   Status: prefs configured; measurement probe in place.

## Backlog (not a priority)

- **Nested tabs** - tab-in-tab / nested groups:
  - Split view (native) and glance previews cover "a tab inside a tab".
  - Firefox tab groups do not nest; Zen folders do (vertical Zen).
  - Truly nested tab groups would be a source-build feature (drag targets,
    collapse state, session store).

## Test profile

`E:\bench\librewolf-test-profile` (portable, disposable):
- uBlock Origin bundled
- strict content blocking, AdGuard DoH
- tab-unload and memory prefs
- MERCURY theme in `chrome/userChrome.css`

