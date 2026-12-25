# MERCURY branding (Firefox source build)

Applies to the Firefox 162 source tree in `E:\browsers\firefox-src\firefox-162.0`.

Identities, generated from the masters in `E:\mercury` by the scripts in
`validation/librewolf/branding/` (System.Drawing, no external tools):

- **Favicon / logo, three user masters** - `favicon-paper.png`,
  `favicon-ink.png`, `favicon-roman.png` (512px squares) - `make-favicon.ps1`:
  - `default16/32/48/64/128.png` in the branding jar (paper, static fallback)
  - `firefox.ico` + `firefox64.ico` (roman, static - Windows taskbar)
  - `about-logo*.png` (paper/ink) and the `about.png` card (roman)
  - base64 data URIs embedded in `mercury.uc.js` (favicon variant setting:
    pref `mercury.favicon.variant` = auto/paper/ink/roman, auto follows the
    ink/paper mode; the Sidebery fork mirrors it via a window session value)
  - Sidebery assets `src/assets/favicons/` (48px)
  - standalone `mercury-paper.ico` / `mercury-ink.ico` / `mercury-roman.ico`
    (for the desktop shortcut's icon location; taskbar uses the exe's roman ICO)
  Masters are trimmed of transparent borders (2% margin) in `Load-Square` so
  the artwork fills the frame at every size. Beware editing `Save-IcoFrom`:
  PowerShell unrolls `byte[]` on function return - cast with `[byte[]]` or
  icons silently truncate to the header.
- **App/window icon sizes** - `default22/24/256.png` and the serif wordmark
  (`about-wordmark.svg`) from the winged helmet (`logo.png`) - `make-logo.ps1`.
- **ASCII planet** - retained only as a reference renderer in
  `make-ascii-logo.ps1`; its outputs were superseded by `make-favicon.ps1`.

Run order when regenerating: `make-logo.ps1`, then `make-favicon.ps1`.

1. `browser/branding/mercury` is a copy of `browser/branding/nightly`.
2. `locales/en-US/brand.ftl` renames the brand:
   - `-brand-shorter-name`, `-brand-short-name`, `-brand-shortcut-name`,
     `-brand-full-name`, `-brand-product-name`, `-vendor-short-name` = `MERCURY`.
3. `mozconfig`: `ac_add_options --with-branding=browser/branding/mercury`
4. Rebuild: `mach build --jobs 8` (stop the browser first - the linker needs
   the DLLs unlocked). For icon-only changes, touch `browser\app\splash.rc`
   and `browser\app\desktop-launcher\desktop-launcher.rc` first or the exe
   keeps its stale icon resource.
5. Taskbar identity: the portable build's AppUserModelID is the install hash
   in `HKCU\Software\Mozilla\Firefox\TaskBarIDs`; register
   `DisplayName=MERCURY` under `HKCU\Software\Classes\AppUserModelId\<hash>`
   so pins and grouping show MERCURY (see REBUILD.md shell notes).

Runtime chrome theming is separate (`validation/librewolf/userChrome.css`,
`userContent.css`, `chrome-js/mercury.uc.js` via fx-autoconfig).
