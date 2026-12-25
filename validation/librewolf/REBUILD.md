# Rebuilding MERCURY after a Firefox/LibreWolf security update

The MERCURY Browser is a source build (`E:\browsers\firefox-src\firefox-162.0`),
so it does **not** update itself. When Firefox ships a security release:

1. **Check for a new release** (Firefox versions are listed on
   https://archive.mozilla.org/pub/firefox/releases/).
2. **Download the matching source**: `firefox-<version>.source.tar.xz` from
   `https://archive.mozilla.org/pub/firefox/releases/<version>/source/`.
3. **Extract** into `E:\browsers\firefox-src\` (keep the old tree until the new
   build is verified).
4. **Copy `mozconfig`** and the build script settings from the previous tree.
   The mozconfig carries the MERCURY build options:
   - `ac_add_options --with-branding=browser/branding/mercury`
   - `ac_add_options --enable-optimize`
   - `ac_add_options --enable-lto`
   - `export MOZ_REQUIRE_SIGNING=` (allows the unsigned Sidebery fork)
5. **Re-apply the MERCURY patches** (idempotent):
   `powershell -ExecutionPolicy Bypass -File validation\librewolf\patches\apply-mercury-patches.ps1 -Src <new tree>`
   This applies the Places history gate and the Alt+Click glance hook in
   `ClickHandlerParent.sys.mjs`. (The native per-tab gate in
   `dom/ipc/BrowserParent.cpp` is a manual edit; see the commit that added it
   if it needs re-doing.)
6. **Build** from a shell with the MozillaBuild toolchain in PATH:
   `mach build --jobs 8` (stop any running MERCURY first - the linker needs
   the DLLs unlocked).
7. **Verify** with the regression suite:
   `powershell -ExecutionPolicy Bypass -File validation\librewolf\run-all-tests.ps1 -Full`
8. **Profile assets** (theme, userContent, chrome JS, autoconfig) live in
   `validation/librewolf/` and are deployed by `run-mercury-built.ps1`.
9. **Sidebery**: rebuild the fork (`E:\browsers\sidebery`: `npm run build.scripts`,
   `npm run build.styles`, `npm run build.copy`, then `npm run build.ext`)
   and install it with `validation\librewolf\finalize-sidebery.ps1` (it also
   bundles it as a distribution extension in the build output).
10. Update the desktop shortcut to the new `firefox.exe` if the tree moved.

Icon-only changes: regenerate branding first (`validation\librewolf\branding\make-logo.ps1`,
then `make-favicon.ps1` from the `favicon-*.png` masters), then touch
`browser\app\splash.rc` and `browser\app\desktop-launcher\desktop-launcher.rc`
before `mach build` - incremental builds otherwise reuse the stale exe icon
resource and never relink it.

Windows shell notes:

- The exe is not an installer build, so its taskbar AppUserModelID is the
  install-directory hash stored in
  `HKCU\Software\Mozilla\Firefox\TaskBarIDs`. Register the display name
  under `HKCU\Software\Classes\AppUserModelId\<hash>` (`DisplayName=MERCURY`)
  or pins/grouping fall back to stale "Firefox Nightly" metadata.
- A taskbar pin created from the running app carries **no arguments** and
  opens the default profile instead of the MERCURY one. Edit the pinned
  `.lnk` (`%APPDATA%\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\`)
  to add `-profile "E:\bench\mercury-built-profile" -no-remote`.
- Stale desktop/taskbar icons after an icon change: clear the shell icon
  cache (delete `%LOCALAPPDATA%\IconCache.db` and `...\Microsoft\Windows\Explorer\iconcache_*.db`,
  restart Explorer) - `ie4uinit -show` alone is not enough.

Practical cadence: security releases land every 4 weeks (plus occasional
chemspills). Rebuilding is a ~1 hour job on this machine (longer with LTO) and
can run in the background while the current build keeps working.
