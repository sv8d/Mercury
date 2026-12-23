# MERCURY — Foundation Maintenance Assessment

**Status:** validation-phase notes, 2026-12-17. Evidence-based where marked.
**Companion documents:** [BROWSER_FOUNDATION_RESEARCH.md](../docs/archive/BROWSER_FOUNDATION_RESEARCH.md) · [BROWSER_COMPARISON.md](../docs/archive/BROWSER_COMPARISON.md) · [MERCURY_TARGET_ARCHITECTURE.md](../docs/archive/MERCURY_TARGET_ARCHITECTURE.md)

Legend: **[V]** verified from source/repo, **[M]** observed on this machine during this
validation, **[U]** expected but unverified.

---

## 1. Build complexity

| Foundation | Toolchain | Checkout | Build time | Setup friction observed |
|---|---|---|---|---|
| CEF app (current MERCURY) | MSVC + CMake/Ninja + prebuilt CEF | ~1 GB | minutes | Low. Already builds on this machine. **[M]** |
| Sol-style CEF + web UI | MSVC, Node, prebuilt CEF | few GB | minutes | Low-medium. **[U]** |
| Firefox / Zen | MSVC + MozillaBuild + Rust + Clang (bootstrap) + Node | ~10+ GB source | tens of minutes to hours | High. **[M]** Missing git/Python/Node/Rust/Clang/MozillaBuild had to be installed; MozillaBuild shell and PATH handling required care. |
| Chromium / Brave | MSVC + depot_tools + Python + Node + pnpm | 100+ GB with objects | hours | Very high. **[M]** Developer Mode is required and could not be enabled without admin; long-path support also could not be enabled; the fetch is a very large download. |

**Observed facts [M]:**
- This machine had no git, Python, Node, Rust, Clang or MozillaBuild at the start; they were
  installed during validation.
- Brave's build scripts refuse to run without Windows Developer Mode
  (`AllowDevelopmentWithoutDevLicense`), which requires administrator rights. The check was
  bypassed in the scratch checkout only.
- Long-path support (`LongPathsEnabled`) is off and could not be enabled without admin; the
  Chromium checkout was moved to the shortest possible root (`E:\b`) to reduce risk.
- `vswhere.exe` is absent, so toolchain discovery must rely on environment variables
  (`vs2022_install`, `GYP_MSVS_OVERRIDE_PATH`, `DEPOT_TOOLS_WIN_TOOLCHAIN=0`).
- Zen's Firefox source download needed a retry because 7-Zip ran while the tarball was still
  locked by the download stream.

These frictions do not make either project unbuildable, but they are real and recur for every
developer and CI machine.

---

## 2. Upstream update model

| Foundation | Upstream cadence | How MERCURY would consume updates | Rebase burden |
|---|---|---|---|
| CEF | CEF branches follow Chromium; prebuilt binary releases | Bump pinned CEF, fix API breaks in MERCURY code | Low engine burden, but every missing browser feature is ours |
| Firefox / Zen | Firefox ESR (annual major, security dot releases) plus Zen releases | Follow ESR for security, re-apply MERCURY patches, merge Zen changes | Medium-high; small patch set is essential |
| Chromium / Brave | Chromium every ~4 weeks; Brave on its own train | Follow Brave's Chromium ref, re-apply MERCURY patches | High; large fork delta and frequent rebases |

**Assessment:** CEF isolates MERCURY from engine churn but not from feature work. Firefox ESR
gives the most predictable security cadence for a fork. Chromium/Brave gives the fastest
upstream innovation but the most rebase work. **[U]** for cadence details beyond the general
model; **[V]** for the existence of active upstreams.

---

## 3. Extension distribution

| Foundation | Extension model | Distribution | Risk |
|---|---|---|---|
| Firefox / Zen | Firefox WebExtensions | addons.mozilla.org; forks must handle signing | Signing policy for modified builds is the main open risk. **[U]** |
| Chromium / Brave | Chrome extensions (MV2/MV3) | Chrome Web Store works in Brave | Policy changes by Google affect the ecosystem. **[V/R]** |
| CEF (current/Sol) | Partial Chrome-Runtime extension support | No store guarantee; Sol reports "nearly complete" compatibility | Extensions are inherently partial. **[V/R]** |
| Electron (Min) | Userscripts only | None | Not a general extension browser. **[V]** |

**Assessment:** the two full-browser forks are the only options that credibly meet the
"extension support" requirement. Firefox's signing model needs a spike before commitment; it
is an open decision in the target architecture (OD-6).

---

## 4. Ongoing maintenance

| Work item | CEF app | Firefox fork | Chromium fork |
|---|---|---|---|
| Security updates | Bump CEF | Track ESR | Track Chromium/Brave |
| Patch rebase | Minimal | Moderate | Heavy |
| Browser features | MERCURY builds them | Inherited | Inherited |
| UI iteration | C++ Views (slow) or web UI (fast) | CSS/JS (fast) | C++ Views/WebUI (slow) |
| Release engineering | Own installer/updater | Own/forked | Own/forked |
| Team knowledge | C++/CEF (existing) | XUL/CSS/JS + C++ | C++/Views |

**Long-term cost driver:** for MERCURY the expensive part is not compiling the engine; it is
keeping the *product delta* (branding, design system, history controls) rebased onto a moving
upstream. That cost is minimized by a small, well-isolated patch set and a CI matrix that
builds the fork on every upstream security release.

---

## 5. What this implies for the choice

1. If MERCURY optimizes for **feature inheritance and UI velocity**, Firefox-based wins.
2. If MERCURY optimizes for **raw browser performance and Chrome-extension compatibility**,
   Chromium/Brave wins, at a higher rebase cost.
3. If MERCURY optimizes for **smallest maintenance surface**, CEF wins, but the product stays
   feature-incomplete and MERCURY keeps building browser infrastructure.
4. The current CEF app's maintenance burden is low only because it implements so little; that
   is not a sustainable advantage for the stated product.

The performance bake-off (startup, navigation, memory, idle CPU) is the remaining input
required to choose between cases 1 and 2. See `bench.ps1` and the research document.
