// Pauses a tab, closes it, reopens the same URL and checks the pause is back.
// Usage: node pause-persist-probe.js <port>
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
      run().catch(e => {
        console.error('FATAL ' + String(e));
        process.exit(1);
      });
    }
  }
}

socket.on('data', d => {
  buffer = Buffer.concat([buffer, d]);
  pump();
});
socket.on('error', e => {
  console.error('SOCKET_ERROR ' + e.message);
  process.exit(1);
});

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise(r => setTimeout(r, 4000));
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const out = [];
        const pref = () => Services.prefs.getStringPref("mercury.history.paused_tabs", "[]");
        const open = async (url) => {
          const tab = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
          gBrowser.selectedTab = tab;
          await sleep(3500);
          return tab;
        };
        let tab = await open("https://example.com/");
        out.push("tab A uri=" + tab.linkedBrowser.currentURI.spec);
        document.getElementById("mercury-page-pause-tab").doCommand();
        out.push("A paused=" + tab.hasAttribute("mercury-history-paused"));
        out.push("pref=" + pref());
        gBrowser.removeTab(tab);
        await sleep(500);
        tab = await open("https://example.com/");
        await sleep(1000);
        out.push("tab B uri=" + tab.linkedBrowser.currentURI.spec + " paused=" + tab.hasAttribute("mercury-history-paused"));
        document.getElementById("mercury-page-pause-tab").doCommand();
        out.push("after unpause pref=" + pref());
        gBrowser.removeTab(tab);
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
