// Runtime experiment on the tab label: reports styles, forces visible ones,
// and captures a screenshot. Usage: node fix-test.js <port> <out.png>
const net = require('net');
const fs = require('fs');

const [portArg, outFile] = process.argv.slice(2);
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  const script = `
    return (async () => {
      const container = document.querySelector(".titlebar-buttonbox-container");
      const box = document.querySelector(".titlebar-buttonbox");
      const buttons = [...document.querySelectorAll(".titlebar-button")];
      const style = document.createElement("style");
      style.textContent = \`
        .titlebar-buttonbox-container { position: fixed !important; top: 0 !important; right: 0 !important;
          height: 34px !important; min-height: 34px !important; z-index: 2147483647 !important;
          display: flex !important; align-items: center !important; }
        .titlebar-buttonbox { height: 34px !important; min-height: 34px !important; display: flex !important; }
        .titlebar-button { height: 34px !important; min-height: 34px !important; width: 46px !important;
          min-width: 46px !important; display: flex !important; align-items: center !important; justify-content: center !important; }
      \`;
      document.documentElement.appendChild(style);
      await new Promise(r => setTimeout(r, 400));
      const r = container.getBoundingClientRect();
      return JSON.stringify({ container: Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height), buttonCount: buttons.length, btn: buttons.length ? (b => Math.round(b.x) + "," + Math.round(b.y) + " " + Math.round(b.width) + "x" + Math.round(b.height))(buttons[0].getBoundingClientRect()) : null });
    })();
  `;
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await new Promise((resolve) => setTimeout(resolve, 500));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
