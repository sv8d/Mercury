// Finds the element painting the pink border around content, and the tab box.
// Usage: node pink-probe.js <port>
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
      if (!el) return "none";
      let s = el.tagName.toLowerCase();
      if (el.id) s += "#" + el.id;
      if (typeof el.className === "string" && el.className) s += "." + el.className.trim().split(/\\s+/).join(".");
      return s;
    };
    const pink = [];
    for (const el of document.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      const colors = [cs.borderTopColor, cs.borderBottomColor, cs.borderLeftColor, cs.borderRightColor, cs.outlineColor];
      for (const c of colors) {
        if (/rgb\\(2[0-5][0-9], ?1[0-9][0-9], ?2[0-5][0-9]\\)/.test(c)) {
          const r = el.getBoundingClientRect();
          if (r.width > 300 && r.height > 200) {
            pink.push({ el: describe(el), color: c, border: cs.borderTopWidth + "/" + cs.borderLeftWidth, rect: Math.round(r.width) + "x" + Math.round(r.height) });
          }
          break;
        }
      }
    }
    const tab = document.querySelector(".tabbrowser-tab");
    const tr = tab.getBoundingClientRect();
    return JSON.stringify({
      pink: pink.slice(0, 8),
      tab: { w: Math.round(tr.width), h: Math.round(tr.height), x: Math.round(tr.x), y: Math.round(tr.y), label: tab.label },
      tabsSectionRect: (r => Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height))(document.querySelector(".zen-workspace-tabs-section").getBoundingClientRect())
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
