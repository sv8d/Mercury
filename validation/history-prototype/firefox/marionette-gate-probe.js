// Minimal Marionette probe for the MERCURY history gate.
// Sets mercury.history.pause_all=true in chrome, navigates once, then reads
// the Places visit count for that URL. Prints GATE=recorded|excluded.
// Usage: node marionette-gate-probe.js <port> <url>
const net = require('net');

const [portArg, targetUrl] = process.argv.slice(2);
const port = Number(portArg || 2828);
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function chrome(script) {
  await send('Marionette:SetContext', { value: 'chrome' });
  const r = await send('WebDriver:ExecuteScript', { script, args: [] });
  return r && typeof r === 'object' && 'value' in r ? r.value : r;
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  const url = targetUrl + '?probe=' + Date.now();
  const prefState = await chrome(`
    Services.prefs.setBoolPref("mercury.history.pause_all", true);
    Services.prefs.setBoolPref("mercury.history.tab_paused", false);
    Services.prefs.setStringPref("mercury.history.paused_sites", "");
    return "pause_all=" + Services.prefs.getBoolPref("mercury.history.pause_all");
  `);
  console.log('PREF ' + prefState);
  await send('Marionette:SetContext', { value: 'content' });
  const inProc = await chrome(`
    const bc = gBrowser.selectedBrowser.browsingContext;
    return "inProcess=" + (bc.currentWindowGlobal ? bc.currentWindowGlobal.isInProcess : "no-window-global") +
           " osPid=" + (bc.currentWindowGlobal ? bc.currentWindowGlobal.osPid : -1);
  `);
  console.log('PROC ' + inProc);
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url });
  await sleep(2500);
  const count = await chrome(`
    return (async () => {
      const info = await PlacesUtils.history.fetch(${JSON.stringify(url)}, { includeVisits: true });
      return info && info.visits ? info.visits.length : 0;
    })();
  `);
  await chrome(`Services.prefs.setBoolPref("mercury.history.pause_all", false); return 0;`);
  console.log('URL=' + url);
  console.log('VISITS=' + count + ' GATE=' + (count > 0 ? 'recorded' : 'excluded'));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
