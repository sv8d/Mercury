// Creates a folder named "New folder" and dumps its label chip internals.
// Usage: node folder-ui-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-folder-ui.png';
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
    const t1 = g.addTab("https://example.com/", opts);
    const t2 = g.addTab("https://example.org/", opts);
    window.gZenFolders.createFolder([t1, t2], { label: "New folder" });
    g.selectedTab = g.tabs[0];
    return "ok";
  })();
`;

const dump = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const folders = [...document.querySelectorAll("zen-folder")];
    const last = folders[folders.length - 1];
    if (!last) return "no-folder";
    const label = last.querySelector(".tab-group-label-container");
    const kids = [];
    const walk = (el, depth) => {
      if (!el || depth > 4) return;
      const cs = getComputedStyle(el);
      kids.push({
        tag: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 40),
        rect: rect(el), display: cs.display, position: cs.position,
        opacity: cs.opacity, visibility: cs.visibility,
        text: el.childElementCount === 0 ? el.textContent.trim().slice(0, 20) : ""
      });
      for (const c of el.children) walk(c, depth + 1);
    };
    if (label) walk(label, 0);
    return JSON.stringify({
      folderRect: rect(last),
      folderAttrs: [...last.attributes].map((a) => a.name + "=" + a.value.slice(0, 24)),
      labelRect: label ? rect(label) : null,
      labelChildren: kids
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const s = await send('WebDriver:ExecuteScript', { script: setup, args: [] });
  console.log('SETUP ' + String(s && s.value !== undefined ? s.value : s));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await send('WebDriver:ExecuteScript', {
    script: `const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]'); if (sb) sb.scrollLeft = 0; return sb ? sb.scrollLeft : 'none';`,
    args: [],
  });
  await new Promise((resolve) => setTimeout(resolve, 400));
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
