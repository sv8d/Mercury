# MERCURY requirements

Base: Firefox 162 built from source (`E:\browsers\firefox-src\firefox-162.0`),
MERCURY branding, theme and chrome JS in `validation/librewolf/`.

## Priority (the six)

1. **Tab groups** - Sidebery (forked) is the tab manager: tree with groups and
   nested tabs; the native vertical strip is hidden. Native Firefox tab groups
   remain available when the horizontal strip is shown.
   Status: DONE (fork installed permanently).
2. **Pause history per tab or site** - implemented in the browser:
   - C++ gate in `History::VisitURI` with the shared policy
     `toolkit/components/places/MercuryHistoryPolicy.h`
     (`mozilla/places/MercuryHistoryPolicy.h`).
   - Native per-tab hook in `BrowserParent::RecvVisitURI`.
   - UI in `chrome-js/mercury.uc.js`: Pause History for This Tab / This Site in
     the tab context menu and in the page context menu, with dashed tab
     indicators.
   Status: VERIFIED (`history-pause-probe.js`, `pause-probe.js`).
3. **Hibernate / shut off unused tabs** - "Hibernate Tab / Other Tabs / Group"
   in both context menus, plus unload-on-low-memory and discard prefs.
   Status: VERIFIED.
4. **The MERCURY theme** - paper/ink/bronze token mapping in `userChrome.css`
   and `userContent.css`: halftone dither, serif/mono type, seamless chrome,
   ink mode toggle, compact one-row chrome (window controls in the nav row),
   bookmarks toolbar.
   Status: implemented; visual polish is ongoing.
5. **Maximum ad blocking** - uBlock Origin + strict content blocking +
   filtering DNS (AdGuard DoH, `network.trr.mode=2`).
   Status: configured in the profile.
6. **Speed and low memory use** - process cap, no bfcache viewers, no
   preloads, lazy restore, discard tuning, LTO build, optimized build.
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
- Sidebery fork (themed, dense, JetBrains Mono Nerd Font)
- uBlock Origin, strict content blocking, AdGuard DoH
- tab-unload and memory prefs
- MERCURY theme + chrome JS via fx-autoconfig
