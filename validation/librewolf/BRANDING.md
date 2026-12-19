# MERCURY branding (Firefox source build)

Applies to the Firefox 162 source tree in `E:\browsers\firefox-src\firefox-162.0`.

1. `browser/branding/mercury` is a copy of `browser/branding/nightly`.
2. `locales/en-US/brand.ftl` renames the brand:
   - `-brand-shorter-name`, `-brand-short-name`, `-brand-shortcut-name`,
     `-brand-full-name`, `-brand-product-name`, `-vendor-short-name` = `MERCURY`.
3. Icons replaced from `validation/librewolf/branding` (the ☿ mercury glyph on
   paper, generated with System.Drawing):
   - `firefox.ico`, `firefox64.ico` (Windows app icon)
   - `default16/32/48/64/128/256.png`
   - `content/about-logo.png`, `content/about-logo@2x.png`
   - `content/about-wordmark.svg` (MERCURY serif wordmark, bronze)
4. `mozconfig`: `ac_add_options --with-branding=browser/branding/mercury`
5. Rebuild: `mach build --jobs 8`.

Runtime chrome theming is separate (`validation/librewolf/userChrome.css`,
`userContent.css`, `chrome-js/mercury.uc.js` via fx-autoconfig).
