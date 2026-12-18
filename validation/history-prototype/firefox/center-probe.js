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
        display: cs.display, flexDir: cs.flexDirection, justify: cs.justifyContent,
        alignItems: cs.alignItems, alignSelf: cs.alignSelf, pos: cs.position,
        flexGrow: cs.flexGrow, flexShrink: cs.flexShrink, flexBasis: cs.flexBasis,
        margin: [cs.marginLeft, cs.marginRight, cs.marginTop, cs.marginBottom].join("/"),
        w: cs.width, minW: cs.minWidth, maxW: cs.maxWidth,
        left: cs.left, right: cs.right, insetInlineStart: cs.insetInlineStart
      };
    };
    const out = {};
    for (const sel of ["#navigator-toolbox", "#titlebar", "#TabsToolbar",
                       "#TabsToolbar .toolbar-items", "#TabsToolbar-customization-target",
                       "#tabbrowser-tabs", "#zen-tabs-wrapper", "#tabbrowser-arrowscrollbox",
                       "zen-workspace", ".workspace-arrowscrollbox",
                       ".zen-workspace-tabs-section", "#tabs-newtab-button",
                       "#alltabs-button", ".zen-workspace-empty-space"]) {
      try { out[sel] = info(sel); } catch (e) { out[sel] = "err:" + e.message; }
    }
    out.allTabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
      const r = t.getBoundingClientRect();
      return { label: t.textContent.trim().slice(0, 24),
               x: Math.round(r.x), y: Math.round(r.y),
               w: Math.round(r.width), h: Math.round(r.height),
               display: getComputedStyle(t).display };
    });
    out.firstTabLabel = out.allTabs.length ? out.allTabs[0].label : "none";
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
