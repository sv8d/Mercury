// End-to-end UX audit of the horizontal strip: builds every tab flavour,
// measures, then squeezes the strip and measures again. Usage: node ux-audit.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-ux-audit.png';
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
    const s1 = g.addTab("https://example.com/s1", opts);
    const s2 = g.addTab("https://example.com/s2", opts);
    g.addTabSplitView([s1, s2], {});
    g.selectedTab = g.tabs[0];
    await new Promise((r) => setTimeout(r, 600));
    const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
    if (sb) sb.scrollLeft = 0;
    return "ok tabs=" + g.tabs.length;
  })();
`;

const measure = (label) => `
  return (async () => {
    const problems = [];
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
      const r = t.getBoundingClientRect();
      const lab = t.querySelector(".tab-label-container");
      const labCS = lab ? getComputedStyle(lab) : null;
      const chainArr = [];
      {
        let el = t;
        for (let i = 0; i < 4 && el; i++) {
          chainArr.push(el.tagName.toLowerCase() + "." + (el.getAttribute("class") || "").split(" ")[0] + "@" + rect(el).join(","));
          el = el.parentElement;
        }
      }
      return {
        chain: chainArr.join(" < "),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        hiddenByCss: r.width === 0 && r.height === 0,
        ml: getComputedStyle(t).marginLeft,
        mr: getComputedStyle(t).marginRight,
        flex: getComputedStyle(t).flex,
        pos: getComputedStyle(t).position,
        left: getComputedStyle(t).left,
        transform: getComputedStyle(t).transform,
        heightAnimating: t.hasAttribute("height-animating"),
        ess: t.hasAttribute("zen-essential"),
        pin: t.hasAttribute("pinned"),
        grp: !!t.closest("tab-group"),
        fld: !!t.closest("zen-folder"),
        spl: !!t.closest("tab-split-view-wrapper"),
        sel: t.hasAttribute("selected") || t.hasAttribute("visuallyselected"),
        labelDisplay: labCS ? labCS.display : "none"
      };
    });
    for (const t of tabs) {
      if (t.hiddenByCss) continue;
      const [x, y, w, h] = t.rect;
      if (y < 2 || y > 5) problems.push("y=" + y);
      if (h !== 30) problems.push("h=" + h);
      if (w < 28) problems.push("w=" + w);
    }
    const vis = tabs.filter((t) => !t.hiddenByCss).sort((a, b) => a.rect[0] - b.rect[0]);
    const tagOf = (t) => [t.ess ? "ess" : "", t.pin ? "pin" : "", t.grp ? "grp" : "", t.fld ? "fld" : "",
      t.spl ? "spl" : "", t.sel ? "sel" : ""].filter(Boolean).join("+") || "tab";
    for (let i = 1; i < vis.length; i++) {
      const a = vis[i - 1].rect, b = vis[i].rect;
      const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
      if (ox > 1) {
        const fmt = (t) => "[" + tagOf(t) + "] " + t.rect.join(",") + " ml=" + t.ml + " mr=" + t.mr +
          " flex=" + t.flex + " pos=" + t.pos + " left=" + t.left + " transform=" + t.transform +
          " anim=" + t.heightAnimating;
        problems.push("overlap " + ox + "px: " + fmt(vis[i - 1]) + "  /  " + fmt(vis[i]) +
          " || chainA: " + vis[i - 1].chain + " || chainB: " + vis[i].chain);
      }
    }
    const sections = [...document.querySelectorAll(".zen-workspace-tabs-section:not(.zen-essentials-container)")];
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      if (r.height && (r.top < -1 || r.bottom > 38)) problems.push("section y=" + Math.round(r.top) + " h=" + Math.round(r.height));
    }
    const essLab = [...document.querySelectorAll(".tabbrowser-tab[zen-essential] .tab-label-container")]
      .map((l) => getComputedStyle(l).display);
    if (essLab.some((d) => d !== "none")) problems.push("essential label visible");
    const empty = [...document.querySelectorAll(".tabbrowser-tab[zen-empty-tab]")]
      .map((t) => getComputedStyle(t).display);
    if (empty.some((d) => d !== "none")) problems.push("empty tab visible");
    const per = document.querySelector("#tabbrowser-arrowscrollbox-periphery");
    const perRect = per ? rect(per) : null;
    if (perRect && perRect[3] && (perRect[1] < 0 || perRect[1] + perRect[3] > 37)) problems.push("periphery outside row " + perRect.join(","));
    if (perRect && perRect[0] + perRect[2] > 1280 - 138) problems.push("periphery under window controls");
    const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
    const narrow = vis.filter((t) => t.rect[2] <= 44).length;
    const widths = vis.map((t) => t.rect[2]);
    return JSON.stringify({
      label: ${JSON.stringify(label)},
      problems: problems,
      narrowTabs: narrow,
      widths: widths,
      maxWidth: Math.max(...widths, 0),
      labelsVisible: vis.filter((t) => t.labelDisplay !== "none").length,
      scroll: sb ? { cw: sb.clientWidth, sw: sb.scrollWidth, left: Math.round(sb.scrollLeft) } : null,
      periphery: perRect,
      win: [window.innerWidth, window.innerHeight]
    }, null, 1);
  })();
`;

async function exec(script) {
  const r = await send('WebDriver:ExecuteScript', { script, args: [] });
  return r && r.value !== undefined ? r.value : r;
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1200));
  console.log('SETUP ' + String(await exec(setup)));
  await new Promise((r) => setTimeout(r, 1800));
  console.log('FEW ' + String(await exec(measure('few-tabs'))));
  // Squeeze: add 20 more tabs.
  await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      for (let i = 0; i < 20; i++) g.addTab("https://example.com/" + i, opts);
      g.selectedTab = g.tabs[0];
      await new Promise((r) => setTimeout(r, 900));
      return "added";
    })();
  `);
  console.log('MANY ' + String(await exec(measure('many-tabs'))));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
