// Creates a tab group, dumps its geometry/styles, and screenshots the strip.
// Usage: node group-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-group-probe.png';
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
    if (!g) return "no-gbrowser";
    if (typeof g.addTabGroup !== "function") return "no-addTabGroup";
    const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    const t1 = g.addTab("https://example.com/", opts);
    const t2 = g.addTab("https://www.erowid.org/", opts);
    const grp = g.addTabGroup([t1, t2], { label: "Research", color: "blue", insertBefore: g.tabs[0] });
    g.selectedTab = g.tabs[0];
    return "ok group=" + (grp ? grp.id : "null") + " tabs=" + g.tabs.length;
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
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 50),
        rect: rect(el),
        display: cs.display, position: cs.position,
        margin: [cs.marginLeft, cs.marginRight, cs.marginTop, cs.marginBottom].join("/"),
        padding: [cs.paddingLeft, cs.paddingRight, cs.paddingTop, cs.paddingBottom].join("/"),
        overflow: cs.overflow, flex: cs.flex
      };
    };
    const out = {};
    out.groupEls = [...document.querySelectorAll("tab-group, tab-group-label-container, .tab-group-label, .tab-group-label-container")].map(pack);
    // Ancestor chain of the first grouped tab.
    const grouped = [...document.querySelectorAll(".tabbrowser-tab")].find((t) => t.getAttribute("group") || t.closest("tab-group"));
    out.chain = [];
    let n = grouped;
    while (n && n.id !== "tabbrowser-arrowscrollbox") {
      const cs = getComputedStyle(n);
      out.chain.push({
        tag: n.tagName.toLowerCase(), id: n.id || null,
        cls: (n.getAttribute("class") || "").slice(0, 40),
        orient: n.getAttribute("orient"),
        rect: rect(n), display: cs.display, flexDir: cs.flexDirection,
        position: cs.position, margin: cs.margin, padding: cs.padding
      });
      n = n.parentElement;
    }
    out.groupAttrs = (() => {
      const g = document.querySelector("tab-group");
      return g ? [...g.attributes].map((a) => a.name + "=" + a.value.slice(0, 40)) : null;
    })();
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
      label: t.textContent.trim().slice(0, 24),
      rect: rect(t),
      group: t.getAttribute("group"),
      attrs: [...t.attributes].map((a) => a.name).join(","),
      content: pack(t.querySelector(".tab-content")),
      iconStack: pack(t.querySelector(".tab-icon-stack")),
      labelEl: pack(t.querySelector(".tab-label")),
      close: pack(t.querySelector(".tab-close-button"))
    }));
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
