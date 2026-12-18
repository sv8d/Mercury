// Creates an essential tab, dumps essentials geometry, and screenshots.
// Usage: node essentials-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-essentials-probe.png';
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
    const t = g.addTab("https://monkeytype.com/", opts);
    g.pinTab(t);
    window.gZenPinnedTabManager.addToEssentials(t);
    return "ok tabs=" + g.tabs.length;
  })();
`;

const dump = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const pack = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 40),
        rect: rect(el), display: cs.display, position: cs.position,
        flexDir: cs.flexDirection, margin: cs.margin, padding: cs.padding,
        gap: cs.gap, width: cs.width, minWidth: cs.minWidth, maxWidth: cs.maxWidth,
        height: cs.height, minHeight: cs.minHeight, maxHeight: cs.maxHeight,
        gridCols: cs.gridTemplateColumns
      };
    };
    const out = {};
    for (const sel of ["#zen-essentials", ".zen-essentials-container", "#pinned-tabs-container",
                       ".zen-workspace-pinned-tabs-section", ".zen-workspace-normal-tabs-section",
                       "zen-workspace", "#tabbrowser-arrowscrollbox", ".workspace-arrowscrollbox"]) {
      out[sel] = pack(document.querySelector(sel));
    }
    out.essentialsChain = [];
    let n = document.querySelector(".tabbrowser-tab[zen-essential]");
    while (n && out.essentialsChain.length < 10) {
      out.essentialsChain.push(pack(n));
      n = n.parentElement;
    }
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
      label: t.textContent.trim().slice(0, 18),
      rect: rect(t),
      essential: t.hasAttribute("zen-essential"),
      pinned: t.hasAttribute("pinned"),
      content: pack(t.querySelector(".tab-content")),
      stack: pack(t.querySelector(".tab-stack")),
      icon: pack(t.querySelector(".tab-icon-stack")),
      labelEl: pack(t.querySelector(".tab-label-container")),
      close: pack(t.querySelector(".tab-close-button"))
    }));
    const sec = document.querySelector(".zen-workspace-pinned-tabs-section");
    out.pinnedChildren = sec ? [...sec.children].map(pack) : null;
    out.pinnedCS = sec ? (() => { const cs = getComputedStyle(sec); return {
      h: cs.height, minH: cs.minHeight, maxH: cs.maxHeight, flexDir: cs.flexDirection,
      align: cs.alignItems, pad: cs.padding, margin: cs.margin,
      styleAttr: sec.getAttribute("style"),
      alignSelf: cs.alignSelf, flex: cs.flex, boxSizing: cs.boxSizing }; })() : null;
    out.pinnedParents = sec ? (() => {
      const arr = [];
      let p = sec.parentElement;
      while (p && p.id !== "navigator-toolbox") {
        const cs = getComputedStyle(p);
        arr.push({ tag: p.tagName.toLowerCase(), id: p.id || null,
          cls: (p.getAttribute("class") || "").slice(0, 40),
          rect: rect(p), h: cs.height, minH: cs.minHeight, maxH: cs.maxHeight,
          align: cs.alignItems, flexDir: cs.flexDirection, margin: cs.margin });
        p = p.parentElement;
      }
      return arr;
    })() : null;
    out.arrowboxes = [...document.querySelectorAll(".workspace-arrowscrollbox")].map(pack);
    const ab = document.querySelector(".workspace-arrowscrollbox");
    out.abTest = ab ? { styleAttr: ab.getAttribute("style"), matches: ab.matches(".workspace-arrowscrollbox"), before: rect(ab) } : null;
    if (ab) {
      ab.style.setProperty("height", "36px", "important");
      out.abTest.after = rect(ab);
      out.abTest.csAfter = getComputedStyle(ab).height;
      out.abTest.display = getComputedStyle(ab).display;
      out.abTest.transform = getComputedStyle(ab).transform;
      out.abTest.offsetHeight = ab.offsetHeight;
      out.abTest.clientHeight = ab.clientHeight;
      out.abTest.scrollHeight = ab.scrollHeight;
      out.abTest.offsetTop = ab.offsetTop;
      out.abTest.alignSelf = getComputedStyle(ab).alignSelf;
      out.abTest.childCount = ab.children.length;
      out.abTest.children = [...ab.children].map(pack);
    }
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const s = await send('WebDriver:ExecuteScript', { script: setup, args: [] });
  console.log('SETUP ' + String(s && s.value !== undefined ? s.value : s));
  await new Promise((resolve) => setTimeout(resolve, 1500));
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
