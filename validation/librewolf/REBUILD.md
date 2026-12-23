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
9. **Sidebery**: rebuild the fork (`E:\browsers\sidebery`: `npm run build.styles`
   then `npm run build.ext`) and install it with
   `validation\librewolf\finalize-sidebery.ps1` (it also bundles it as a
   distribution extension in the build output).
10. Update the desktop shortcut to the new `firefox.exe` if the tree moved.

Practical cadence: security releases land every 4 weeks (plus occasional
chemspills). Rebuilding is a ~1 hour job on this machine (longer with LTO) and
can run in the background while the current build keeps working.
