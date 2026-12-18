// Dumps top-bar row heights and tab geometry (mercury profile).
// Usage: node height-probe.js <port>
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
    const out = {};
    for (const sel of ["#navigator-toolbox", "#titlebar", "#TabsToolbar",
                       "#nav-bar", "zen-workspace", "#zen-tabs-wrapper",
                       "#tabbrowser-tabs", ".zen-workspace-normal-tabs-section",
                       "#urlbar", ".urlbar-background", "#back-button",
                       "#tabs-newtab-button", ".titlebar-buttonbox-container"]) {
      const el = document.querySelector(sel);
      out[sel] = el ? rect(el) : "missing";
    }
    out.chain = [];
    const walk = (el, depth, path) => {
      if (!el || depth > 5) return;
      const cs = getComputedStyle(el);
      const r = rect(el);
      if (r[3] >= 40) {
        out.chain.push({
          path: path,
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          cls: (el.getAttribute("class") || "").slice(0, 40),
          rect: r,
          h: cs.height, minH: cs.minHeight,
          pad: cs.paddingTop + "/" + cs.paddingBottom,
          margin: cs.marginTop + "/" + cs.marginBottom
        });
      }
      let i = 0;
      for (const c of el.children) walk(c, depth + 1, path + ">" + (c.id || c.getAttribute("class") || c.tagName.toLowerCase()).slice(0, 18) + "[" + (i++) + "]");
    };
    walk(document.querySelector("#tabbrowser-tabs"), 0, "#tabbrowser-tabs");
    out.win = [window.innerWidth, window.innerHeight];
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

