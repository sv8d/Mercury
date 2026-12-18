// Builds every strip feature at once and audits horizontal geometry.
// Usage: node full-check-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-full-check.png';
const socket = net.connect(port, '127.0.0.1');
let buffer = Buffer.alloc(0);
let nextId = 1;
const pending = new Map();

function send(name, parameters = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const json = JSON.stringify([0, id, name, parameters]);
    socket.write(Buffer.byteLength(json) + ':' + json);
  });
}

function pump() {
  for (;;) {
    const colon = buffer.indexOf(0x3a);
    if (colon < 0) return;
    const length = Number(buffer.subarray(0, colon).toString());
    if (!Number.isFinite(length) || buffer.length < colon + 1 + length) return;
    const body = buffer.subarray(colon + 1, colon + 1 + length).toString();
    buffer = buffer.subarray(colon + 1 + length);
    const message = JSON.parse(body);
    if (Array.isArray(message)) {
      const [, id, error, result] = message;
      const entry = pending.get(id);
      if (entry) {
        pending.delete(id);
        if (error) entry.reject(new Error(JSON.stringify(error)));
        else entry.resolve(result);
      }
    } else if (message.applicationType) {
      run().catch((error) => {
        console.error('FATAL ' + String(error));
        process.exit(1);
      });
    }
  }
}

socket.on('data', (data) => {
  buffer = Buffer.concat([buffer, data]);
  pump();
});
socket.on('error', (error) => {
  console.error('SOCKET_ERROR ' + error.message);
  process.exit(1);
});

const setup = `
  return (async () => {
    const g = window.gBrowser;
    const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    while (g.tabs.length > 1) g.removeTab(g.tabs[g.tabs.length - 1]);
    g.addTab("https://www.youtube.com/", opts);
    const pin = g.addTab("https://monkeytype.com/", opts);
    g.pinTab(pin);
    const ess = g.addTab("https://example.com/", opts);
    g.pinTab(ess);
    window.gZenPinnedTabManager.addToEssentials(ess);
    const f1 = g.addTab("https://example.org/", opts);
    const f2 = g.addTab("https://example.net/", opts);
    window.gZenFolders.createFolder([f1, f2], { label: "Folder" });
    const gr1 = g.addTab("https://www.erowid.org/", opts);
    const gr2 = g.addTab("https://www.mozilla.org/", opts);
    g.addTabGroup([gr1, gr2], { label: "Group", color: "blue", insertBefore: g.tabs[g.tabs.length - 1] });
    const s1 = g.addTab("https://example.com/split1", opts);
    const s2 = g.addTab("https://example.com/split2", opts);
    g.addTabSplitView([s1, s2], {});
    g.selectedTab = g.tabs[0];
    await wait(500);
    const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
    if (sb) sb.scrollLeft = 0;
    return "ok tabs=" + g.tabs.length;
  })();
`;

const audit = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const problems = [];
    // Diagnose: is the JS alignment applied, and does a manual run stick?
    const secs = [...document.querySelectorAll(".zen-workspace-tabs-section:not(.zen-essentials-container)")];
    const diag = {
      before: secs.map((s) => ({ transform: s.style.getPropertyValue("transform"), top: Math.round(s.getBoundingClientRect().top) }))
    };
    window.gZenVerticalTabsManager?._mercuryHorizontalTabsLayout?.();
    await new Promise((r) => setTimeout(r, 400));
    diag.after = secs.map((s) => ({ transform: s.style.getPropertyValue("transform"), top: Math.round(s.getBoundingClientRect().top) }));
    const tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
      const label = t.querySelector(".tab-label");
      const cont = t.querySelector(".tab-label-container");
      const content = t.querySelector(".tab-content");
      const cs = label ? getComputedStyle(label) : null;
      return {
      label: t.textContent.trim().slice(0, 18),
      rect: rect(t),
      contentRect: content ? rect(content) : null,
      labelRect: label ? rect(label) : null,
      labelContainerRect: cont ? rect(cont) : null,
      labelTransform: cs ? cs.transform : null,
      labelMargin: cs ? cs.margin : null,
      labelFontSize: cs ? cs.fontSize : null,
      containerOverflow: cont ? getComputedStyle(cont).overflow : null,
      flags: [t.hasAttribute("zen-essential") ? "ess" : "",
              t.hasAttribute("pinned") ? "pin" : "",
              t.closest("tab-group") ? "grp" : "",
              t.closest("zen-folder") ? "fld" : "",
              t.closest("tab-split-view-wrapper") ? "spl" : "",
              t.hasAttribute("selected") || t.hasAttribute("visuallyselected") ? "sel" : ""].filter(Boolean).join(",")
      };
    });
    for (const t of tabs) {
      const [x, y, w, h] = t.rect;
      if (w === 0 && h === 0) continue;
      if (Math.abs(y - 3) > 1) problems.push("tab y=" + y + " (" + t.label + ")");
      if (h !== 30) problems.push("tab h=" + h + " (" + t.label + ")");
      if (w < 28) problems.push("tab w=" + w + " (" + t.label + ")");
    }
    const vis = tabs.filter((t) => t.rect[2] > 0 && t.rect[3] > 0).sort((a, b) => a.rect[0] - b.rect[0]);
    for (let i = 1; i < vis.length; i++) {
      const prev = vis[i - 1].rect;
      const cur = vis[i].rect;
      if (prev[0] + prev[2] > cur[0] + 1) {
        problems.push("overlap " + vis[i - 1].label + " / " + vis[i].label + " (" + (prev[0] + prev[2] - cur[0]) + "px)");
      }
    }
    const sections = [...document.querySelectorAll(".zen-workspace-tabs-section:not(.zen-essentials-container)")].map((s) => ({
      rect: rect(s), collapsed: !!s.closest("[collapsed]")
    }));
    for (const s of sections) {
      if (!s.collapsed && s.rect[3] && (s.rect[1] < 0 || s.rect[1] + s.rect[3] > 37)) {
        problems.push("section outside strip y=" + s.rect[1] + " h=" + s.rect[3]);
      }
    }
    const ab = document.querySelector("#tabbrowser-arrowscrollbox");
    const sb = ab?.shadowRoot?.querySelector('[part~="scrollbox"]');
    const dbgChain = [];
    {
      const l = (() => {
        for (const t of document.querySelectorAll(".tabbrowser-tab")) {
          const x = t.querySelector(".tab-label");
          if (x && x.getBoundingClientRect().width > 0 && !t.hasAttribute("zen-essential")) return x;
        }
        return null;
      })();
      let n = l;
      while (n && n.id !== "tabbrowser-tabs") {
        const cs = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        dbgChain.push({
          tag: n.tagName.toLowerCase(), cls: (n.getAttribute("class") || "").slice(0, 30),
          rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
          overflow: cs.overflow, overflowX: cs.overflowX, overflowY: cs.overflowY,
          clip: cs.clip, clipPath: cs.clipPath, contain: cs.contain,
          transform: cs.transform, lineHeight: cs.lineHeight, fontSize: cs.fontSize,
          fontFamily: cs.fontFamily.slice(0, 40)
        });
        n = n.parentElement;
      }
    }
    // Paint debug: mark the first tab label so the screenshot shows where
    // its layout box sits relative to the rendered glyphs.
    const lab = (() => {
      const tabs = [...document.querySelectorAll(".tabbrowser-tab")];
      for (const t of tabs) {
        const l = t.querySelector(".tab-label");
        if (l && l.getBoundingClientRect().width > 0 && !t.hasAttribute("zen-essential")) return l;
      }
      return null;
    })();
    if (lab) {
      lab.style.setProperty("background", "rgba(255,0,0,0.55)", "important");
      lab.style.setProperty("outline", "1px solid blue", "important");
      lab.style.setProperty("line-height", "30px", "important");
      const cont = lab.closest(".tab-label-container");
      if (cont) {
        cont.style.setProperty("background", "rgba(0,128,0,0.35)", "important");
      }
      const tc = lab.closest(".tab-content");
      if (tc) {
        tc.style.setProperty("outline", "2px solid orange", "important");
      }
      // Second labelled tab: test overflow instead of line-height.
      const tabs2 = [...document.querySelectorAll(".tabbrowser-tab")].filter((t) =>
        t.querySelector(".tab-label")?.getBoundingClientRect().width > 0 && !t.hasAttribute("zen-essential"));
      const lab2 = tabs2[1]?.querySelector(".tab-label");
      if (lab2) {
        lab2.style.setProperty("background", "rgba(255,0,255,0.5)", "important");
        lab2.style.setProperty("overflow", "visible", "important");
        const c2 = lab2.closest(".tab-label-container");
        if (c2) c2.style.setProperty("overflow", "visible", "important");
      }
      // Third: test font normalisation.
      const lab3 = tabs2[2]?.querySelector(".tab-label");
      if (lab3) {
        lab3.style.setProperty("background", "rgba(0,128,255,0.5)", "important");
        lab3.style.setProperty("font-family", "sans-serif", "important");
        lab3.style.setProperty("font-size", "12px", "important");
        lab3.style.setProperty("line-height", "normal", "important");
      }
    }
    return JSON.stringify({
      problems: problems,
      diag: diag,
      dbgChain: dbgChain,
      tabs: tabs,
      sections: sections,
      scroll: sb ? { clientW: sb.clientWidth, scrollW: sb.scrollWidth, scrollLeft: sb.scrollLeft,
                    scrollTop: sb.scrollTop, clientH: sb.clientHeight, scrollH: sb.scrollHeight } : null,
      hostScroll: ab ? { scrollTop: ab.scrollTop, scrollLeft: ab.scrollLeft } : null,
      win: [window.innerWidth, window.innerHeight]
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const s = await send('WebDriver:ExecuteScript', { script: setup, args: [] });
  console.log('SETUP ' + String(s && s.value !== undefined ? s.value : s));
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const d = await send('WebDriver:ExecuteScript', { script: audit, args: [] });
  console.log(String(d && d.value !== undefined ? d.value : d));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
