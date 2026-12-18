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
    const out = {};
    // Tab internals tree (depth-limited).
    const tab = document.querySelector(".tabbrowser-tab");
    const walk = (el, depth, acc) => {
      if (!el || depth > 4) return;
      acc.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.getAttribute("class") || "").slice(0, 50),
        rect: rect(el),
        text: (el.childElementCount === 0 ? el.textContent.trim().slice(0, 30) : "")
      });
      for (const c of el.children) walk(c, depth + 1, acc);
    };
    if (tab) { const acc = []; walk(tab, 0, acc); out.tabTree = acc; }
    // What is at the far left of the tab row?
    out.points = [4, 12, 20, 28, 36, 44, 52, 60].map((x) => {
      const el = document.elementFromPoint(x, 18);
      if (!el) return { x: x, el: null };
      const host = el.closest("[id]");
      return {
        x: x,
        el: el.tagName.toLowerCase(),
        cls: (el.getAttribute("class") || "").slice(0, 40),
        hostId: host ? host.id : null,
        rect: rect(el)
      };
    });
    // Tab sizing facts.
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
      const cs = getComputedStyle(t);
      return {
        label: t.textContent.trim().slice(0, 24),
        rect: rect(t),
        flex: cs.flexGrow + " " + cs.flexShrink + " " + cs.flexBasis,
        w: cs.width, minW: cs.minWidth, maxW: cs.maxWidth
      };
    });
    const sec = document.querySelector(".zen-workspace-normal-tabs-section");
    out.normalSection = sec ? { rect: rect(sec), display: getComputedStyle(sec).display } : "missing";
    const ws = document.querySelector("zen-workspace");
    out.workspace = ws ? { rect: rect(ws) } : "missing";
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
