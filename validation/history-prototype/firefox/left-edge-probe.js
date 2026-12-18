// Builds a rich strip (essential, pinned, folder, group, many tabs) and
// dumps what paints at the far-left corner. Usage: node left-edge-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-left-edge.png';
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
    const ess = g.addTab("https://monkeytype.com/", opts);
    g.pinTab(ess);
    window.gZenPinnedTabManager.addToEssentials(ess);
    const p1 = g.addTab("https://example.com/", opts);
    g.pinTab(p1);
    const f1 = g.addTab("https://example.org/", opts);
    const f2 = g.addTab("https://example.net/", opts);
    window.gZenFolders.createFolder([f1, f2], { label: "Folder" });
    const gr1 = g.addTab("https://www.erowid.org/", opts);
    const gr2 = g.addTab("https://www.mozilla.org/", opts);
    g.addTabGroup([gr1, gr2], { label: "Group 1", color: "blue", insertBefore: g.tabs[g.tabs.length - 1] });
    for (let i = 0; i < 10; i++) g.addTab("https://example.com/" + i, opts);
    g.selectedTab = g.tabs[1];
    await new Promise((r) => setTimeout(r, 800));
    const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
    if (sb) sb.scrollLeft = 0;
    return "ok tabs=" + g.tabs.length;
  })();
`;

const dump = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const pack = (el) => el ? ({
      tag: el.tagName.toLowerCase(), id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 40), rect: rect(el)
    }) : null;
    const points = [];
    for (const y of [2, 8, 16, 24, 32]) {
      for (const x of [1, 6, 12, 20, 28, 36, 44]) {
        const els = document.elementsFromPoint(x, y).slice(0, 3).map(pack);
        points.push({ x: x, y: y, stack: els });
      }
    }
    const ess = document.querySelector("#zen-essentials");
    const firstTab = document.querySelector(".tabbrowser-tab");
    return JSON.stringify({
      points: points,
      essentials: ess ? { rect: rect(ess), children: [...ess.querySelectorAll(".zen-essentials-container, .tabbrowser-tab")].map(pack) } : null,
      firstTab: pack(firstTab),
      sections: [...document.querySelectorAll(".zen-workspace-tabs-section:not(.zen-essentials-container)")].map(pack)
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1200));
  const s = await send('WebDriver:ExecuteScript', { script: setup, args: [] });
  console.log('SETUP ' + String(s && s.value !== undefined ? s.value : s));
  await new Promise((r) => setTimeout(r, 1500));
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
