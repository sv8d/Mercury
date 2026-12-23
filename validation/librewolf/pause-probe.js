// Verifies the MERCURY pause/hibernate items in the page context menu.
// Usage: node pause-probe.js <port>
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
  await new Promise(r => setTimeout(r, 2000));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        const out = [];
        const ids = ["mercury-page-pause-tab", "mercury-page-pause-site", "mercury-page-hibernate-others"];
        for (const id of ids) {
          const el = document.getElementById(id);
          out.push(id + ": " + (el ? "present label='" + el.getAttribute("label") + "' parent=" + el.parentElement.id : "MISSING"));
        }
        const tab = gBrowser.selectedTab;
        const item = document.getElementById("mercury-page-pause-tab");
        item.doCommand();
        out.push("after pause command, tab paused attr=" + tab.hasAttribute("mercury-history-paused"));
        item.doCommand();
        out.push("after second command, tab paused attr=" + tab.hasAttribute("mercury-history-paused"));
        out.push("root attr after unpause=" + document.documentElement.hasAttribute("mercury-current-tab-paused"));
        item.doCommand();
        out.push("root attr while paused=" + document.documentElement.hasAttribute("mercury-current-tab-paused") + " pill border=" + getComputedStyle(document.querySelector("#urlbar .urlbar-background")).border);
        item.doCommand();
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

