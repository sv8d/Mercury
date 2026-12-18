// Creates a Zen folder, dumps icon/label geometry, and screenshots the strip.
// Usage: node folder-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-folder-probe.png';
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
    if (!window.gZenFolders) return "no-gZenFolders";
    const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    const t1 = g.addTab("https://monkeytype.com/", opts);
    const t2 = g.addTab("https://example.com/", opts);
    const folder = window.gZenFolders.createFolder([t1, t2], { label: "Research" });
    g.selectedTab = g.tabs[0];
    return "ok folder=" + (folder ? folder.id : "null") + " tabs=" + g.tabs.length;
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
        margin: [cs.marginLeft, cs.marginRight].join("/"),
        padding: [cs.paddingLeft, cs.paddingRight].join("/"),
        overflow: cs.overflow, minWidth: cs.minWidth, width: cs.width
      };
    };
    const out = {};
    out.folders = [...document.querySelectorAll("zen-folder, .tab-group-label-container, .tab-group-label")].map(pack);
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
      label: t.textContent.trim().slice(0, 20),
      rect: rect(t),
      attrs: [...t.attributes].map((a) => a.name).join(","),
      content: pack(t.querySelector(".tab-content")),
      iconStack: pack(t.querySelector(".tab-icon-stack")),
      iconImg: pack(t.querySelector(".tab-icon-image")),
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
