// MERCURY chrome module for LibreWolf/Firefox.
// - Pause history per tab or per site (visits are dropped as they happen).
// - Hibernate (discard) a tab or all other tabs.
// Deployed to <profile>/chrome/JS/ by validation/librewolf/capture-librewolf.ps1.

(() => {
  const PAUSED_SITES_PREF = "mercury.history.paused_sites";
  // Per-tab pause is persisted by URL, so it survives closing (or crashing)
  // the tab: a tab opened on that URL is paused again until it is turned off.
  const PAUSED_TABS_PREF = "mercury.history.paused_tabs";
  const pausedTabs = new WeakMap(); // tab -> pause start (Date.now())
  const pausedHosts = new WeakMap(); // tab -> { host, since }
  const persistedUrl = new WeakMap(); // tab -> URL stored in PAUSED_TABS_PREF
  // Group pause, signalled by the Sidebery fork through tab session values
  // (browser.sessions.setTabValue("mercuryPauseGroup", ...)), which land
  // here under the encoded extension key. Synced in syncGroupPauses below.
  const GROUP_PAUSE_KEY =
    "extension:{3c078156-979c-498b-8990-85f7987dd929}:mercuryPauseGroup";
  const groupPausedTabs = new WeakSet(); // tabs paused via their group
  const groupPauseSince = new WeakMap(); // tab -> group pause start
  const groupPauseKeyOf = new WeakMap(); // tab -> pause state key (group/panel)
  const SIDEBERY_DATA_KEY =
    "extension:{3c078156-979c-498b-8990-85f7987dd929}:data";
  // MERCURY_FAVICON_DATA_START
  const MERCURY_FAVICON_DATA = {
    paper: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAUrSURBVFhH7ZZbbBRlFMchQFAhSi/04kOBlieJvIioT5oaTEgkIdEXX0xM9EEgltIWGwgBQvBFUQjQFqgQo9EIwQdipErMahR72/ttdm7f3Hd3urO7rZQCIezfzDfDbjsttOiLD/yTX85+L3P+e853zsyiRY/1WA9R2uTeyuaEi2qaichagiFKjCFKxEGOMISEGCKHaRRJkBHFACOKQYaQIKMo4bBhxL9TlPA273PnlWmaKw2Tv3LjVhYTkwbGChJMS6yQE2DmeJhjNhyyJlshm0I2y1CKRRHFggBZCnzPlbjl3jxzCsBioiev3r6Xh6wlIKlxSGqsEpVoBTlCIVIYRAo5kGAZUfCDkACmJhXw7OAlb645JanxdyZvm1D0BPITKgoTCvLjNrJDUUK+SNwoIV8gyBdEWHmhgsXDynGwLA65HAsrx6J0z0TpbuZNb75ZImr8ml32RGoEfWdPoPfMcfSdOYE+Gm2+QF+fQ2/v5/RsR4djc/AZek5/im++7sXx459c9uabIZ/Pt1RUonKuICHJjqKlpQUrVqxETU3tf2Q1amtXo7Hx2YQ35wyVSqXlRIlpRpaFVZRw6PA+PPXkCjQ1NWHdunX/iebmZhvWm3OGSiVuOZEjqpFJQdbi0NMM2vfsQkNDA1Y9U4Xq6pp/jV2BpqamlDfnDNmjIpKQamQYCCQERYvRcRv45QccPNSNtrYPsbt9B3a373xAnJs9HbuwY+cH2LDhuXkMcK6BdBIiCUGwR4mEkMmmYOWdm16YNgWFcYmeZzEuV6LNhIw7d8fw40+XFmIgqOpGAqIYhOAiigFqwv43mze/iNbW19Da+qob5+D1adFly5ZWbN36xgIMiH5V1+MQhEAFMYicxePo0QNYsmQZGhoaH5EGewLQ2Ng4vwGBG1U1LQaBH4XA+10DAbrxRBLE9u3b6GjaD7SnY6GsXbvWnoKFGBhWNTVCDfBlE37wgh+aFqfV2Le/E5s2vUD3REtLsxsfzPr167FmzRrU19UvwAA7RA3w3IhbhVFqwK6CbUJWIshZAhh2BP7g74gmBhGNu9i/E0OIJocRY0YRTY7QmOCCiLMBdOzdvTADqhKmBsomXAP0UpIQnYy0yWLg58s41XMM5/pP4mz/SZz78pTD+dM4d76nHPsv9OLbi1/h9JkT8xvgUkOqKofAs8MzDbgm6HSQEB3Dw0f2w36B0nXrWTz2+T73z3Wr6x5uwN6EfGpQKxvgp7WhXAmnAqqRRCR2HRs3Pk8TeFevlwWtYsC3lGWuK5rdAnYIPOeYcC7jfQPOchJIGNmcgGu/XsHLr7yEqlXVqFpVheqqGlRXVc9JfV190ptzltjkXz4zk3AMuG2grXDb4CQPQZTCEKQw/ULiSRj9F3rQva8THV1t6Nzbjq6P29HV3YGu7j00HjxyAG2dH13x5psljrn+3nieA5carJgoV2DaRZTCEOUoRTEYWPbHyw0DhckMpXgzi+LUGIpTJoq3crBVKpXe9uabJeDiEjb55x8TBd5tg9sCWoEAfT/MMKDEQNQ4iJqApCVBdAaSkYKc4R2yPO7gJuSscNWb64FK+X21sjD823hBgJlNQlOjDloMupF0yDAwMiwMk0Pa5JEeE5DOEaQtCWlLRragYvxWDlP4G7qlDHAW97Q3z3xaLIvB91UpcI2IAUkUArog+HXBjmJQF0hYF6SILspRXZRjOtESOtGSOtEZXTJSujYmkkxBGdAKyrveBz+yACwDpCckaT58NAKwWep9zmP9L/UPLsxgJIntczUAAAAASUVORK5CYII=",
    ink: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAQUSURBVFhH7ZbLbxtVFMav5+F53Znxm9CmSSQiJLZVeRSJ/wBWIJqnk4h0DRJEgLIAVBJcbIpAQmIFS0QRG29ayAKkgAQCobQqT+VRkiipjaskTZuQNM2H7h07M752aqewYJFP+umMvJjv85lzzwwhhzrUXRR26dNhl55XHHpJsa1fPUwfy9hDNhm6Xw19Sja1T2Qj/JR438ZKJqnqOvlwxEHYtaEyHFqLbXnQSjWhcAwoVgUdsqF9SgjRRJv9FFJd+4IWdWoNg6ZBysZeDZibOkc2dUi69ploVFeq43RrUReKbYEQ8l/zpOhXI9WxJxTbROT+FHoHetE/1IfewV5+7dUen3SgcroD1aenvwuDz6UxNJz+XPQTpagOvSqZOiItKRSWZgD8jTtbK/8a4DY21q79LBpWq7NTUx17gQ0dkUJ4eXQEwDZWSwsoFeZQKlzlXC/Xg7C5XsBfy7O/i5bV6iSa6tB5NvlsqGRdQzY3js31InBnHbi9ht3t1buCur+tAdjCSmn+N9GyWiyAbfEAbOIl0+DDc+LxR/DK6Ahy5zLIvjPukfN5O3Bdj8zZM/jo4w8xN32lQQDSqak2nQ8eO34a5JA4zffEo0+cbBCAzYBt+QHYGS/XkCLzf3556jt8MzlxYH78YRJffpFvEIB4j6Bm4TiU/4MXXnoeTGwm2FAdBOzexK3V5cYBFGrO12w6h0K2DBg2RT5/nh/NjRvX+OlYKS3w2oitWyUUl2eaDMDWql0h0AVNhRFx8Nobo7hy+Xt2QxSXZ1FcYnXGr3vM8lpYmsb25nVs3iw2EcAyeAC+24MhynMRMnT+OKxkDEce6EDi2BEk244GaEWyvRWpjmN7Nd52FB0PPYi3smPNBfDeaP4LxgvghQizIGxRqQqOn3wYA8MDONXXha7+AOluj36vdg/0oCvdg8HTg00GKL/NuHklQKALlaEcefVFPpRs1e4KBH/zVvE2tpp5BLKlL/BXKi0H4OZ+CNYBtqjY+6KlrRXTf1zi2y64quux0dQqJkSRTe1P3n7WhUoH+AdHYBZcCvaxQhQJxx87gamfvgV2bgA7a3wV1wU77Dj+IhrWSDH1r/Y+KngnKgNZ/RhYFyohrEQUz/adwpnx13E2N4ZM9k1ksmPI8GuvvvfBObz7fi4v+tVIMrWhqq8a9iiE48g7UA7APl4ktq6l8spllRMCkSUPReJDSwh5RvSrJ1kytEm/C9Ud8E6BH6ASghOLcPR4FHoixjESMZgtSeiJ+AXRaH9RkpAN7WvRnAdgxvuY63HBPJWAeV8SRip+MRaLOaJNI4VUag4r1JhQqDmn2tYix2HQRdW1OWHXWQxHnMVw1OVo8QhHT8Rm9UT8op6MpcUb34tUQojeNO3trCriTQ71v9Q/589H4hZsMewAAAAASUVORK5CYII=",
    roman: "data:image/png;base64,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",
  };
  // MERCURY_FAVICON_DATA_END
  // Opener inheritance: a tab opened from a paused tab (link click etc.)
  // is paused as well, for as long as its opener stays paused.
  const inheritedPausedTabs = new WeakSet(); // tabs paused via their opener
  const inheritedPauseSince = new WeakMap(); // tab -> inherited pause start
  const inheritedFrom = new WeakMap(); // tab -> opener tab

  const isEffectivelyPaused = (tab) =>
    !!tab &&
    (pausedTabs.has(tab) ||
      groupPausedTabs.has(tab) ||
      inheritedPausedTabs.has(tab));
  const effectiveSince = (tab) =>
    pausedTabs.get(tab) ||
    groupPauseSince.get(tab) ||
    inheritedPauseSince.get(tab) ||
    0;

  const loadPausedSites = () => {
    const raw = Services.prefs.getStringPref(PAUSED_SITES_PREF, "");
    return new Set(
      raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
  };
  const savePausedSites = (set) =>
    Services.prefs.setStringPref(PAUSED_SITES_PREF, [...set].join(","));

  const loadPausedUrls = () => {
    try {
      const raw = Services.prefs.getStringPref(PAUSED_TABS_PREF, "[]");
      return new Set(JSON.parse(raw).filter((u) => typeof u === "string"));
    } catch (e) {
      return new Set();
    }
  };
  const savePausedUrls = (set) =>
    Services.prefs.setStringPref(PAUSED_TABS_PREF, JSON.stringify([...set]));

  let pausedSites = loadPausedSites();
  let pausedUrls = loadPausedUrls();

  const tabUrl = (tab) => {
    try {
      return tab?.linkedBrowser?.currentURI?.spec || "";
    } catch (e) {
      return "";
    }
  };

  const isTabPaused = (tab) => pausedTabs.has(tab);

  // Per-tab pause survives restarts through the session store, and survives
  // the tab closing through the URL list.
  const markPaused = (tab, since) => {
    pausedTabs.set(tab, since);
    tab.setAttribute("mercury-history-paused", "true");
    const url = tabUrl(tab);
    if (url && !url.startsWith("about:")) {
      if (!pausedUrls.has(url)) {
        pausedUrls.add(url);
        savePausedUrls(pausedUrls);
      }
      persistedUrl.set(tab, url);
    }
    // The Places gate reads the <browser> element of the tab's context.
    try {
      tab.linkedBrowser?.setAttribute("mercury-history-paused", "true");
    } catch (e) {}
    try {
      SessionStore.setCustomTabValue(
        tab,
        "mercury-history-paused",
        String(since)
      );
    } catch (e) {}
    notePausedTab(tab);
    updateCurrentPaused();
  };
  const unmarkPaused = (tab) => {
    pausedTabs.delete(tab);
    pausedHosts.delete(tab);
    const url = persistedUrl.get(tab);
    if (url) {
      pausedUrls.delete(url);
      persistedUrl.delete(tab);
      savePausedUrls(pausedUrls);
    }
    // Keep the gate attributes while the tab is group/inherited-paused.
    if (!groupPausedTabs.has(tab) && !inheritedPausedTabs.has(tab)) {
      tab.removeAttribute("mercury-history-paused");
    }
    try {
      if (!groupPausedTabs.has(tab) && !inheritedPausedTabs.has(tab)) {
        tab.linkedBrowser?.removeAttribute("mercury-history-paused");
      }
    } catch (e) {}
    try {
      SessionStore.setCustomTabValue(tab, "mercury-history-paused", "");
    } catch (e) {}
    updateCurrentPaused();
  };
  // Mirror the selected tab's pause state on the root element, so the
  // address pill can show the same dashed indicator - the tab strip may be
  // hidden behind Sidebery, which cannot see browser-side tab attributes.
  const updateCurrentPaused = () => {
    try {
      const tab = gBrowser.selectedTab;
      let host = "";
      try {
        host = (tab?.linkedBrowser?.currentURI?.host || "").toLowerCase();
      } catch (e) {}
      const root = document.documentElement;
      const tabPaused = isEffectivelyPaused(tab);
      root.toggleAttribute("mercury-current-tab-paused", tabPaused);
      root.toggleAttribute(
        "mercury-current-site-paused",
        !tabPaused && !!host && pausedSites.has(host)
      );
    } catch (e) {}
  };
  // Track the host a paused tab is on: visits are matched by host, not only by
  // exact URL, because search and redirects record URLs the tab never exposes
  // as its current URI.
  const notePausedTab = (tab) => {
    const since = effectiveSince(tab);
    if (!since || !tab?.linkedBrowser) {
      return;
    }
    let uri = null;
    try {
      uri = tab.linkedBrowser.currentURI;
    } catch (e) {}
    if (!uri || !uri.host) {
      return;
    }
    const host = uri.host.toLowerCase();
    pausedHosts.set(tab, { host, since });
    dropVisitsFor(uri.spec, since);
    // Follow the tab: the persisted entry moves to the URL the tab is on now,
    // so a closed tab is remembered where it was. (Individual pause only:
    // group pause is signalled per tab and must not enter the URL list.)
    if (!pausedTabs.has(tab)) {
      return;
    }
    const prev = persistedUrl.get(tab);
    if (uri.spec !== prev && !uri.spec.startsWith("about:")) {
      if (prev) {
        pausedUrls.delete(prev);
      }
      pausedUrls.add(uri.spec);
      persistedUrl.set(tab, uri.spec);
      savePausedUrls(pausedUrls);
    }
  };
  const restorePaused = (tab) => {
    if (!tab || pausedTabs.has(tab)) {
      return;
    }
    let value = "";
    try {
      value = SessionStore.getCustomTabValue(tab, "mercury-history-paused");
    } catch (e) {}
    if (value) {
      markPaused(tab, Number(value) || Date.now());
      return;
    }
    // The tab was closed while paused: the URL list brings the pause back.
    const url = tabUrl(tab);
    if (url && pausedUrls.has(url)) {
      markPaused(tab, Date.now());
    }
  };

  // ---- Group pause (signalled by Sidebery via tab session values) ----------
  const readGroupPauseFlag = (tab) => {
    try {
      const raw = SessionStore.getCustomTabValue(tab, GROUP_PAUSE_KEY);
      if (!raw) {
        return null;
      }
      const value = JSON.parse(raw);
      return value && typeof value === "object" ? value : null;
    } catch (e) {
      return null;
    }
  };

  const applyGroupPause = (tab, since, key) => {
    groupPausedTabs.add(tab);
    groupPauseSince.set(tab, since || Date.now());
    if (key) {
      groupPauseKeyOf.set(tab, key);
    }
    tab.setAttribute("mercury-history-paused", "true");
    try {
      tab.linkedBrowser?.setAttribute("mercury-history-paused", "true");
    } catch (e) {}
    notePausedTab(tab);
  };

  const clearGroupPause = (tab) => {
    groupPausedTabs.delete(tab);
    groupPauseSince.delete(tab);
    groupPauseKeyOf.delete(tab);
    if (!pausedTabs.has(tab) && !inheritedPausedTabs.has(tab)) {
      tab.removeAttribute("mercury-history-paused");
      try {
        tab.linkedBrowser?.removeAttribute("mercury-history-paused");
      } catch (e) {}
      pausedHosts.delete(tab);
    }
  };

  // Sidebery tab data (written by the fork) carries the panel id.
  const readSideberyPanelId = (tab) => {
    try {
      const raw = SessionStore.getCustomTabValue(tab, SIDEBERY_DATA_KEY);
      if (!raw) {
        return "";
      }
      const data = JSON.parse(raw);
      return data && typeof data.panelId === "string" ? data.panelId : "";
    } catch (e) {
      return "";
    }
  };

  const syncGroupPauses = () => {
    try {
      const tabs = [...gBrowser.tabs];
      // Keys with a live flag, and their earliest start. A resumed flag
      // (tombstone written by the fork) counts as cleared.
      const active = new Map();
      const flags = new Map();
      for (const tab of tabs) {
        const flag = readGroupPauseFlag(tab);
        if (flag && !flag.resumed) {
          flags.set(tab, flag);
          const key = String(flag.group ?? "");
          const since = Number(flag.since) || Date.now();
          if (!active.has(key) || since < active.get(key)) {
            active.set(key, since);
          }
        }
      }
      for (const tab of tabs) {
        const flag = flags.get(tab);
        if (flag) {
          const key = String(flag.group ?? "");
          if (!groupPausedTabs.has(tab) || groupPauseKeyOf.get(tab) !== key) {
            applyGroupPause(tab, Number(flag.since) || Date.now(), key);
          }
          continue;
        }
        // No own flag: inherit a paused panel (covers tabs created inside
        // an already-paused group, which never got a flag of their own).
        const panelId = readSideberyPanelId(tab);
        const panelKey = panelId ? "panel:" + panelId : "";
        if (panelKey && active.has(panelKey)) {
          if (
            !groupPausedTabs.has(tab) ||
            groupPauseKeyOf.get(tab) !== panelKey
          ) {
            applyGroupPause(tab, active.get(panelKey), panelKey);
          }
        } else if (groupPausedTabs.has(tab)) {
          clearGroupPause(tab);
        }
      }
      syncInheritedPauses();
      updateCurrentPaused();
    } catch (e) {}
  };

  // ---- Opener inheritance ---------------------------------------------------
  // A tab opened from a paused tab (link click, target=_blank, ...) inherits
  // the pause for as long as its opener stays paused. Individual and group
  // pauses on the child itself always win and are unaffected.
  const applyInheritedPause = (tab, opener) => {
    inheritedPausedTabs.add(tab);
    inheritedFrom.set(tab, opener);
    inheritedPauseSince.set(tab, effectiveSince(opener) || Date.now());
    tab.setAttribute("mercury-history-paused", "true");
    try {
      tab.linkedBrowser?.setAttribute("mercury-history-paused", "true");
    } catch (e) {}
    notePausedTab(tab);
  };

  const clearInheritedPause = (tab) => {
    inheritedPausedTabs.delete(tab);
    inheritedFrom.delete(tab);
    inheritedPauseSince.delete(tab);
    if (!pausedTabs.has(tab) && !groupPausedTabs.has(tab)) {
      tab.removeAttribute("mercury-history-paused");
      try {
        tab.linkedBrowser?.removeAttribute("mercury-history-paused");
      } catch (e) {}
      pausedHosts.delete(tab);
    }
  };

  const syncInheritedPauses = () => {
    try {
      for (const tab of gBrowser.tabs) {
        if (pausedTabs.has(tab) || groupPausedTabs.has(tab)) {
          if (inheritedPausedTabs.has(tab)) {
            clearInheritedPause(tab);
          }
          continue;
        }
        const opener = tab.openerTab || null;
        if (opener && opener !== tab && isEffectivelyPaused(opener)) {
          if (
            !inheritedPausedTabs.has(tab) ||
            inheritedFrom.get(tab) !== opener
          ) {
            applyInheritedPause(tab, opener);
          }
        } else if (inheritedPausedTabs.has(tab)) {
          clearInheritedPause(tab);
        }
      }
      updateCurrentPaused();
    } catch (e) {}
  };

  const dropVisitsFor = (url, sinceMs) => {
    try {
      PlacesUtils.history
        .removeVisitsByFilter({
          url,
          beginDate: new Date(sinceMs - 1000),
        })
        .catch(() => {});
    } catch (e) {}
  };

  // Enforce pause: every visit is checked against paused sites and paused
  // tabs, and removed immediately when it belongs to one.
  const onPageVisited = (events) => {
    for (const visit of events) {
      let drop = false;
      let host = "";
      try {
        host = Services.io.newURI(visit.url).host.toLowerCase();
      } catch (e) {}
      if (host && pausedSites.has(host)) {
        drop = true;
      } else {
        // Per-tab pause: drop only when the visit is the current URL of a
        // paused tab. Matching by host would delete visits from OTHER tabs
        // on the same host (e.g. a Google search in a fresh tab while
        // another tab sits paused on google.com).
        for (const tab of gBrowser.tabs) {
          const since = effectiveSince(tab);
          if (since && tabUrl(tab) === visit.url) {
            dropVisitsFor(visit.url, since);
            drop = false; // removed within the tab's pause window
            break;
          }
        }
      }
      if (drop) {
        dropVisitsFor(visit.url, visit.visitTime || Date.now());
      }
    }
  };
  PlacesObservers.addListener(["page-visited"], onPageVisited);

  // ---- Tab context menu -------------------------------------------------
  // Sidebery owns the tab strip's context menu while it is the tab manager,
  // so the same actions are also added to the page context menu, acting on
  // the active tab.
  let menuTab = null;
  const targetTab = () => menuTab || TabContextMenu.contextTab || gBrowser.selectedTab;

  const menuShowing = () => {
    const tab = targetTab();
    if (!tab) {
      return;
    }
    const host = (tab.linkedBrowser?.currentURI?.host || "").toLowerCase();
    for (const prefix of ["mercury", "mercury-page"]) {
      const pauseTab = document.getElementById(prefix + "-pause-tab");
      const pauseSite = document.getElementById(prefix + "-pause-site");
      const hibernate = document.getElementById(prefix + "-hibernate-tab");
      const hibernateGroupItem = document.getElementById(prefix + "-hibernate-group");
      if (pauseTab) {
        pauseTab.toggleAttribute("checked", isTabPaused(tab));
      }
      if (pauseSite) {
        pauseSite.toggleAttribute("checked", pausedSites.has(host));
        pauseSite.hidden = !host;
      }
      if (hibernate) {
        hibernate.disabled = tab.selected || !tab.linkedBrowser;
      }
      if (hibernateGroupItem) {
        hibernateGroupItem.hidden = !tab.group;
        hibernateGroupItem.disabled = !tab.group;
      }
    }
  };

  const toggleTabPause = () => {
    const tab = targetTab();
    if (!tab) {
      return;
    }
    if (pausedTabs.has(tab)) {
      unmarkPaused(tab);
    } else {
      markPaused(tab, Date.now());
    }
  };

  const toggleSitePause = () => {
    const tab = targetTab();
    const host = (tab?.linkedBrowser?.currentURI?.host || "").toLowerCase();
    if (!host) {
      return;
    }
    if (pausedSites.has(host)) {
      pausedSites.delete(host);
    } else {
      pausedSites.add(host);
    }
    savePausedSites(pausedSites);
    markAllSitePaused();
    updateCurrentPaused();
  };

  // Mark every tab that is on a paused site, so the dashed indicator also
  // covers "paused website" (not just "paused tab").
  const markSitePaused = (tab) => {
    if (!tab || !tab.linkedBrowser) {
      return;
    }
    let host = "";
    try {
      host = (tab.linkedBrowser.currentURI.host || "").toLowerCase();
    } catch (e) {}
    tab.toggleAttribute("mercury-site-paused", !!host && pausedSites.has(host));
  };
  const markAllSitePaused = () => {
    for (const tab of gBrowser.tabs) {
      markSitePaused(tab);
    }
  };

  const hibernateTab = (force) => {
    const tab = targetTab();
    if (!tab || tab.selected) {
      return;
    }
    if (!gBrowser.discardBrowser(tab) && force) {
      gBrowser.discardBrowser(tab, { forceDiscard: true });
    }
  };

  const hibernateOthers = () => {
    for (const tab of gBrowser.tabs) {
      if (!tab.selected && !tab.hidden) {
        gBrowser.discardBrowser(tab, { forceDiscard: true });
      }
    }
  };

  // Hibernate every tab of the context tab's group.
  const hibernateGroup = () => {
    const tab = targetTab();
    const group = tab?.group;
    if (!group) {
      return;
    }
    for (const member of group.tabs) {
      if (!member.selected && !member.hidden) {
        gBrowser.discardBrowser(member, { forceDiscard: true });
      }
    }
  };

  const addMenuItem = (menu, { id, label, command, key }) => {
    if (document.getElementById(id)) {
      return;
    }
    const item = document.createXULElement("menuitem");
    item.id = id;
    item.setAttribute("label", label);
    if (key) {
      item.setAttribute("class", "menuitem-iconic");
    }
    item.addEventListener("command", command);
    menu.appendChild(item);
  };

  const addMercuryItems = (menu, prefix) => {
    addMenuItem(menu, {
      id: prefix + "-pause-tab",
      label: "Pause History for This Tab",
      command: toggleTabPause,
    });
    addMenuItem(menu, {
      id: prefix + "-pause-site",
      label: "Pause History for This Site",
      command: toggleSitePause,
    });
    const sep = document.createXULElement("menuseparator");
    sep.id = prefix + "-menu-separator";
    menu.appendChild(sep);
    addMenuItem(menu, {
      id: prefix + "-hibernate-tab",
      label: "Hibernate Tab",
      command: () => hibernateTab(true),
    });
    addMenuItem(menu, {
      id: prefix + "-hibernate-others",
      label: "Hibernate Other Tabs",
      command: hibernateOthers,
    });
    addMenuItem(menu, {
      id: prefix + "-hibernate-group",
      label: "Hibernate Group",
      command: hibernateGroup,
    });
  };

  const setupMenu = () => {
    const menu = document.getElementById("tabContextMenu");
    if (menu && !document.getElementById("mercury-pause-tab")) {
      addMercuryItems(menu, "mercury");
      menu.addEventListener("popupshowing", menuShowing);
    }
    // The page context menu works when Sidebery has replaced the tab strip:
    // it acts on the active tab.
    const pageMenu = document.getElementById("contentAreaContextMenu");
    if (pageMenu && !document.getElementById("mercury-page-pause-tab")) {
      const sep = document.createXULElement("menuseparator");
      sep.id = "mercury-page-menu-separator";
      pageMenu.appendChild(sep);
      addMercuryItems(pageMenu, "mercury-page");
      pageMenu.addEventListener("popupshowing", () => {
        menuTab = gBrowser.selectedTab;
        menuShowing();
      });
      pageMenu.addEventListener("popuphidden", () => {
        menuTab = null;
      });
    }
  };

  // Round the search-mode switcher highlight. Its visible background lives
  // in the moz-button shadow tree, which userChrome.css can't reach, so the
  // shape is injected there directly.
  const roundSearchmodeSwitcher = () => {
    const btn = document.querySelector(".searchmode-switcher");
    if (
      !btn ||
      !btn.shadowRoot ||
      btn.shadowRoot.querySelector("style[data-mercury]")
    ) {
      return;
    }
    const style = document.createElement("style");
    style.setAttribute("data-mercury", "true");
    style.textContent = `
      span.button-background.labelled[part="button"] {
        border-radius: 999px !important;
        background-color: color-mix(in srgb, currentColor 9%, transparent) !important;
      }
      :host(:hover) span.button-background.labelled[part="button"] {
        background-color: color-mix(in srgb, currentColor 16%, transparent) !important;
      }
    `;
    btn.shadowRoot.appendChild(style);
  };

  if (document.readyState === "complete") {
    setupMenu();
    setupGlanceMenu();
    setupTabKeys();
    roundSearchmodeSwitcher();
  } else {
    window.addEventListener(
      "load",
      () => {
        setupMenu();
        setupGlanceMenu();
        setupTabKeys();
        roundSearchmodeSwitcher();
      },
      { once: true }
    );
  }
  setTimeout(roundSearchmodeSwitcher, 1500);

  // ---- Search engines ---------------------------------------------------
  // Google isn't shipped by LibreWolf; add it (with suggestions) if missing.
  const ensureGoogleEngine = async () => {
    try {
      const { SearchService } = ChromeUtils.importESModule(
        "moz-src:///toolkit/components/search/SearchService.sys.mjs"
      );
      const engines = await SearchService.getEngines();
      if (engines.some((e) => e.name === "Google")) {
        return;
      }
      await SearchService.addUserEngine({
        name: "Google",
        alias: "g",
        url: "https://www.google.com/search",
        params: new URLSearchParams("q={searchTerms}"),
        suggestUrl:
          "https://suggestqueries.google.com/complete/search?client=firefox&q={searchTerms}",
        charset: "UTF-8",
        method: "GET",
      });
    } catch (e) {}
  };
  ensureGoogleEngine();

  // ---- Ink and paper: light ("paper") and dark ("ink") modes --------------
  const MODE_PREF = "mercury.mode";
  const applyMode = (mode) => {
    const normalized = mode === "ink" ? "ink" : "paper";
    document.documentElement.setAttribute("mercury-mode", normalized);
    // Linear look: one continuous sheet, no seams between the rows.
    document.documentElement.toggleAttribute(
      "mercury-linear",
      Services.prefs.getBoolPref("mercury.linear", true)
    );
    // Chrome documents (like the sidebar) pick their default colours from
    // the system scheme at load; mirror the mode there so the very first
    // paint is already dark/light (no white flash on reopen).
    try {
      const wanted = normalized === "ink" ? 1 : 0;
      if (Services.prefs.getIntPref("ui.systemUsesDarkTheme", 0) !== wanted) {
        Services.prefs.setIntPref("ui.systemUsesDarkTheme", wanted);
      }
      // Keep web content in the same scheme on every startup, not only
      // when the toggle is clicked.
      Services.prefs.setIntPref(
        "layout.css.prefers-color-scheme.content-override",
        normalized === "ink" ? 0 : 1
      );
    } catch (e) {}
    // The sidebar is a separate chrome document: it can't see the main
    // root's attribute (and chrome documents ignore the content scheme
    // override), so propagate the mode into it.
    try {
      const sidebar = document.getElementById("sidebar");
      // Let the themed sidebar container show through while a panel loads,
      // instead of the browser's default white canvas flashing first.
      if (sidebar && !sidebar.hasAttribute("transparent")) {
        sidebar.setAttribute("transparent", "true");
      }
      const doc = sidebar?.contentDocument;
      if (doc?.documentElement) {
        doc.documentElement.setAttribute("mercury-mode", normalized);
      }
    } catch (e) {}
    applyFaviconVariant();
  };
  const toggleMode = () => {
    const goInk = Services.prefs.getStringPref(MODE_PREF, "paper") !== "ink";
    Services.prefs.setStringPref(MODE_PREF, goInk ? "ink" : "paper");
    // Web content follows the mode: 0 = dark, 1 = light.
    Services.prefs.setIntPref(
      "layout.css.prefers-color-scheme.content-override",
      goInk ? 0 : 1
    );
    applyMode(goInk ? "ink" : "paper");
    // Persist immediately: the launcher may restart the browser by force,
    // which would otherwise lose the pref before it is flushed.
    try {
      Services.prefs.savePrefFile(null);
    } catch (e) {}
  };

  // ---- Favicon variant (paper / ink / roman, or auto = follow mode) --------
  const FAVICON_VARIANT_PREF = "mercury.favicon.variant";
  const FAVICON_ORDER = ["auto", "paper", "ink", "roman"];
  const getFaviconVariant = () => {
    const v = Services.prefs.getStringPref(FAVICON_VARIANT_PREF, "auto");
    return FAVICON_ORDER.includes(v) ? v : "auto";
  };
  const effectiveFaviconVariant = () => {
    const v = getFaviconVariant();
    if (v !== "auto") {
      return v;
    }
    return document.documentElement.getAttribute("mercury-mode") === "ink"
      ? "ink"
      : "paper";
  };
  const applyFaviconVariant = () => {
    try {
      const variant = effectiveFaviconVariant();
      const data = MERCURY_FAVICON_DATA[variant];
      if (!data) {
        return;
      }
      // Publish the choice for the Sidebery fork (window session value).
      try {
        SessionStore.setCustomWindowValue(
          window,
          "extension:{3c078156-979c-498b-8990-85f7987dd929}:mercuryFaviconVariant",
          JSON.stringify(getFaviconVariant())
        );
      } catch (e) {}
      // Native tab strip: swap the branding favicon <img> sources.
      for (const img of document.querySelectorAll(".tab-icon-image")) {
        const src = img.getAttribute("src") || "";
        if (
          img.hasAttribute("data-mercury-favicon") ||
          src.includes("branding/content/icon")
        ) {
          if (img.getAttribute("src") !== data) {
            img.setAttribute("src", data);
          }
          img.setAttribute("data-mercury-favicon", variant);
        }
      }
      // Toolbar button icon + tooltip.
      const btn = document.getElementById("mercury-favicon-button");
      if (btn) {
        btn.style.listStyleImage = `url("${data}")`;
        btn.setAttribute(
          "tooltiptext",
          `Logo: ${getFaviconVariant()} (showing ${variant}) - click to change`
        );
      }
    } catch (e) {}
  };
  const cycleFaviconVariant = () => {
    const cur = getFaviconVariant();
    const next = FAVICON_ORDER[(FAVICON_ORDER.indexOf(cur) + 1) % FAVICON_ORDER.length];
    Services.prefs.setStringPref(FAVICON_VARIANT_PREF, next);
    applyFaviconVariant();
    try {
      Services.prefs.savePrefFile(null);
    } catch (e) {}
  };
  let faviconReady = false;
  const setupFavicon = () => {
    if (faviconReady) {
      applyFaviconVariant();
      return;
    }
    faviconReady = true;
    // Toolbar Logo button next to the ink/paper button.
    try {
      const target =
        document.getElementById("nav-bar-customization-target") ||
        document.getElementById("nav-bar");
      if (target && !document.getElementById("mercury-favicon-button")) {
        const btn = document.createXULElement("toolbarbutton");
        btn.id = "mercury-favicon-button";
        btn.setAttribute("class", "toolbarbutton-1 chromeclass-toolbar-additional");
        btn.setAttribute("label", "Logo");
        btn.addEventListener("command", cycleFaviconVariant);
        const inkBtn = document.getElementById("mercury-ink-button");
        if (inkBtn && inkBtn.parentElement === target) {
          target.insertBefore(btn, inkBtn);
        } else {
          target.appendChild(btn);
        }
      }
    } catch (e) {}
    // Watch for lazily-created tab favicons.
    try {
      const tabsEl = document.getElementById("tabbrowser-tabs");
      if (tabsEl) {
        new MutationObserver((mutations) => {
          for (const m of mutations) {
            for (const node of m.addedNodes) {
              if (node.nodeType !== 1) {
                continue;
              }
              const imgs =
                node.classList?.contains("tab-icon-image")
                  ? [node]
                  : node.querySelectorAll?.(".tab-icon-image") || [];
              for (const img of imgs) {
                const src = img.getAttribute("src") || "";
                if (src.includes("branding/content/icon")) {
                  applyFaviconVariant();
                  return;
                }
              }
            }
          }
        }).observe(tabsEl, { childList: true, subtree: true });
      }
    } catch (e) {}
    // React to pref changes from about:config or the button.
    try {
      Services.prefs.addObserver(FAVICON_VARIANT_PREF, {
        observe() {
          applyFaviconVariant();
        },
      });
    } catch (e) {}
    applyFaviconVariant();
  };
  const setupMode = () => {
    applyMode(Services.prefs.getStringPref(MODE_PREF, "paper"));
    // The sidebar document can be recreated or reshown without a load
    // event, so watch its container too and re-apply the mode.
    const hookSidebar = () => {
      // Retry over a short window: on reopen the new document may only
      // exist a moment after the container mutation fires.
      const applySoon = () => {
        const apply = () =>
          applyMode(Services.prefs.getStringPref(MODE_PREF, "paper"));
        apply();
        for (const delay of [200, 600, 1500, 3000]) {
          setTimeout(apply, delay);
        }
      };
      const sidebar = document.getElementById("sidebar");
      if (sidebar && !sidebar.hasAttribute("mercury-mode-hooked")) {
        sidebar.setAttribute("mercury-mode-hooked", "true");
        sidebar.addEventListener("load", applySoon);
      }
      // Set the mode the moment a sidebar document is created, before its
      // first paint: no white flash and no waiting for load.
      if (!window.mercuryDocumentObserver) {
        const observer = {
          observe(subject) {
            try {
              const doc = subject;
              const href = String(doc?.location?.href || "");
              if (
                doc?.documentElement &&
                href.startsWith("chrome://browser/content/sidebar/")
              ) {
                doc.documentElement.setAttribute(
                  "mercury-mode",
                  Services.prefs.getStringPref(MODE_PREF, "paper")
                );
              }
            } catch (e) {}
          },
        };
        window.mercuryDocumentObserver = observer;
        Services.obs.addObserver(observer, "document-element-inserted");
        window.addEventListener(
          "unload",
          () => Services.obs.removeObserver(observer, "document-element-inserted"),
          { once: true }
        );
      }
      for (const id of ["sidebar-box", "sidebar-main"]) {
        const box = document.getElementById(id);
        if (box && !box.hasAttribute("mercury-mode-box-hooked")) {
          box.setAttribute("mercury-mode-box-hooked", "true");
          new MutationObserver(applySoon).observe(box, {
            attributes: true,
            childList: true,
          });
        }
      }
    };
    hookSidebar();
    setTimeout(hookSidebar, 1500);
    if (document.getElementById("mercury-ink-button")) {
      return;
    }
    const target =
      document.getElementById("nav-bar-customization-target") ||
      document.getElementById("nav-bar");
    if (!target) {
      return;
    }
    const btn = document.createXULElement("toolbarbutton");
    btn.id = "mercury-ink-button";
    btn.setAttribute("class", "toolbarbutton-1 chromeclass-toolbar-additional");
    btn.setAttribute("label", "Ink / paper");
    btn.setAttribute("tooltiptext", "Switch between paper and ink");
    btn.addEventListener("command", toggleMode);
    const menu = document.getElementById("PanelUI-menu-button");
    if (menu && menu.parentElement === target) {
      target.insertBefore(btn, menu);
    } else {
      target.appendChild(btn);
    }
  };
  if (document.readyState === "complete") {
    setupMode();
    setupFavicon();
  } else {
    window.addEventListener(
      "load",
      () => {
        setupMode();
        setupFavicon();
      },
      { once: true }
    );
  }
  setTimeout(setupFavicon, 1500);

  // ---- Glance ------------------------------------------------------------
  // A floating preview of a link over the page (like Zen's glance), opened
  // from a link's context menu: no tab is created. Close returns to the page,
  // "open in tab" promotes the preview to a real tab.
  let glanceEl = null;
  let glanceBrowser = null;

  const placeGlance = () => {
    if (!glanceEl) return;
    const box = document.getElementById("tabbrowser-tabbox");
    if (!box) return;
    const r = box.getBoundingClientRect();
    const m = 24;
    glanceEl.style.left = Math.round(r.left + m) + "px";
    glanceEl.style.top = Math.round(r.top + m) + "px";
    glanceEl.style.width = Math.max(320, Math.round(r.width - m * 2)) + "px";
    glanceEl.style.height = Math.max(200, Math.round(r.height - m * 2)) + "px";
  };

  const glanceNavigate = (url) => {
    const label = glanceEl?.querySelector("#mercury-glance-url");
    if (label) label.textContent = url;
    try {
      glanceBrowser.fixupAndLoadURIString(url, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    } catch (e) {}
  };

  const closeGlance = () => {
    if (!glanceEl) return;
    glanceEl.hidden = true;
    try { glanceBrowser.stop(); } catch (e) {}
    // Unload the preview so it does not keep the page (and its memory) alive.
    try { glanceBrowser.loadURI(Services.io.newURI("about:blank"), {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    }); } catch (e) {}
  };

  const openGlanceInTab = () => {
    let url = "";
    try { url = glanceBrowser?.currentURI?.spec || ""; } catch (e) {}
    if (url && url !== "about:blank") {
      gBrowser.addTab(url, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    }
    closeGlance();
  };

  const buildGlance = () => {
    glanceEl = document.createXULElement("vbox");
    glanceEl.id = "mercury-glance";
    glanceEl.hidden = true;

    const header = document.createXULElement("hbox");
    header.id = "mercury-glance-header";
    const makeBtn = (id, label, icon, command) => {
      const btn = document.createXULElement("toolbarbutton");
      btn.id = id;
      btn.setAttribute("class", "toolbarbutton-1");
      btn.setAttribute("label", label);
      btn.setAttribute("tooltiptext", label);
      btn.style.listStyleImage = `url("${icon}")`;
      btn.style.setProperty("-moz-context-properties", "fill, fill-opacity");
      btn.style.setProperty("fill", "currentColor");
      btn.addEventListener("command", command);
      return btn;
    };
    header.appendChild(makeBtn("mercury-glance-back", "Back", "chrome://browser/skin/back.svg", () => { try { glanceBrowser.goBack(); } catch (e) {} }));
    header.appendChild(makeBtn("mercury-glance-forward", "Forward", "chrome://browser/skin/forward.svg", () => { try { glanceBrowser.goForward(); } catch (e) {} }));
    header.appendChild(makeBtn("mercury-glance-reload", "Reload", "chrome://global/skin/icons/reload.svg", () => { try { glanceBrowser.reload(); } catch (e) {} }));
    const urlLabel = document.createXULElement("label");
    urlLabel.id = "mercury-glance-url";
    header.appendChild(urlLabel);
    header.appendChild(makeBtn("mercury-glance-opentab", "Open in Tab", "chrome://browser/skin/tab.svg", openGlanceInTab));
    header.appendChild(makeBtn("mercury-glance-close", "Close", "chrome://global/skin/icons/close.svg", closeGlance));
    glanceEl.appendChild(header);

    glanceBrowser = document.createXULElement("browser");
    glanceBrowser.id = "mercury-glance-browser";
    glanceBrowser.setAttribute("type", "content");
    glanceBrowser.setAttribute("remote", "true");
    glanceBrowser.setAttribute("maychangeremoteness", "true");
    glanceBrowser.setAttribute("nodefaultsrc", "true");
    glanceBrowser.setAttribute("disableglobalhistory", "true");
    glanceEl.appendChild(glanceBrowser);

    document.getElementById("browser").appendChild(glanceEl);

    // Keep the URL label in sync while the preview navigates.
    const progress = {
      onLocationChange(webProgress, request, uri) {
        const label = glanceEl?.querySelector("#mercury-glance-url");
        if (label && uri) label.textContent = uri.spec;
      },
      QueryInterface: ChromeUtils.generateQI([
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),
    };
    glanceBrowser.webProgress.addProgressListener(
      progress,
      Ci.nsIWebProgress.NOTIFY_LOCATION
    );

    window.addEventListener("resize", () => {
      if (!glanceEl.hidden) placeGlance();
    });
  };

  const openGlance = (url) => {
    if (!url) return;
    if (!glanceEl) buildGlance();
    placeGlance();
    glanceEl.hidden = false;
    glanceNavigate(url);
    try { glanceBrowser.focus(); } catch (e) {}
  };

  // Debug/automation hook: lets a probe drive the glance.
  window.mercuryGlance = { open: openGlance, close: closeGlance };

  const setupGlanceMenu = () => {
    const menu = document.getElementById("contentAreaContextMenu");
    if (!menu || document.getElementById("mercury-glance-open")) return;
    const item = document.createXULElement("menuitem");
    item.id = "mercury-glance-open";
    item.setAttribute("label", "Open in Glance");
    item.addEventListener("command", () => openGlance(gContextMenu?.linkURL));
    const sep = document.getElementById("context-sep-open");
    if (sep && sep.parentElement === menu) menu.insertBefore(item, sep);
    else menu.appendChild(item);
    menu.addEventListener("popupshowing", () => {
      item.hidden = !gContextMenu?.onLink;
    });
    // Esc closes the glance even while the preview has focus: a system-group
    // listener sees the key before the content does (same path as Ctrl+Tab).
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.keyCode !== event.DOM_VK_ESCAPE) return;
        if (!glanceEl || glanceEl.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        closeGlance();
      },
      { mozSystemGroup: true }
    );
  };

  // ---- Tab switching keys -------------------------------------------------
  // Alt+Up/Down/Left/Right walk the tab list (the vertical tree order). A
  // system-group keydown listener is used (the same mechanism as Ctrl+Tab)
  // so it also sees keys while a page has focus.
  const setupTabKeys = () => {
    if (window.mercuryTabKeysReady) {
      return;
    }
    window.mercuryTabKeysReady = true;
    const switchTab = (dir) => {
      const tabs = [...gBrowser.tabs].filter((t) => !t.hidden);
      if (tabs.length < 2) {
        return;
      }
      const idx = tabs.indexOf(gBrowser.selectedTab);
      gBrowser.selectedTab = tabs[(idx + dir + tabs.length) % tabs.length];
    };
    document.addEventListener(
      "keydown",
      (event) => {
        if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) {
          return;
        }
        let dir = 0;
        switch (event.keyCode) {
          case event.DOM_VK_UP:
          case event.DOM_VK_LEFT:
            dir = -1;
            break;
          case event.DOM_VK_DOWN:
          case event.DOM_VK_RIGHT:
            dir = 1;
            break;
          default:
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        switchTab(dir);
      },
      { mozSystemGroup: true }
    );
  };

  // With Sidebery as the tab manager, Alt+Left/Right switch tabs instead of
  // going back/forward: disable the native history keys while it is active.
  const setHistoryKeysDisabled = (disabled) => {
    for (const el of document.querySelectorAll(
      "#goBackKb, #goBackKb2, #goForwardKb, #goForwardKb2"
    )) {
      el.disabled = disabled;
    }
  };

  // ---- Sidebery layout mode ----------------------------------------------
  // While Sidebery is the active sidebar, the horizontal tab strip is
  // redundant: collapse it and let the nav row take the full width.
  let lastPanelID = "";
  const updateSideberyMode = () => {
    try {
      const root = document.documentElement;
      const active = SidebarController?.currentID === SIDEBERY_SIDEBAR;
      root.toggleAttribute("mercury-sidebery-mode", !!active);
      // Mirror the native "tabs are elsewhere" state: it moves the window
      // controls into the nav row and collapses the tab strip toolbar.
      const toolbox = document.getElementById("navigator-toolbox");
      if (toolbox) toolbox.toggleAttribute("tabs-hidden", !!active);
      const tabsToolbar = document.getElementById("TabsToolbar");
      if (tabsToolbar) tabsToolbar.collapsed = !!active;
      const navBar = document.getElementById("nav-bar");
      if (navBar) navBar.classList.toggle("browser-titlebar", !!active);
      // The sidebar panel header ("Tabs" + close) is a shadow-DOM custom
      // element, unreachable from userChrome.css: hide the whole row while
      // Sidebery is the panel - the launcher rail still switches panels.
      const panelHeader = document.querySelector("sidebar-panel-header");
      if (panelHeader) panelHeader.style.display = active ? "none" : "";
      // Alt+Left/Right are tab switching while Sidebery manages tabs.
      setHistoryKeysDisabled(!!active);
      // Returning from another panel (e.g. History via Ctrl+H): when it is
      // closed, bring Sidebery back - it is the tab manager, and without it
      // the horizontal tab strip would be the tab UI again.
      const current = SidebarController?.currentID || "";
      if (current) {
        lastPanelID = current;
      } else if (lastPanelID && lastPanelID !== SIDEBERY_SIDEBAR) {
        lastPanelID = "";
        setTimeout(() => {
          try {
            if (!SidebarController?.currentID) {
              SidebarController.toggle(SIDEBERY_SIDEBAR);
            }
          } catch (e) {}
        }, 150);
      }
    } catch (e) {}
  };
  const hookSideberyMode = () => {
    const box = document.getElementById("sidebar-box");
    if (box && !box.hasAttribute("mercury-mode-box-observed")) {
      box.setAttribute("mercury-mode-box-observed", "true");
      new MutationObserver(updateSideberyMode).observe(box, {
        attributes: true,
        childList: true,
      });
    }
    updateSideberyMode();
  };
  setTimeout(hookSideberyMode, 1600);
  setTimeout(hookSideberyMode, 3200);
  // ---- De-branding: LibreWolf -> MERCURY in the chrome --------------------
  const BRAND_RE = /LibreWolf/g;
  let deBrandTimer = 0;
  const renameBrandIn = (root) => {
    if (!root) {
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE && root.hasAttribute("label")) {
      const label = root.getAttribute("label");
      if (label && label.includes("LibreWolf")) {
        root.setAttribute("label", label.replace(BRAND_RE, "MERCURY"));
      }
    }
    if (root.nodeType === Node.ELEMENT_NODE) {
      for (const el of root.querySelectorAll("[label]")) {
        const label = el.getAttribute("label");
        if (label && label.includes("LibreWolf")) {
          el.setAttribute("label", label.replace(BRAND_RE, "MERCURY"));
        }
      }
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.includes("LibreWolf")) {
        node.nodeValue = node.nodeValue.replace(BRAND_RE, "MERCURY");
      }
    }
  };
  const scheduleDeBrand = () => {
    clearTimeout(deBrandTimer);
    deBrandTimer = setTimeout(() => renameBrandIn(document.documentElement), 250);
  };
  const initDeBrand = () => {
    renameBrandIn(document.documentElement);
    // Only the menus can lazily render brand text; watching the whole
    // chrome would rescan the document on every UI change.
    const observer = new MutationObserver(scheduleDeBrand);
    for (const id of ["appMenu-popup", "tabContextMenu", "main-menubar", "contentAreaContextMenu"]) {
      const target = document.getElementById(id);
      if (target) {
        observer.observe(target, { childList: true, subtree: true, characterData: true });
      }
    }
  };
  if (document.readyState === "complete") {
    initDeBrand();
  } else {
    window.addEventListener("load", initDeBrand, { once: true });
  }



  // ---- Memory watchdog: keep long sessions flat --------------------------
  // When the browser's total memory crosses the limit, the least recently
  // used background tabs are unloaded until it is back under control.
  const LIMIT_MB = Services.prefs.getIntPref("mercury.memory.limit_mb", 6000);
  const PER_TAB_MB = 25;
  const checkMemory = async () => {
    if (
      !Services.prefs.getBoolPref("mercury.memory.watchdog", true) ||
      !ChromeUtils.requestProcInfo
    ) {
      return;
    }
    try {
      const info = await ChromeUtils.requestProcInfo();
      const flat = [];
      const walk = (p) => {
        flat.push(p);
        for (const child of p.children || []) {
          walk(child);
        }
      };
      walk(info);
      const totalMB =
        flat.reduce((sum, p) => sum + (p.memory || 0), 0) / 1024 / 1024;
      if (totalMB <= LIMIT_MB) {
        return;
      }
      const excess = Math.min(
        5,
        Math.ceil((totalMB - LIMIT_MB) / PER_TAB_MB)
      );
      const candidates = [...gBrowser.tabs]
        .filter(
          (tab) =>
            !tab.selected &&
            !tab.hidden &&
            !tab.hasAttribute("pending") &&
            !tab.pinned &&
            !tab.hasAttribute("mercury-history-paused") &&
            tab.linkedBrowser
        )
        .sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0))
        .slice(0, excess);
      for (const tab of candidates) {
        gBrowser.discardBrowser(tab);
      }
    } catch (e) {}
  };
  setInterval(checkMemory, 60000);

  // ---- Sidebery integration ----------------------------------------------
  // Sidebery is the tab manager; open its sidebar at startup and let it own
  // the vertical tab space (the native vertical strip is hidden in CSS).
  const SIDEBERY_SIDEBAR = "_3c078156-979c-498b-8990-85f7987dd929_-sidebar-action";
  let sideberyTries = 0;
  const setupSidebery = () => {
    try {
      if (SidebarController?.currentID === SIDEBERY_SIDEBAR) {
        return; // open: stop trying
      }
      if (window.SidebarController?.sidebars?.has(SIDEBERY_SIDEBAR)) {
        SidebarController.toggle(SIDEBERY_SIDEBAR);
        return;
      }
    } catch (e) {}
    // The extension may not be registered yet at startup: keep retrying for
    // a while instead of giving up on the first attempt.
    if (sideberyTries++ < 20) {
      setTimeout(setupSidebery, 700);
    }
  };
  setTimeout(setupSidebery, 800);

  // ---- Toolbar shortcuts -------------------------------------------------
  // The sidebar launcher rail is hidden in CSS, so History and Passwords get
  // first-class buttons in the nav row instead.
  const setupNavButtons = () => {
    const target = document.getElementById("nav-bar-customization-target");
    if (!target || document.getElementById("mercury-history-button")) {
      return;
    }
    const makeButton = (id, label, icon, command) => {
      const btn = document.createXULElement("toolbarbutton");
      btn.id = id;
      btn.setAttribute("class", "toolbarbutton-1 chromeclass-toolbar-additional");
      btn.setAttribute("label", label);
      btn.setAttribute("tooltiptext", label);
      btn.style.listStyleImage = `url("${icon}")`;
      btn.style.setProperty("-moz-context-properties", "fill, fill-opacity");
      btn.style.setProperty("fill", "currentColor");
      btn.addEventListener("command", command);
      return btn;
    };
    const history = makeButton(
      "mercury-history-button",
      "History",
      "chrome://browser/skin/history.svg",
      () => SidebarController.toggle("viewHistorySidebar")
    );
    const passwords = makeButton(
      "mercury-logins-button",
      "Passwords",
      "chrome://browser/skin/login.svg",
      () => openTrustedLinkIn("about:logins", "tab")
    );
    const urlbar = document.getElementById("urlbar-container");
    target.insertBefore(history, urlbar ? urlbar.nextSibling : target.firstChild);
    target.insertBefore(passwords, history.nextSibling);
  };
  setTimeout(setupNavButtons, 1200);
  // Restore paused tabs from the session store and follow newly opened ones.
  for (const tab of gBrowser.tabs) {
    restorePaused(tab);
  }
  gBrowser.tabContainer.addEventListener("TabOpen", (event) => {
    restorePaused(event.target);
    syncInheritedPauses();
  });

  // Keep the site-pause indicator in sync with navigation.
  gBrowser.addTabsProgressListener({
    onLocationChange(browser) {
      const tab = gBrowser.getTabForBrowser(browser);
      if (!tab) {
        return;
      }
      markSitePaused(tab);
      notePausedTab(tab);
      // Navigated onto a URL that was paused before (reopened tab, lazy
      // restore): bring the pause back.
      if (!pausedTabs.has(tab)) {
        const url = tabUrl(tab);
        if (url && pausedUrls.has(url)) {
          markPaused(tab, Date.now());
        }
      }
      updateCurrentPaused();
      syncGroupPauses();
    },
  });
  gBrowser.tabContainer.addEventListener("TabSelect", markAllSitePaused);
  gBrowser.tabContainer.addEventListener("TabSelect", updateCurrentPaused);
  markAllSitePaused();
  updateCurrentPaused();
  // Sidebery signals group pause by writing tab session values; poll for
  // changes (the extension has no direct channel into the chrome).
  syncGroupPauses();
  setInterval(syncGroupPauses, 3000);
})();






