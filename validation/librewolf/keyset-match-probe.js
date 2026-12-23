// Fires a synthetic Alt+ArrowUp keydown in chrome to check keyset matching.
// Usage: node keyset-match-probe.js <port>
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
      return (() => {
        const out = [];
        const tabs = [...gBrowser.tabs].filter(t => !t.hidden);
        while (tabs.length < 3) {
          gBrowser.addTab("about:blank", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
          tabs.push(gBrowser.tabs[gBrowser.tabs.length - 1]);
        }
        gBrowser.selectedTab = tabs[1];
        out.push("selected=" + tabs.indexOf(gBrowser.selectedTab));
        const key = document.getElementById("mercury-key-tab-prev");
        let fired = 0;
        key.addEventListener("command", () => fired++);
        for (const withKeyCode of [false, true]) {
          const init = { key: "ArrowUp", code: "ArrowUp", altKey: true, bubbles: true, cancelable: true };
          if (withKeyCode) { init.keyCode = 38; init.which = 38; }
          const ev = new KeyboardEvent("keydown", init);
          document.dispatchEvent(ev);
          out.push("dispatch keyCode=" + withKeyCode + " fired=" + fired + " ev.keyCode=" + ev.keyCode);
        }
        const list = [...gBrowser.tabs].filter(t => !t.hidden);
        out.push("after selected=" + list.indexOf(gBrowser.selectedTab));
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
