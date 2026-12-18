// Compares .tab-label computed style in horizontal vs vertical tab layout.
// Usage: node compare-label.js <port>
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
    const props = ["width", "height", "font-size", "color", "opacity", "visibility", "display", "mask-image", "clip-path", "text-overflow", "white-space", "writing-mode", "direction", "contain", "content-visibility", "transform"];
    const snap = () => {
      const label = document.querySelector(".tabbrowser-tab .tab-label");
      const cs = getComputedStyle(label);
      const o = {};
      for (const p of props) o[p] = cs.getPropertyValue(p);
      const r = label.getBoundingClientRect();
      o.rect = Math.round(r.width) + "x" + Math.round(r.height);
      return o;
    };
    const horizontal = snap();
    Services.prefs.setBoolPref("zen.tabs.vertical", true);
    await new Promise(r => setTimeout(r, 1500));
    const vertical = snap();
    Services.prefs.setBoolPref("zen.tabs.vertical", false);
    const diff = {};
    for (const k of Object.keys(horizontal)) {
      if (horizontal[k] !== vertical[k]) diff[k] = { horizontal: horizontal[k], vertical: vertical[k] };
    }
    return JSON.stringify({ diff }, null, 1);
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
