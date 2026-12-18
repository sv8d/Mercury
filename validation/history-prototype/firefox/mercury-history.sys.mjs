/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * MERCURY history policy (prototype).
 *
 * This module is the JS half of the history gate. The C++ gate in
 * dom/ipc/BrowserParent.cpp consults three prefs this service maintains:
 *
 *   mercury.history.paused_sites  (string, comma-separated site hosts)
 *   mercury.history.pause_all     (bool, global pause)
 *   mercury.history.tab_paused    (bool, the current tab's pause state)
 *
 * Precedence (enforced in C++):
 *   private browsing > tab pause > site pause > global pause > record.
 *
 * Nothing here touches cookies, logins, or site storage. Pausing only
 * stops Places from recording the visit.
 */

const PREF_PAUSED_SITES = "mercury.history.paused_sites";
const PREF_PAUSE_ALL = "mercury.history.pause_all";
const TAB_ATTR = "mercury-history-paused";

export var MercuryHistory = {
  /** Normalizes a URI to its registrable domain (eTLD+1), or "" if none. */
  domainOf(uri) {
    try {
      const host = uri && uri.host;
      if (!host) {
        return "";
      }
      return Services.eTLD.getBaseDomainFromHost(host) || host;
    } catch {
      return "";
    }
  },

  /** Current paused-site list (array of registrable domains). */
  pausedSites() {
    return Services.prefs
      .getStringPref(PREF_PAUSED_SITES, "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  },

  /** Persists the paused-site list. */
  setPausedSites(domains) {
    const clean = [...new Set(domains.map((d) => d.toLowerCase()).filter(Boolean))];
    Services.prefs.setStringPref(PREF_PAUSED_SITES, clean.join(","));
  },

  isSitePaused(domain) {
    return domain !== "" && this.pausedSites().includes(domain.toLowerCase());
  },

  /** Adds or removes a registrable domain. Returns the new paused state. */
  toggleSite(domain) {
    const sites = this.pausedSites();
    const at = sites.indexOf(domain.toLowerCase());
    if (at >= 0) {
      sites.splice(at, 1);
    } else {
      sites.push(domain.toLowerCase());
    }
    this.setPausedSites(sites);
    return this.isSitePaused(domain);
  },

  pause_all(enabled) {
    Services.prefs.setBoolPref(PREF_PAUSE_ALL, !!enabled);
  },

  isPausedAll() {
    return Services.prefs.getBoolPref(PREF_PAUSE_ALL, false);
  },

  /** Per-tab pause state, stored on the tab and its <browser>. */
  isTabPaused(tab) {
    return tab?.hasAttribute(TAB_ATTR) ?? false;
  },

  setTabPaused(tab, paused) {
    if (!tab) {
      return;
    }
    for (const el of [tab, tab.linkedBrowser]) {
      if (!el) {
        continue;
      }
      if (paused) {
        el.setAttribute(TAB_ATTR, "true");
      } else {
        el.removeAttribute(TAB_ATTR);
      }
    }
  },

  toggleTab(tab) {
    const next = !this.isTabPaused(tab);
    this.setTabPaused(tab, next);
    return next;
  },

  /**
   * Effective state for a tab currently showing `uri`, for UI display.
   * Returns { recording: bool, reason: "private"|"tab"|"site"|"global"|"" }.
   */
  effectiveState(tab, uri) {
    const browser = tab?.linkedBrowser;
    if (browser?.privateBrowsing) {
      return { recording: false, reason: "private" };
    }
    if (this.isTabPaused(tab)) {
      return { recording: false, reason: "tab" };
    }
    if (this.isSitePaused(this.domainOf(uri))) {
      return { recording: false, reason: "site" };
    }
    if (this.isPausedAll()) {
      return { recording: false, reason: "global" };
    }
    return { recording: true, reason: "" };
  },
};
