// Read-only: finds elements inside the tab strip that paint outside its
// 36px row or overlap each other. Prints classes/ids and geometry only.
// Usage: node strip-bounds-audit.js <port>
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
    const name = (el) => el.tagName.toLowerCase() +
      (el.id ? "#" + el.id : "") +
      (el.getAttribute("class") ? "." + el.getAttribute("class").split(" ").slice(0, 2).join(".") : "");
    const root = document.querySelector("#tabbrowser-tabs");
    if (!root) return "no-tabs";
    const out = { outside: [], overlaps: [], corner: [] };
    const els = [...root.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 8 && r.height > 8;
    });
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.top < -2 || r.bottom > 39) {
        out.outside.push({ el: name(el), rect: rect(el),
          parent: el.parentElement ? name(el.parentElement) : null });
      }
    }
    // Sibling overlap check among direct children of the strip containers.
    const containers = [root, ...root.querySelectorAll(
      ".zen-workspace-tabs-section, zen-folder, tab-group, .tab-group-container, .zen-essentials-container, tab-split-view-wrapper"
    )];
    for (const c of containers) {
      const kids = [...c.children].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 8 && r.height > 8;
      });
      for (let i = 1; i < kids.length; i++) {
        const a = kids[i - 1].getBoundingClientRect();
        const b = kids[i].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 4 && oy > 4) {
          out.overlaps.push({ parent: name(c), a: name(kids[i - 1]), b: name(kids[i]),
                              aRect: rect(kids[i - 1]), bRect: rect(kids[i]),
                              overlap: [Math.round(ox), Math.round(oy)] });
        }
      }
    }
    out.outside = out.outside.slice(0, 25);
    out.overlaps = out.overlaps.slice(0, 25);
    // Everything painting in the top-left 30x16 corner (pointer-events
    // included, unlike elementsFromPoint).
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.left < 30 && r.top < 16 && r.right > 0 && r.bottom > 0) {
        out.corner.push({ el: name(el), rect: rect(el),
          pe: getComputedStyle(el).pointerEvents,
          opacity: getComputedStyle(el).opacity,
          parent: el.parentElement ? name(el.parentElement) : null });
      }
    }
    out.corner = out.corner.slice(0, 30);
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
