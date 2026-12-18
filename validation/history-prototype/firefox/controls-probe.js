// Finds the window controls container and tab section layout.
// Usage: node controls-probe.js <port>
const net = require('net');

const port = Number(process.argv[2] || 2828);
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
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing";
      const r = el.getBoundingClientRect();
      return Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height);
    };
    const describe = (el) => {
      if (!el) return "none";
      let s = el.tagName.toLowerCase();
      if (el.id) s += "#" + el.id;
      if (typeof el.className === "string" && el.className) s += "." + el.className.trim().split(/\\s+/)[0];
      return s;
    };
    return JSON.stringify({
      titlebar: rect("#titlebar"),
      navBar: rect("#nav-bar"),
      urlbarContainer: rect("#urlbar-container"),
      buttonboxContainer: rect(".titlebar-buttonbox-container"),
      plus1: document.elementsFromPoint(480, 98).slice(0, 3).map(describe),
      plus2: document.elementsFromPoint(24, 178).slice(0, 3).map(describe),
      arrows: rect("#back-button")
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
