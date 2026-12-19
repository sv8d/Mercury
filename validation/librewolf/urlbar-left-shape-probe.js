// Dumps the elements at the left of the address bar (identity/search area)
// with their shape styles. Usage: node urlbar-left-shape-probe.js <port>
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
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const u = document.querySelector("#urlbar");
    const ur = u.getBoundingClientRect();
    const y = Math.round(ur.y + ur.height / 2);
    const seen = new Map();
    for (let x = Math.round(ur.x) + 1; x < Math.round(ur.x) + Math.min(140, ur.width); x += 4) {
      for (const el of document.elementsFromPoint(x, y)) {
        if (!u.contains(el)) continue;
        const cs = getComputedStyle(el);
        const key = (el.id || "") + "|" + (el.getAttribute("class") || "");
        if (!seen.has(key)) {
          seen.set(key, {
            tag: el.tagName.toLowerCase(), id: el.id || null,
            cls: (el.getAttribute("class") || "").slice(0, 50),
            rect: rect(el), radius: cs.borderRadius, bg: cs.backgroundColor,
            pad: cs.paddingInlineStart + "/" + cs.paddingInlineEnd,
            margin: cs.marginInlineStart + "/" + cs.marginInlineEnd
          });
        }
      }
    }
    return JSON.stringify({ urlbar: rect(u), y: y, items: [...seen.values()] }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
