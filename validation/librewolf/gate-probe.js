// Verifies the MERCURY Places gate in a built browser: visits from a tab
// whose <browser> has mercury-history-paused must not be recorded.
// Usage: node gate-probe.js <port>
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

const script = `
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = window.gBrowser;
    const base = "https://example.com/?mercury=gate-";
    const visits = async (url) => {
      try {
        const entry = await PlacesUtils.history.fetch(url, { includeVisits: true });
        return entry && entry.visits ? entry.visits.length : 0;
      } catch (e) { return "err:" + e.message; }
    };
    const load = async (url) => {
      g.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      await wait(3500);
    };
    const out = {};
    const browser = g.selectedTab.linkedBrowser;
    const ua = base + "a";
    await load(ua);
    out.plain = { url: ua, visits: await visits(ua) };
    browser.setAttribute("mercury-history-paused", "true");
    out.attrSet = browser.hasAttribute("mercury-history-paused");
    const ub = base + "b";
    await load(ub);
    out.pausedTab = { url: ub, visits: await visits(ub) };
    // Site pause through the pref.
    browser.removeAttribute("mercury-history-paused");
    Services.prefs.setStringPref("mercury.history.paused_sites", "example.com");
    const uc = base + "c";
    await load(uc);
    out.pausedSite = { url: uc, visits: await visits(uc) };
    Services.prefs.setStringPref("mercury.history.paused_sites", "");
    // Global pause.
    Services.prefs.setBoolPref("mercury.history.pause_all", true);
    const ud = base + "d";
    await load(ud);
    out.pausedGlobal = { url: ud, visits: await visits(ud) };
    Services.prefs.setBoolPref("mercury.history.pause_all", false);
    // Resume: recording works again.
    const ue = base + "e";
    await load(ue);
    out.resumed = { url: ue, visits: await visits(ue) };
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
