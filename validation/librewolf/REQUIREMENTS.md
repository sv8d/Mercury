# MERCURY requirements (LibreWolf branch)

Base: LibreWolf portable 162.0-1 (`E:\browsers\librewolf`), MERCURY theme in
`validation/librewolf/userChrome.css`.

## Priority (the six)

1. **Tab groups** - native Firefox/LibreWolf tab groups.
   Status: available natively.
2. **Pause history per tab or site** - port the MERCURY Places patch
   (`History::VisitURI` hook + `MercuryHistoryPolicy` + per-tab/per-site
   pause) to a LibreWolf source build.
   Status: blocked on source-build setup (Zen build has it, ALL_PASS).
3. **Hibernate / shut off unused tabs** - native tab unloading under memory
   pressure plus manual discard; add a "Discard Tab" context-menu item in the
   source build.
   Status: unloading prefs configured; manual discard via about:processes or
   an extension until the source build lands.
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
