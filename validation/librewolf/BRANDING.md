# MERCURY branding (Firefox source build)

Applies to the Firefox 162 source tree in `E:\browsers\firefox-src\firefox-162.0`.

The mark is the winged helmet (`E:\mercury\logo.png`, white line art on
transparency), recolored to the MERCURY palette by
`validation/librewolf/branding/make-logo.ps1` (reproducible: System.Drawing,
no external tools). For the small sizes the generator uses a solid silhouette
(flood-filled interior) because the hairlines vanish below ~48px.

1. `browser/branding/mercury` is a copy of `browser/branding/nightly`.
2. `locales/en-US/brand.ftl` renames the brand:
   - `-brand-shorter-name`, `-brand-short-name`, `-brand-shortcut-name`,
     `-brand-full-name`, `-brand-product-name`, `-vendor-short-name` = `MERCURY`.
3. Icons generated from the mark (paper tile + bronze helmet):
   - `default16/22/24/32/48/64/128/256.png`
   - `firefox.ico` (16-256), `firefox64.ico` (16-64)
   - `content/about-logo.png`, `content/about-logo@2x.png` (transparent)
   - `content/about-logo-private.png`, `@2x` (ivory mark, dark private page)
   - `content/about-wordmark.svg` (MERCURY serif wordmark, bronze)
4. `mozconfig`: `ac_add_options --with-branding=browser/branding/mercury`
5. Rebuild: `mach build --jobs 8` (stop the browser first - the linker needs
   the DLLs unlocked).

Runtime chrome theming is separate (`validation/librewolf/userChrome.css`,
`userContent.css`, `chrome-js/mercury.uc.js` via fx-autoconfig).
