// Hovers a folder label, dumps its paint info and screenshots the corner.
// Usage: node folder-hover-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'C:\\Users\\souli\\AppData\\Local\\Temp\\opencode\\folder-hover-temp.png';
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

async function exec(script) {
  const r = await send('WebDriver:ExecuteScript', { script, args: [] });
  return r && r.value !== undefined ? r.value : r;
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const setup = await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      const t1 = g.addTab("https://example.com/", opts);
      const t2 = g.addTab("https://example.org/", opts);
      const folder = window.gZenFolders.createFolder([t1, t2], { label: "New folder" });
      g.selectedTab = g.tabs[0];
      await new Promise((r) => setTimeout(r, 800));
      const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
      if (sb) sb.scrollLeft = 0;
      await new Promise((r) => setTimeout(r, 300));
      const label = folder.querySelector(".tab-group-label-container");
      const r = label.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), rect: [r.x, r.y, r.width, r.height].map(Math.round) });
    })();
  `);
  console.log('LABEL ' + String(setup));
  let pt;
  try { pt = JSON.parse(String(setup)); } catch (e) { pt = null; }
  if (pt) {
    await send('WebDriver:PerformActions', {
      actions: [{
        type: 'pointer', id: 'mouse1', parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', duration: 100, origin: 'viewport', x: pt.x, y: pt.y },
          { type: 'pause', duration: 800 },
        ],
      }],
    }).catch((e) => console.log('ACTIONS_ERR ' + e.message));
    await new Promise((r) => setTimeout(r, 300));
  }
  const info = await exec(`
    return (async () => {
      const folder = [...document.querySelectorAll("zen-folder")].pop();
      const label = folder.querySelector(".tab-group-label-container");
      const cs = getComputedStyle(label);
      const b = getComputedStyle(label, "::before");
      const a = getComputedStyle(label, "::after");
      const r = (el) => { const x = el.getBoundingClientRect(); return [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)]; };
      return JSON.stringify({
        labelRect: r(label),
        bg: cs.backgroundColor, borderRadius: cs.borderRadius, outline: cs.outline,
        before: { content: b.content, bg: b.backgroundColor, rect: null, position: b.position,
                  inset: [b.top, b.right, b.bottom, b.left].join(" "), radius: b.borderRadius },
        after: { content: a.content, bg: a.backgroundColor, position: a.position },
        iconRect: folder.querySelector(".tab-group-folder-icon") ? r(folder.querySelector(".tab-group-folder-icon")) : null
      }, null, 1);
    })();
  `);
  console.log(String(info));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
