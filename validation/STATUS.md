# Foundation Validation — Status

> **Historical record.** This is the validation log from the foundation bake-off
> (Zen vs Brave). The decision was Firefox, and MERCURY is now a Firefox source
> build - see the root `README.md` for the current state.

Updated: 2026-12-18 (third pass)
Exit condition: we can build it, customize it, implement the defining feature,
and demonstrate acceptable performance.

## Decision (approved by user, 2026-12-18)

**Foundation: Firefox/Zen.** The Chromium/Brave path is abandoned per the
user's two criteria — (1) speed in use and RAM, (2) per-tab/per-site history
pause — with the bake-off condition retained: if measured Firefox performance
is materially worse (startup/navigation >15% slower, 20-tab RAM >25% heavier),
the decision is revisited. Brave/Chromium artifacts were deleted after the
decision (see `ENVIRONMENT_CHANGES.md`).

## Checklist

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Build validation — Firefox (Zen) | DONE | Full source build succeeded (`BUILD_EXIT=0`, binary at `obj-x86_64-pc-windows-msvc\dist\bin\zen.exe`); it launches (12 processes, 0% idle CPU). Built on the `zen_browser` branch (287 upstream patches) with the MERCURY history gate applied. |
| 2 | Build validation — Chromium (Brave) | ABANDONED (user decision 2026-12-18) | Shallow fetch succeeded; sync then hit a Brave CRLF parser bug (worked around). Path deleted before a compile was attempted; the decision no longer depends on it. Brave/Chromium trees (`E:\b\brave`, `E:\b\depot_tools`) and the run scripts/logs have been removed. |
| 3 | Performance bake-off | PARTIAL (absolute Zen numbers recorded) | Zen source build: ~931 MB WS cold / ~863 MB warm across 12 processes, 0% idle CPU (30s), Marionette-ready 761 ms cold / 615 ms warm. Window-handle timing is unavailable in this non-interactive session, so Marionette-ready is the startup proxy. The comparative bake-off is moot: the Brave path was deleted by user decision. Dev build is non-PGO, so numbers are a floor, not the release ceiling. |
| 4 | History-control prototype | DONE (verified end-to-end, user-confirmed) | Gate lives in `History::VisitURI` (the verified single choke point; ordinary navigations record in the parent via `nsDocShell::InternalAddURIVisit`, bypassing `BrowserParent::RecvVisitURI`). Shared policy: `toolkit/components/places/MercuryHistoryPolicy.h` (`mozilla/places/MercuryHistoryPolicy.h`); `BrowserParent` keeps a short-circuit with `BrowsingContext::IsPrivateBrowsing()`. Tab context menu: Pause History for This Tab / Site; per-tab attribute persisted by SessionStore. Test suite `firefox/test-history.js` on the built Zen: **ALL_PASS** (record; tab-pause excludes; cookie/localStorage/IndexedDB intact while paused; resume records; site-pause excludes; site resume records); the user confirmed the feature works in the running build. |
| 5 | UI customization prototype | DONE (Zen release binary) | MERCURY ivory/monochrome theme via `userChrome.css` on installed Zen; verified by chrome-context evaluation (`rgb(239,236,227)` surfaces) and screenshots in `ui-prototype/`. |
| 6 | Maintenance assessment | DONE | `validation/MAINTENANCE_ASSESSMENT.md`. |

## Build blockers found and resolved

1. **ATL/MFC missing** in the pre-existing `E:\VSBuildTools` (not a registered VS
   instance; the installer refuses to modify it). Resolved by installing a clean
   Build Tools at `E:\VSBuildTools2` with the C++ workload + ATL/MFC components.
2. **Broken mach venv** when `C:\Users\souli\bin\python3.exe` (a copy of
   `python.exe`, created so scripts calling `python3` resolve on Windows) is
   first on PATH. Resolved by building inside the MozillaBuild shell, whose
   bundled Python 3.12 creates a working mach site. A `pyyaml` pip constraint
   conflict (6.0.3 requested vs 6.0.5 constrained) is non-fatal.
3. **Chromium fetch reset** at ~77% of a 69.5 GiB full-history clone, after
   which gclient's recovery tried to move the existing `src/` tree and failed
   on over-long pnpm paths. Resolved by retrying with `--no-history`, which
   fetches only the pinned tag at depth 1 directly into `src/`.

## Environment note

Everything installed for this validation is inventoried in
`ENVIRONMENT_CHANGES.md`. Nothing is deleted until an architecture is chosen
and the user approves cleanup.

## Localization note (2026-12-18)

The first source build had no browser chrome labels: `document.l10n`
resolved every message to null. Cause: `browser.xhtml` links Zen FTL files
(`browser/zen-*.ftl`) that are not shipped in the engine tree; the en-US
strings live in the separate l10n checkout at `E:\browsers\zen\locales`.
One missing resource makes L10nRegistry drop the whole bundle, so all
labels disappeared, including the tab context menu. Fix: copy
`locales\en-US\browser\browser\*.ftl` into
`engine\browser\locales\en-US\browser\` and rebuild. Diagnostics:
`history-prototype/firefox/menu-debug.js` + `run-marionette-eval.ps1`.

## Top-bar (Helium-style) horizontal mode (2026-12-18, continued)

With `zen.tabs.vertical=false` (set by `run-mercury-test.ps1` /
`capture-window.ps1`), the window uses a Chrome/Helium-style two-row top:
row 1 = the tab strip (tabs + workspace container), window controls at
top-right; row 2 = nav buttons + full-width omnibox.

Source changes (engine tree, recorded in
`validation/history-prototype/firefox/PATCH_PLAN.md`):

- `zen/common/modules/ZenVerticalTabsManager.mjs`: `isSidebarExpanded`
  is no longer forced true when tabs are horizontal (it was clamping the
  toolbox to the collapsed-sidebar max-width, which kept the whole top
  row trapped in the old sidebar width).
- `zen/common/modules/ZenVerticalTabsManager.mjs` + `zen/spaces/ZenSpace.mjs`:
  the workspace XUL containers (`.workspace-arrowscrollbox`,
  `.zen-workspace-tabs-section`) are created/updated with the tab-strip
  orientation (they are created vertical, which CSS cannot override).

Theme (`validation/theme/userChrome.css`): the horizontal-mode rules are
consolidated into one `@media not -moz-pref("zen.tabs.vertical")` block;
it un-clamps the toolbox, lets `#navigator-toolbox`/`#titlebar`/
`#TabsToolbar` span the window, hides the leftover sidebar chrome,
lays the workspace containers inline (position static), and marks the
top-row backgrounds as window-drag regions while keeping the controls
non-draggable. Probes: `validation/history-prototype/firefox/geometry-probe.js`,
`dump-tree-probe.js`, `width-rules-probe.js` (chrome-context Marionette
socket probes).

Measured geometry (1280x928 window, horizontal prefs): toolbox/titlebar/
TabsToolbar span x=0..1280; `#tabbrowser-tabs` spans x=0..1279 at the
top row (y=1..45); `zen-workspace` flows inline at the start of that row
(x=0) and the first tab sits at x=12 (y=4, ~100x30 for "New Tab", content-sized,
single-line label); nav-bar row y=38..76 with the omnibox (x=123, w=1651
at 1920 wide). Tab strip row is 36px tall (`#tabbrowser-tabs` min-height
44px from browser CSS overridden to 0), pills 30px.

Note (2026-12-18): the tabs initially rendered centered in the strip.
Cause: `#tabbrowser-arrowscrollbox` keeps `orient="vertical"` (column)
in horizontal mode, and the theme's `align-items: center` on it centered
its child `zen-workspace` horizontally. Fix in `userChrome.css`:
`#tabbrowser-arrowscrollbox { align-items: flex-start; justify-content:
flex-start; }` (measured tab x went 564 -> 55). Follow-up polish in the
same block: `.zen-tab-sublabel` hidden (single-line labels; it rendered
as a clipped second line under the tab title), `.titlebar-spacer` hidden
(the 40px pre/post-tabs spacer band at the left edge),
`.pinned-tabs-container-separator` hidden (its close button was squeezed
into a 6px sliver painting a stray chevron glyph at the corner; nav-bar
buttons verified unclipped and non-overlapping in both profiles -- back
0-29, forward 29-59, reload 59-89; later re-measured at 1920 wide after the
Helium spacing pass: back 6-36, forward 36-66, reload 66-96 with the nav
target inset 6px), tabs restyled as Helium-style pills
(content-sized rounded rectangles touching with no gap -- first pill inset
6px by section padding; inactive tabs are borderless (text only, like
Helium), the selected tab a raised pill (no hairline/bronze edge; 10px
radius), a short
centered separator before the new-tab button; the strip band runs a step
darker than the toolbar row with a bronze accent rule between them
(echoing the reference's colored underline); hover gets the raised
fill and the x shows only on the active pill (painted via ::before --
the stock list-style-image icon resource is missing in this source
import); nav buttons
are 30px wide, the address field is a rounded filled pill starting
just after a 10px spring past the reload button, with no divider after
the identity icon, like the reference;
vertically centered in a compact 36px row),
toolbar-button hovers replaced with 26px rounded squares (8px radius)
centered on the icon (they
were full-button slabs painting beside the glyph), the new-tab button
pulled tight to the last tab, and tabs set to a
content-sized width (`flex: 0 1 auto`, max 240px, overriding Zen's flex-grow:100).
Tab groups: Zen's `.tab-group-container` is a column block built for the
sidebar strip, so grouped tabs stacked on top of each other (y=-10/20 for
two tabs, icons overlapping labels). In horizontal mode it is flattened
with `display: contents` and the group label renders as an inline 20px
chip before the group's tabs (measured: chip x=108 w=60, tabs at y=5
h=30 like normal tabs).
Vertical-strip parity pass (features Zen only styles for the sidebar,
converted in the horizontal block): essentials render inline as 30x30
icon squares (label/close/reset hidden, hover/selected fills kept);
pinned tabs section flows as a row instead of a column; Zen folders
(`zen-folder`) are a row with the folder icon + label as a chip and their
tabs inline; the workspace tab sections are pinned to 30px and shifted
into the 36px strip (`transform: translateY(-15px)`, because the workspace
arrowscrollbox is a 6px XUL scrollport pinned to the bottom of the row and
clips its content -- `overflow: visible` restores painting); tab content is
30px tall; tab labels clip with ellipsis instead of overflowing across
neighbouring tabs; collapsed folders/groups hide their tabs (the
`[hidden]` container is respected and collapsed groups hide non-selected
tabs, verified 3->0->3 and 2->0->2 visible tabs on label click/collapse/
expand); split view renders inline as a 219px wrapper with two 109px tabs
at y=3 (verified); favicon-to-label spacing is 6px and the folder reset
button appears only on hover. Remaining vertical-biased areas not yet converted:
glance tabs, the workspace switcher and sidebar expand/
collapse chrome (the latter hidden in horizontal mode by design).
Horizontal strip geometry is also corrected from source in
`ZenVerticalTabsManager.mjs` (`_mercuryScheduleHorizontalLayout` /
`_mercuryHorizontalTabsLayout`, only when `zen.tabs.vertical=false`): it
constrains the arrowscrollbox's shadow scrollbox (`min-width:0;
max-width:100%`) so overflowing tabs scroll natively, and measures each
workspace section, shifting it into the 36px strip with an accumulated
`translateY` (target top 3px) so the row is independent of Zen's XUL
scrollbox quirks. The strip chain is kept window-width in CSS while
`#tabbrowser-arrowscrollbox` scrolls horizontally (scrollbar hidden).
Probes:
`validation/history-prototype/firefox/center-probe.js`,
`arrowbox-rules-probe.js`, `tab-probe.js`, `nav-probe.js`,
`corner-probe.js`, `hover-probe.js`, `plus-probe.js`, `hover2-probe.js`; captures
`ui-prototype/capture-v53-left.png`, `capture-v54-tabs.png`,
`capture-v55-nav.png`, `capture-v56-corner.png`,
`capture-v57-highlights.png`, `capture-v58-roundhover.png`,
`capture-v59-pilltabs.png`, `capture-v60-fitTabs.png`,
`capture-v61-tightgap.png`, `capture-v62-nogap.png`,
`capture-v63-compact.png`, `capture-v64-heliumcopy.png`,
`capture-v65-tight.png`, `capture-v66-tightclose.png`,
`capture-v67-helium2.png`, `capture-v68-helium3.png`,
`capture-v69-clean.png`, `capture-v70-shorter.png`,
`capture-v71-shorter2.png`, `capture-v72-noident.png`,
`capture-v73-nodivider.png`, `capture-v74-cleanstrip.png`,
`capture-v75-gaps.png` (+ `hover-back2-mercury.png`,
`hover-reload2-mercury.png`), `capture-v76-tabmatch.png`,
`capture-v77-cleanprofile.png`, `capture-v78-autotabs.png`,
`capture-v79-two.png`, `capture-v80-two.png`,
`capture-group-probe.png`, `capture-v81-session.png`,
`capture-v82-overflow.png`, `capture-v83-maxcontent.png`,
`capture-v84-labelclip.png`, `capture-demo-strip.png`.

Vertical mode (`zen.tabs.vertical=true`, default) was re-checked with
`run-vertical-eval.ps1`: the sidebar layout is intact (toolbox 186px
wide column, workspace arrowscrollbox in that column, nav-bar beside
it), and the workspace `orient` now matches the tab-strip axis in both
modes. The history-gate suite (which runs in vertical mode) still
reports ALL_PASS.
