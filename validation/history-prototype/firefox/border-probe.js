// Lists nonzero borders/outlines around the content area and tests a boosted
// tab-width selector. Usage: node border-probe.js <port>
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
    const describe = (el) => {
      let s = el.tagName.toLowerCase();
      if (el.id) s += "#" + el.id;
      if (typeof el.className === "string" && el.className) s += "." + el.className.trim().split(/\\s+/).join(".");
      return s;
    };
    const found = [];
    let cur = document.querySelector("#tabbrowser-tabbox browser");
    while (cur && found.length < 20) {
      const cs = getComputedStyle(cur);
      const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat);
      const bc = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor];
      const ow = parseFloat(cs.outlineWidth);
      if (Math.max(...bw) > 0 || ow > 0) {
        found.push({ el: describe(cur), borderWidths: bw, borderColors: bc, outline: cs.outlineWidth + " " + cs.outlineStyle + " " + cs.outlineColor, boxShadow: cs.boxShadow.slice(0, 80) });
      }
      cur = cur.parentElement;
    }
    const tab = document.querySelector(".tabbrowser-tab");
    const style = document.createElement("style");
    style.textContent = "#tabbrowser-tabs .tabbrowser-tab { width: 200px !important; max-width: 200px !important; flex: 0 0 200px !important; }";
    document.documentElement.appendChild(style);
    await new Promise(r => setTimeout(r, 200));
    const after = tab.getBoundingClientRect().width;
    style.remove();
    return JSON.stringify({ borders: found, tabWidthBefore: 60, tabWidthAfterBoostedRule: Math.round(after) }, null, 1);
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
