<p align="center">
  <img src="favicon-roman.png" alt="MERCURY logo" width="128" height="128">
</p>

<h1 align="center">MERCURY</h1>

<p align="center">
  <strong>Speed without compromise.</strong><br>
  A personalized browser built from Firefox source: MERCURY branding, a paper/ink<br>
  theme, a native history-pause gate, a Sidebery-based tab manager and a few<br>
  chrome-level conveniences (glance previews, compact one-row chrome).
</p>

<p align="center">
  <img src="docs/assets/screenshot-paper.jpg" alt="MERCURY browser in paper mode" width="900">
</p>

<table>
  <tr>
    <td align="center">
      <img src="docs/assets/screenshot-ink.jpg" alt="MERCURY browser in ink mode" width="460"><br>
      <sub>Ink mode</sub>
    </td>
    <td align="center">
      <img src="docs/assets/screenshot-sidebar.jpg" alt="Sidebery tab tree in paper mode" width="300"><br>
      <sub>Sidebery tab tree (paper mode)</sub>
    </td>
  </tr>
</table>

---

## Download

**[MERCURY-Setup.exe](https://github.com/sv8d/Mercury/releases/latest/download/MERCURY-Setup.exe)**
(Windows 10/11, 64-bit, per-user install, no admin needed)

The installer is unsigned, so SmartScreen may warn on first run: choose
**More info**, then **Run anyway**. Your profile is seeded at
`%LOCALAPPDATA%\MERCURY\profile` on first install and kept on uninstall
(the uninstaller offers to delete it). Source and build instructions are
below; the installer sources live in `installer/`.

---

## Where things are

| Item | Path |
|------|------|
| Source tree + build | `E:\browsers\firefox-src\firefox-162.0` (`obj-mercury\dist\bin\firefox.exe`) |
| Browser profile | `E:\bench\mercury-built-profile` |
| Sidebery fork | `E:\browsers\sidebery` (`dist\sidebery-5.7.0.zip`) |
| This repo | `E:\mercury` |

## What is inside

Six priorities, all implemented in the current build:

1. **Tab groups / tab management** - Sidebery (forked, MIT) is the tab manager:
   a tree with groups, and it replaces the native vertical tab strip. The fork
   carries the MERCURY theme (paper/ink palette, halftone dither, dense rows,
   bronze active outline, JetBrains Mono Nerd Font shipped inside the addon).
   Panels act as flat groups; the tab menu can unload a whole group/branch and
   pause history for a whole group (see below). A recently-closed panel
   (bronze trash button at the sidebar bottom) reopens closed tabs, seeded
   from the session store at startup.
2. **Pause history per tab, site or group** - enforced in the browser itself,
   not by a script afterwards: a C++ gate in `History::VisitURI` (single choke
   point for recorded visits, shared policy in
   `toolkit/components/places/MercuryHistoryPolicy.h`) plus a native per-tab
   hook in `BrowserParent::RecvVisitURI`. UI lives in `mercury.uc.js`: pause
   items in the tab context menu and in the page context menu (dashed tab
   indicator; dashed address pill while Sidebery owns the tab list). Per-tab
   pause persists by URL across tab close/restart; Sidebery group pause and
   opener inheritance (tabs opened from a paused tab are paused too) bridge
   through tab session values synced by the chrome module.
3. **Hibernate / shut off unused tabs** - Hibernate Tab / Other Tabs / Group
   commands in both context menus, "Unload group/branch" in Sidebery's tab
   menu, on top of native discard. Tuning is intentionally calm: idle tabs
   unload after 30 min, the memory watchdog (6 GB budget) discards at most
   5 tabs per minute.
4. **The MERCURY theme** - paper/ink/bronze in `userChrome.css` / `userContent.css`
   as a token mapping over the native design system (shapes and behaviour stay
   Firefox's): halftone dither, serif/mono type, seamless chrome-to-page look,
   ink mode toggle, compact one-row chrome with the window controls in the nav
   row, bookmarks toolbar. Favicon/logo comes in paper, ink and roman
   versions with a Logo toolbar setting (auto follows the mode).
5. **Maximum ad blocking** - strict content blocking + uBlock Origin +
   filtering DNS (AdGuard DoH).
6. **Speed and low memory** - process cap, no bfcache viewers, no preloads,
   lazy restore, discard tuning, LTO build. Measured ~700 MB clean baseline
   (stock LibreWolf: 886 MB) and ~146 ms median startup.

Extras:

- **Glance** - a floating preview of a link over the page: right-click a link
  (Open in Glance), Alt+Click, or open one and press Esc to close. Back /
  forward / reload, "open in tab".
- **Alt+Arrow tab switching** - Alt+Up/Down/Left/Right walk the tab list in
  tree order (Alt+Left/Right no longer do back/forward while Sidebery manages
  tabs).
- **Compact chrome** - native compact density, one slim titlebar row, the
  sidebar panel header removed in Sidebery mode, History/Passwords toolbar
  buttons since the sidebar launcher rail is hidden.
- **Favicon variants** - paper/ink/roman logos (masters in the repo root);
  the Logo toolbar button cycles Auto (=follow mode) / Paper / Ink / Roman.
  The taskbar/shortcut ICO is statically roman.
- **Recently closed tabs** - bronze trash button at the sidebar bottom lists
  closed tabs (seeded from the session store); click to reopen.

## Using it

`validation\librewolf\run-mercury-built.ps1` deploys the theme and chrome JS
into the profile and launches the built browser (it also regenerates the
profile's `user.js` prefs).

## Building it

See `validation\librewolf\REBUILD.md` - short version: apply
`validation\librewolf\patches\apply-mercury-patches.ps1` to the source tree,
then `mach build` with the MozillaBuild toolchain in PATH (stop the browser
first - the linker needs the DLLs unlocked).

## Testing

`validation\librewolf\run-all-tests.ps1` for the regression suite;
`validation\librewolf\capture-built-firefox.ps1 -Probe -ProbeScript <name>.js`
for one-off automated checks (see `validation\TESTING.md`).

## Documentation map

| Document | Purpose |
|----------|---------|
| [README.md](README.md) | This file - the entry point. |
| [validation/librewolf/REQUIREMENTS.md](validation/librewolf/REQUIREMENTS.md) | The six priorities and their current status. |
| [validation/librewolf/REBUILD.md](validation/librewolf/REBUILD.md) | Rebuilding after a Firefox security release. |
| [validation/librewolf/BRANDING.md](validation/librewolf/BRANDING.md) | How MERCURY branding is applied to the source build. |
| [validation/TESTING.md](validation/TESTING.md) | How to launch and test the build. |
| [validation/STATUS.md](validation/STATUS.md) | Historical: the foundation validation record (Firefox chosen over Chromium). |
| [docs/archive/](docs/archive/) | Historical design documents from the earlier CEF prototype and the browser research - superseded, kept for the record. |

## Working agreements

- Research before implementation; no engine or approach commitment without validation.
- Never fabricate functionality - documentation reflects verifiable facts, and
  performance claims require measurements.
- Keep the browser runnable; deliver incrementally.

