# Foundation Validation — Status

Updated: 2026-12-17 (during build phase)
Exit condition: we can build it, customize it, implement the defining feature,
and demonstrate acceptable performance.

## Checklist

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Build validation — Firefox (Zen) | IN PROGRESS | Source imported (287 patches on `zen_browser`), bootstrap OK, compile running after ATL/MFC fix (see below). |
| 2 | Build validation — Chromium (Brave) | IN PROGRESS | brave-core checked out; first full-history Chromium fetch failed at ~77% (network reset). Retry running with `--no-history` (depth-1 fetch of the pinned tag). |
| 3 | Performance bake-off | HARNESS READY, NOT YET RUN | `validation/bench.ps1` smoke-tested on current MERCURY: 543 ms to window, 6 processes, ~267 MB working set, 0% idle CPU. Full Zen-vs-Brave runs wait for both builds on an otherwise idle machine. |
| 4 | History-control prototype | DESIGN COMPLETE, IMPLEMENTATION PENDING BUILD | Gate identified in parent process (`BrowserParent::RecvVisitURI` → Places); patch plan in `history-prototype/firefox/PATCH_PLAN.md`. Applies after the stock Zen build succeeds, so failures are attributable. |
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
