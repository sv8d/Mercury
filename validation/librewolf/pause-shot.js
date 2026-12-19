// Pauses the selected tab via the real menu command and screenshots it.
// Usage: node pause-shot.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2829);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-librewolf-paused.png';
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const tab = gBrowser.selectedTab;
        TabContextMenu.contextTab = tab;
        document.getElementById("tabContextMenu").dispatchEvent(new Event("popupshowing"));
        const item = document.getElementById("mercury-pause-tab");
        if (tab.hasAttribute("mercury-history-paused")) {
          item.dispatchEvent(new Event("command"));
        }
        item.dispatchEvent(new Event("command"));
        await new Promise((r) => setTimeout(r, 600));
        return tab.hasAttribute("mercury-history-paused") ? "paused" : "not-paused";
      })();
    `,
    args: [],
  });
  console.log('STATE ' + String(res && res.value !== undefined ? res.value : res));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
