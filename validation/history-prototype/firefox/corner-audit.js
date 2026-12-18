// Read-only: dumps what paints at the top-left corner of the tab strip.
// Prints element identity (tag/id/class) and geometry only - no titles/URLs.
// Usage: node corner-audit.js <port>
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
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const pack = (el) => el ? ({
      tag: el.tagName.toLowerCase(), id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 45),
      part: el.getAttribute("part") || null,
      rect: rect(el)
    }) : null;
    const seen = new Map();
    for (let y = 1; y <= 34; y += 5) {
      for (let x = 1; x <= 44; x += 4) {
        for (const el of document.elementsFromPoint(x, y)) {
          if (el.id === "tabbrowser-tabs" || el.id === "TabsToolbar-customization-target" || el.classList?.contains("toolbar-items") || el.id === "navigator-toolbox" || el.id === "titlebar" || el.id === "TabsToolbar") break;
          const p = pack(el);
          const key = p.tag + "#" + p.id + "." + p.cls + "@" + p.rect.join(",");
          if (!seen.has(key)) seen.set(key, { ...p, hitAt: [x, y] });
        }
      }
    }
    return JSON.stringify([...seen.values()], null, 1);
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
