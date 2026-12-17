# Foundation Validation — Status

Updated: 2026-12-18 (second pass)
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
| 1 | Build validation — Firefox (Zen) | IN PROGRESS | Source imported (287 patches on `zen_browser`), bootstrap OK. Compile restarted after the ATL/MFC + MozillaBuild-shell fixes. First full compile attempt failed at ~20 min in on a corrupt `libdav1d` object (`lld-link: unknown file type`, likely leftover from the killed run); the libdav1d objdir will be removed and the build restarted. |
| 2 | Build validation — Chromium (Brave) | ABANDONED (user decision 2026-12-18) | Shallow fetch succeeded; sync then hit a Brave CRLF parser bug (worked around). Path deleted before a compile was attempted; the decision no longer depends on it. Brave/Chromium trees (`E:\b\brave`, `E:\b\depot_tools`) and the run scripts/logs have been removed. |
| 3 | Performance bake-off | HARNESS READY, NOT YET RUN | `validation/bench.ps1` smoke-tested on current MERCURY: 543 ms to window, 6 processes, ~267 MB working set, 0% idle CPU. Full Zen-vs-Brave runs wait for both builds on an otherwise idle machine. |
| 4 | History-control prototype | GATE MOVED TO VERIFIED CHOKE POINT, REBUILD IN PROGRESS | A probe proved ordinary navigations record history in the parent via `nsDocShell::InternalAddURIVisit` → `History::VisitURI`, bypassing `BrowserParent::RecvVisitURI`. The gate now lives in `History::VisitURI` (shared policy header `toolkit/components/places/MercuryHistoryPolicy.h`, exported as `mozilla/places/MercuryHistoryPolicy.h`); `BrowserParent` keeps a short-circuit with the private-browsing check (`BrowsingContext::IsPrivateBrowsing()`). Controls: `mercury.history.tab_paused`, `mercury.history.paused_sites` (host match), `mercury.history.pause_all`. Fixture + Marionette test + gate probe ready. |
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
