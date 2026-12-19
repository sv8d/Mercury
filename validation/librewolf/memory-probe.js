// Measures content memory before/after discarding tabs, and checks the
// ad-blocking setup. Usage: node memory-probe.js <port>
const net = require('net');

const port = Number(process.argv[2] || 2829);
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

const memScript = `
  return (async () => {
    if (!ChromeUtils.requestProcInfo) return "no-requestProcInfo";
    const info = await ChromeUtils.requestProcInfo();
    // The API returns a process tree (root with children).
    const flat = [];
    const walk = (p) => { flat.push(p); for (const c of p.children || []) walk(c); };
    walk(info);
    const sum = flat.reduce((acc, p) => acc + (p.memory || 0), 0);
    return JSON.stringify({ count: flat.length, totalMB: Math.round(sum / 1024 / 1024),
      byType: flat.reduce((acc, p) => { acc[p.type] = (acc[p.type] || 0) + Math.round((p.memory || 0) / 1024 / 1024); return acc; }, {}) });
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const env = await exec(`
    return (() => {
      const pref = (n, d) => { try { return String(Services.prefs.getStringPref(n, d)); } catch (e) { return "?"; } };
      let ubo = "missing";
      try { const p = WebExtensionPolicy.getByID("uBlock0@raymondhill.net"); ubo = p ? p.active : "missing"; } catch (e) { ubo = "err"; }
      return JSON.stringify({ uboActive: ubo,
        contentBlocking: pref("browser.contentblocking.category", "?"),
        trrMode: pref("network.trr.mode", "0"),
        trrUri: pref("network.trr.uri", ""),
        unloadOnLowMemory: pref("browser.tabs.unloadOnLowMemory", "?") });
    })();
  `);
  console.log('ENV ' + String(env));
  console.log('MEM START ' + String(await exec(memScript)));
  await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      while (g.tabs.length < 13) g.addTab("https://example.com/", opts);
      await new Promise((r) => setTimeout(r, 3000));
      return "tabs=" + g.tabs.length;
    })();
  `);
  console.log('MEM 12 TABS ' + String(await exec(memScript)));
  const discarded = await exec(`
    return (async () => {
      const g = window.gBrowser;
      let n = 0;
      for (const t of g.tabs.slice(1, 7)) {
        if (!t.selected && g.discardBrowser(t)) { n++; }
      }
      await new Promise((r) => setTimeout(r, 2500));
      return "discarded=" + n;
    })();
  `);
  console.log('DISCARD ' + String(discarded));
  console.log('MEM AFTER DISCARD ' + String(await exec(memScript)));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}




