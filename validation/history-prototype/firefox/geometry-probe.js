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
    const info = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return "missing:" + sel;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        display: cs.display, flexDirection: cs.flexDirection,
        pos: cs.position, w: cs.width, minW: cs.minWidth, maxW: cs.maxWidth,
        drag: cs.getPropertyValue("-moz-window-dragging") || "unknown"
      };
    };
    const out = {};
    for (const sel of ["#browser", "#navigator-toolbox", "#titlebar", "#TabsToolbar",
                       "#nav-bar", "#urlbar", ".titlebar-buttonbox-container",
                       "#tabbrowser-tabs", "zen-workspace", ".workspace-arrowscrollbox",
                       ".zen-workspace-tabs-section", ".tabbrowser-tab",
                       "#zen-sidebar-top-buttons", "#zen-sidebar-foot-buttons",
                       "#zen-workspaces-button", "#zen-create-new-button"]) {
      try { out[sel] = info(sel); } catch (e) { out[sel] = "err:" + e.message; }
    }
    // The first tab's label for sanity.
    const tab = document.querySelector(".tabbrowser-tab");
    out.firstTabLabel = tab ? tab.textContent.slice(0, 30) : "none";
    // elementFromPoint checks for drag regions.
    const points = [[640, 20], [640, 55], [20, 20], [1200, 20], [60, 20]];
    out.points = points.map(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return { x: x, y: y, el: null };
      const cs = getComputedStyle(el);
      return {
        x: x, y: y,
        el: el.tagName.toLowerCase(),
        id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 40),
        drag: cs.getPropertyValue("-moz-window-dragging") || "unknown"
      };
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
