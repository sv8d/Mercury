// Dumps tab highlight styles and the geometry between tabs (mercury profile).
// Usage: node gap-probe.js <port>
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
    const box = (el, sel) => {
      if (!el) return "missing:" + sel;
      const cs = getComputedStyle(el);
      return {
        rect: rect(el),
        margin: [cs.marginLeft, cs.marginRight, cs.marginTop, cs.marginBottom].join("/"),
        padding: [cs.paddingLeft, cs.paddingRight, cs.paddingTop, cs.paddingBottom].join("/"),
        bg: cs.backgroundColor,
        display: cs.display
      };
    };
    const out = {};
    out.tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
      const bg = t.querySelector(".tab-background");
      const cs = bg ? getComputedStyle(bg) : null;
      return {
        label: t.textContent.trim().slice(0, 24),
        rect: rect(t),
        selected: t.hasAttribute("selected") || t.hasAttribute("visuallyselected"),
        pinned: t.hasAttribute("pinned"),
        section: t.closest(".zen-workspace-pinned-tabs-section") ? "pinned" :
                 (t.closest(".zen-workspace-normal-tabs-section") ? "normal" : "?"),
        bgColor: cs ? cs.backgroundColor : "no-bg-el",
        border: cs ? [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].join("/") : "-",
        borderColors: cs ? [cs.borderTopColor, cs.borderLeftColor].join("/") : "-"
      };
    });
    const sorted = [...out.tabs].sort((a, b) => a.rect[0] - b.rect[0]);
    out.sections = {};
    for (const sel of [".zen-workspace-pinned-tabs-section", ".zen-workspace-normal-tabs-section",
                       "#tabbrowser-arrowscrollbox-periphery", "zen-workspace",
                       ".workspace-arrowscrollbox", ".zen-workspace-empty-space"]) {
      const el = document.querySelector(sel);
      out.sections[sel] = el ? box(el, sel) : "missing";
    }
    if (sorted.length >= 2) {
      const gapX1 = sorted[0].rect[0] + sorted[0].rect[2];
      const gapX2 = sorted[1].rect[0];
      out.gap = { from: gapX1, to: gapX2, width: gapX2 - gapX1 };
      out.gapEls = [...document.querySelectorAll("#tabbrowser-tabs *")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > gapX1 && r.left < gapX2 && r.top < 46 && r.bottom > 0;
      }).map((el) => {
        const cs = getComputedStyle(el);
        return {
          tag: el.tagName.toLowerCase(),
          cls: (el.getAttribute("class") || "").slice(0, 45),
          rect: rect(el), bg: cs.backgroundColor,
          margin: cs.marginLeft + "/" + cs.marginRight,
          padding: cs.paddingLeft + "/" + cs.paddingRight
        };
      });
    }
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
