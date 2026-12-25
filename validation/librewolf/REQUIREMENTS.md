# MERCURY requirements

Base: Firefox 162 built from source (`E:\browsers\firefox-src\firefox-162.0`),
MERCURY branding, theme and chrome JS in `validation/librewolf/`.

## Priority (the six)

1. **Tab groups** - Sidebery (forked) is the tab manager: tree with groups and
   nested tabs, plus flat panels acting as groups; the native vertical strip
   is hidden. Native Firefox tab groups remain available when the horizontal
   strip is shown. The tab menu can unload a whole group/branch/panel and
   pause history for it (see 2/3). Recently-closed tabs live in the trash
   button panel (bronze when non-empty), seeded from the session store.
   Status: DONE (fork installed permanently).
2. **Pause history per tab, site or group** - implemented in the browser:
   - C++ gate in `History::VisitURI` with the shared policy
     `toolkit/components/places/MercuryHistoryPolicy.h`
     (`mozilla/places/MercuryHistoryPolicy.h`).
   - Native per-tab hook in `BrowserParent::RecvVisitURI`.
   - UI in `chrome-js/mercury.uc.js`: Pause History for This Tab / This Site in
     the tab context menu and in the page context menu, with dashed tab
     indicators (dashed address pill while Sidebery owns the tab list).
   - Per-tab pause persists by URL (`mercury.history.paused_tabs`) across
     tab close and restarts until explicitly unpaused.
   - Group pause: the Sidebery fork writes a `mercuryPauseGroup` tab session
     value per tab; chrome JS polls it (3s) and applies/clears the real
     pause (resume writes a tombstone). New tabs in a paused panel inherit.
   - Opener inheritance: tabs opened from a paused tab (link click,
     target=_blank) are paused while the opener is.
   - Enforcement matches visits by exact URL for per-tab pause (host
     matching deleted other tabs' visits on the same host - fixed).
   Status: VERIFIED (`history-pause-probe.js`, `pause-probe.js`,
   `pause-persist-probe.js`, `group-pause-probe.js`, `inherit-probe.js`,
   `search-drop-probe.js`).
3. **Hibernate / shut off unused tabs** - "Hibernate Tab / Other Tabs / Group"
   in both context menus, "Unload group/branch" in Sidebery's tab menu, plus
   unload-on-low-memory. Calm tuning: idle unload after 30 min
   (`browser.tabs.min_inactive_duration_before_unload=1800000`), memory
   watchdog budget 6 GB discarding at most 5 tabs per minute.
   Status: VERIFIED (`rcl-probe.js` for the recently-closed highlight).
4. **The MERCURY theme** - paper/ink/bronze token mapping in `userChrome.css`
   and `userContent.css`: halftone dither, serif/mono type, seamless chrome,
   ink mode toggle, compact one-row chrome (window controls in the nav row),
   bookmarks toolbar. Favicon/logo has paper, ink and roman versions
   (masters `favicon-*.png` in the repo root) with a Logo toolbar setting:
   pref `mercury.favicon.variant` = auto (default, follows mode) / paper /
   ink / roman; the taskbar/shortcut ICO is statically roman.
   Status: implemented; visual polish is ongoing.
5. **Maximum ad blocking** - uBlock Origin + strict content blocking +
   filtering DNS (AdGuard DoH, `network.trr.mode=2`).
   Status: configured in the profile.
6. **Speed and low memory use** - process cap, no bfcache viewers, no
   preloads, lazy restore, calm discard tuning (30 min idle unload, 6 GB
   watchdog budget), LTO build, optimized build.
   Measured: ~700 MB clean baseline vs 886 MB stock LibreWolf, ~146 ms median
   startup.
   Status: measured with `memory-probe.js`.

## Extras

- **Glance** - floating link preview (`Open in Glance` in the link context
  menu, Alt+Click, Esc to close).
- **Alt+Arrow tab switching** - walks the tab list in tree order.

## Backlog (not a priority)

- **Nested tabs** - tab-in-tab / nested groups: glance covers "a tab inside a
  tab"; true nesting is source work (drag targets, collapse state, session
  store).

## Test profile

`E:\bench\mercury-built-profile` - deployed by `run-mercury-built.ps1`:
- Sidebery fork (themed, dense, JetBrains Mono Nerd Font, favicon variants)
- uBlock Origin, strict content blocking, AdGuard DoH
- tab-unload and memory prefs (calm: 30 min idle, 6 GB watchdog)
- MERCURY theme + chrome JS via fx-autoconfig
