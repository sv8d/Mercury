# Validation-Phase Environment Changes (cleanup inventory)

**Status:** for later cleanup. Nothing here is part of MERCURY's product.
**Rule:** after an architecture is approved, unused items are uninstalled/deleted
only with the user's explicit approval.

## Installed during the foundation validation (2026-12-17)

| Item | Location | Installed for | Keep after decision? |
|---|---|---|---|
| Git 2.56 | `C:\Program Files\Git` | all source builds, checkpoints | probably keep (dev tool) |
| Python 3.12 | `C:\Users\souli\AppData\Local\Programs\Python\Python312` | build scripts, depot_tools | probably keep |
| Python 3 shim | `C:\Users\souli\bin\python3.exe` | scripts that call `python3` | remove if unused |
| Node.js 26 LTS | `C:\Program Files\nodejs` | Zen/Brave build tooling, test harnesses | keep if JS UI path |
| pnpm 12 | `C:\Users\souli\AppData\Roaming\npm` | Brave build scripts | remove if Chromium path dropped |
| 7-Zip 26 | `C:\Program Files\7-Zip` | Firefox source extraction | keep (general tool) |
| Rustup | `C:\Users\souli\.cargo` | Firefox build bootstrap | remove if Firefox path dropped |
| MozillaBuild | `C:\mozilla-build` | Firefox build shell | remove if Firefox path dropped |
| depot_tools | `E:\b\depot_tools` | Chromium checkout | remove if Chromium path dropped |

## Sources and build trees

| Item | Location | Size class | Keep after decision? |
|---|---|---|---|
| Zen source | `E:\browsers\zen` | ~6 GB + engine | remove unless Zen is chosen |
| Brave core checkout | `E:\b\brave\src\brave` | multi-GB | remove unless Chromium is chosen |
| Chromium source | `E:\b\brave\src` (gclient) | ~100+ GB | remove unless Chromium is chosen |
| Zen installed test build | `E:\bench\zen-app` | ~200 MB | remove after bake-off |
| Zen test profile | `E:\bench\zen-profile` | small | remove after bake-off |
| Benchmark output | `E:\mercury\validation\results` | small | keep (evidence) |
| MERCURY test profiles | `E:\mercury_test`, `E:\bench\mercury-profile` | ~500 MB | remove after validation |
| Old MERCURY build | `E:\mercury_build2` | ~600 MB | keep until migration |

## Machine-level changes

- `git config --global safe.directory E:/mercury` (ownership exception).
- `git config --global core.longpaths true`.
- Global git identity set to `MERCURY Build <mercury-build@localhost>` for build
  checkouts; the MERCURY checkpoint commit used the repository's existing author.
- SSH key generated at `C:\Users\souli\.ssh\id_ed25519` (public key not added to
  GitHub; HTTPS credential is what pushed the checkpoint). Remove if unused.
- Brave's `checkEnvironment.js` Developer Mode check was bypassed **in the scratch
  checkout only** (`E:\b\brave\src\brave`), not in MERCURY.

## Never clean up without a second look

- `E:\mercury` (the product repository).
- `E:\mercury_build2\Release\mercury.db` and any MERCURY user profile data.
- `E:\mercury_backup` if it exists.
