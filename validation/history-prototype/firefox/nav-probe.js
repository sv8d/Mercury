// Dumps geometry of the top-bar chrome elements in horizontal (Helium) mode.
// Usage: node geometry-probe.js <port>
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
    const describe = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing:" + sel;
      const cs = getComputedStyle(el);
      return {
        rect: rect(el),
        display: cs.display,
        margin: [cs.marginLeft, cs.marginRight].join("/"),
        padding: [cs.paddingLeft, cs.paddingRight].join("/"),
        flex: cs.flexGrow + " " + cs.flexShrink + " " + cs.flexBasis
      };
    };
    const out = {};
    for (const sel of ["#nav-bar", "#nav-bar-customization-target", "#back-button",
                       "#forward-button", "#reload-button", "#stop-button",
                       "#urlbar-container", "#urlbar", "#nav-bar .toolbarbutton-1"]) {
      try { out[sel] = describe(sel); } catch (e) { out[sel] = "err:" + e.message; }
    }
    out.navButtons = document.querySelector("#nav-bar") ?
      [...document.querySelector("#nav-bar").querySelectorAll("toolbarbutton")].map((b) => ({
        id: b.id || null, rect: rect(b), display: getComputedStyle(b).display
      })).slice(0, 14) : "no-nav-bar";
    out.points = [2, 10, 18, 26, 34, 42, 50, 58, 66, 74, 82, 90, 98, 106, 114, 140, 180, 220].map((x) => {
      const el = document.elementFromPoint(x, 66);
      if (!el) return { x: x, el: null };
      return { x: x, el: el.tagName.toLowerCase(), id: el.id || null,
               cls: (el.getAttribute("class") || "").slice(0, 36), rect: rect(el) };
    });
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
