// Group-pause bridge: writes the tab session value exactly as the Sidebery
// fork does, checks chrome JS applies it, then removes it and checks clearing.
// Usage: node group-pause-probe.js <port>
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
  await new Promise(r => setTimeout(r, 5000));
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:mercuryPauseGroup";
        const out = [];
        const tab = gBrowser.addTab("https://example.com/", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        gBrowser.selectedTab = tab;
        await sleep(3000);
        out.push("before flag: tabPaused=" + tab.hasAttribute("mercury-history-paused"));
        // Exactly what the fork writes via browser.sessions.setTabValue:
        SessionStore.setCustomTabValue(tab, KEY, JSON.stringify({ since: Date.now(), group: 42 }));
        await sleep(4500); // sync poll is 3s
        out.push("after flag: tabPaused=" + tab.hasAttribute("mercury-history-paused"));
        out.push("pill: rootAttr=" + document.documentElement.hasAttribute("mercury-current-tab-paused"));
        SessionStore.deleteCustomTabValue(tab, KEY);
        await sleep(4500);
        out.push("after remove: tabPaused=" + tab.hasAttribute("mercury-history-paused"));
        out.push("pill: rootAttr=" + document.documentElement.hasAttribute("mercury-current-tab-paused"));
        // Panel inheritance + tombstone resume: a second tab in the same
        // Sidebery panel (no own flag) must inherit the panel pause, and a
        // resumed tombstone on the flagged tab must clear both.
        const DATA_KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:data";
        const tab2 = gBrowser.addTab("https://example.org/", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        await sleep(800);
        SessionStore.setCustomTabValue(tab2, DATA_KEY, JSON.stringify({ panelId: "TESTPANEL1" }));
        SessionStore.setCustomTabValue(tab, KEY, JSON.stringify({ since: Date.now(), group: "panel:TESTPANEL1" }));
        await sleep(4500);
        out.push("inherit: tab2Paused=" + tab2.hasAttribute("mercury-history-paused"));
        SessionStore.setCustomTabValue(tab, KEY, JSON.stringify({ since: 0, group: "panel:TESTPANEL1", resumed: true }));
        await sleep(4500);
        out.push("tombstone: tabPaused=" + tab.hasAttribute("mercury-history-paused") + " tab2Paused=" + tab2.hasAttribute("mercury-history-paused"));
        gBrowser.removeTab(tab2);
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
