// Builds a controlled demo strip (normal, essential, folder, group tabs)
// and screenshots it. Usage: node demo-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-demo-strip.png';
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
    const yt = g.addTab("https://www.youtube.com/", opts);
    const ex = g.addTab("https://example.com/", opts);
    const ess = g.addTab("https://monkeytype.com/", opts);
    g.pinTab(ess);
    window.gZenPinnedTabManager.addToEssentials(ess);
    const f1 = g.addTab("https://example.org/", opts);
    const f2 = g.addTab("https://example.net/", opts);
    window.gZenFolders.createFolder([f1, f2], { label: "Research" });
    const gr1 = g.addTab("https://www.erowid.org/", opts);
    const gr2 = g.addTab("https://www.mozilla.org/", opts);
    g.addTabGroup([gr1, gr2], { label: "Reading", color: "blue", insertBefore: g.tabs[g.tabs.length - 1] });
    g.selectedTab = g.tabs[0];
    return "ok tabs=" + g.tabs.length;
  })();
`;

const dump = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const out = {};
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
      label: t.textContent.trim().slice(0, 22),
      rect: rect(t),
      ess: t.hasAttribute("zen-essential"),
      pin: t.hasAttribute("pinned"),
      group: !!t.closest("tab-group")
    }));
    const tabsEl = document.querySelector("#tabbrowser-tabs");
    out.tabbrowserTabsChildren = tabsEl ? [...tabsEl.children].map((el) => ({
      tag: el.tagName.toLowerCase(), id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 30), rect: rect(el)
    })) : null;
    const grouped = [...document.querySelectorAll(".tabbrowser-tab")].find((t) => t.closest("tab-group"));
    out.groupChain = [];
    let n = grouped;
    while (n && out.groupChain.length < 12) {
      out.groupChain.push({ tag: n.tagName.toLowerCase(), id: n.id || null,
        cls: (n.getAttribute("class") || "").slice(0, 30), rect: rect(n) });
      n = n.parentElement;
    }
    const ab = document.querySelector("#tabbrowser-arrowscrollbox");
    const sb = ab && ab.shadowRoot ? ab.shadowRoot.querySelector('[part~="scrollbox"]') : null;
    out.scrollState = sb ? {
      scrollTop: sb.scrollTop, scrollLeft: sb.scrollLeft,
      scrollHeight: sb.scrollHeight, clientHeight: sb.clientHeight,
      scrollWidth: sb.scrollWidth, clientWidth: sb.clientWidth
    } : "none";
    out.offenders = [...document.querySelectorAll("#tabbrowser-tabs *")].map((el) => {
      const r = rect(el);
      return { tag: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 30), rect: r };
    }).filter((o) => o.rect[1] < 0 || o.rect[1] + o.rect[3] > 36).slice(0, 30);
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const s = await send('WebDriver:ExecuteScript', { script: setup, args: [] });
  console.log('SETUP ' + String(s && s.value !== undefined ? s.value : s));
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const d = await send('WebDriver:ExecuteScript', { script: dump, args: [] });
  console.log(String(d && d.value !== undefined ? d.value : d));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
