// Dumps urlbar internals and right-side nav buttons (mercury profile).
// Usage: node urlbar-probe.js <port>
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
    const info = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing";
      const cs = getComputedStyle(el);
      return {
        rect: rect(el),
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        margin: [cs.marginLeft, cs.marginRight].join("/"),
        padding: [cs.paddingLeft, cs.paddingRight].join("/")
      };
    };
    const out = {};
    for (const sel of ["#urlbar", "#urlbar-input-container", ".urlbar-background",
                       "#urlbar-search-button", "#identity-box", "#identity-icon-box",
                       "#urlbar-go-button", "#tracking-protection-icon-container",
                       "#page-action-buttons", "#star-button-box",
                       "#PanelUI-menu-button", "#unified-extensions-button",
                       "#fxa-toolbar-menu-button", "#nav-bar-overflow-button",
                       "#customizableui-special-spring1",
                       "#customizableui-special-spring2",
                       "#nav-bar"]) {
      out[sel] = info(sel);
    }
    // Children of the urlbar input container, left to right.
    const cont = document.querySelector("#urlbar-input-container");
    out.container = cont ? [...cont.children].map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 40),
      rect: rect(el)
    })) : "missing";
    // Children of the nav bar toolbar items, left to right.
    const items = document.querySelector("#nav-bar .toolbar-items");
    out.items = items ? [...items.children].map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 40),
      rect: rect(el)
    })) : "missing";
    return JSON.stringify(out, null, 1);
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
