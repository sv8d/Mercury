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
    out.points = [4, 6, 8, 10, 12, 14, 16, 20, 24, 28].map((x) => {
      const el = document.elementFromPoint(x, 18);
      if (!el) return { x: x, el: null };
      return {
        x: x, el: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 45),
        rect: rect(el),
        inShadow: el.getRootNode() !== document
      };
    });
    // Shadow parts of both arrowscrollboxes.
    const parts = [];
    for (const host of document.querySelectorAll("arrowscrollbox")) {
      const sr = host.shadowRoot;
      if (!sr) { parts.push({ host: host.id || host.className, shadow: "none" }); continue; }
      for (const el of sr.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        parts.push({
          host: host.id || ("cls:" + (host.getAttribute("class") || "")),
          tag: el.tagName.toLowerCase(),
          part: el.getAttribute("part") || "",
          cls: (el.getAttribute("class") || "").slice(0, 30),
          rect: rect(el), display: cs.display
        });
      }
    }
    out.shadowParts = parts;
    // Pseudo-element content on likely painters near the corner.
    const pseudos = {};
    for (const sel of ["#tabbrowser-tabs", "zen-workspace", ".workspace-arrowscrollbox",
                       ".zen-workspace-tabs-section", ".pinned-tabs-container-separator",
                       "toolbarseparator", ".zen-workspace-empty-space"]) {
      const el = document.querySelector(sel);
      if (!el) { pseudos[sel] = "missing"; continue; }
      pseudos[sel] = {
        before: getComputedStyle(el, "::before").content,
        after: getComputedStyle(el, "::after").content
      };
    }
    out.pseudos = pseudos;
    // Light-DOM elements overlapping the corner box (x<32, y<46).
    out.cornerEls = [...document.querySelectorAll("#tabbrowser-tabs *")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left < 32 && r.top < 46 && r.bottom > 0;
    }).map((el) => ({
      tag: el.tagName.toLowerCase(),
      cls: (el.getAttribute("class") || "").slice(0, 45),
      rect: rect(el),
      text: el.childElementCount === 0 ? el.textContent.trim().slice(0, 30) : ""
    }));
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
