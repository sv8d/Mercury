// Dumps strip child order, overflow metrics and scroll behavior.
// Usage: node strip-order-probe.js <port>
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
    const g = window.gBrowser;
    const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    let added = 0;
    while (g.tabs.length < 25) { g.addTab("https://example.com/", opts); added++; }
    await new Promise((r) => setTimeout(r, 600));
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const pack = (el) => ({
      tag: el.tagName.toLowerCase(), id: el.id || null,
      cls: (el.getAttribute("class") || "").slice(0, 40),
      rect: rect(el), order: getComputedStyle(el).order
    });
    const out = {};
    const tabs = document.querySelector("#tabbrowser-tabs");
    out.chain = ["#navigator-toolbox", "#titlebar", "#TabsToolbar", "#TabsToolbar-customization-target",
                 ".toolbar-items", "#tabbrowser-tabs", "#zen-tabs-wrapper", "#tabbrowser-arrowscrollbox",
                 "zen-workspace"].map((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { sel: sel, missing: true };
      const cs = getComputedStyle(el);
      return { sel: sel, rect: rect(el), width: cs.width, maxWidth: cs.maxWidth, minWidth: cs.minWidth,
               flex: cs.flex, display: cs.display, overflowX: cs.overflowX };
    });
    out.tabbrowserTabsChildren = tabs ? [...tabs.children].map(pack) : null;
    const ws = document.querySelector("zen-workspace");
    out.workspaceChildren = ws ? [...ws.children].map(pack) : null;
    const ab = document.querySelector(".workspace-arrowscrollbox");
    out.innerScroll = ab ? {
      rect: rect(ab),
      scrollWidth: ab.scrollWidth, clientWidth: ab.clientWidth,
      scrollLeft: ab.scrollLeft, overflowX: getComputedStyle(ab).overflowX
    } : null;
    const outer = document.querySelector("#tabbrowser-arrowscrollbox");
    out.outerScroll = outer ? {
      rect: rect(outer),
      scrollWidth: outer.scrollWidth, clientWidth: outer.clientWidth,
      scrollLeft: outer.scrollLeft, overflowX: getComputedStyle(outer).overflowX
    } : null;
    // Try scrolling the outer box (and inner) to the right, then report.
    if (outer) outer.scrollLeft = 400;
    if (ab) ab.scrollLeft = 400;
    await new Promise((r) => setTimeout(r, 300));
    out.afterScroll = {
      outer: outer ? outer.scrollLeft : null,
      inner: ab ? ab.scrollLeft : null,
      firstTab: document.querySelector(".tabbrowser-tab") ? rect(document.querySelector(".tabbrowser-tab")) : null
    };
    // The real scroller is the shadow scrollbox of the arrowscrollbox.
    const sr = outer ? outer.shadowRoot : null;
    out.shadow = sr ? [...sr.querySelectorAll("*")].map((el) => ({
      tag: el.tagName.toLowerCase(), id: el.id || null,
      part: el.getAttribute("part") || null,
      cls: (el.getAttribute("class") || "").slice(0, 30),
      rect: rect(el)
    })) : "none";
    if (sr) {
      const sb = sr.querySelector('[part~="scrollbox"]') || sr.querySelector(".scrollbox");
      if (sb) {
        sb.scrollLeft = 400;
        await new Promise((r) => setTimeout(r, 200));
        out.shadowAfter = {
          scrollLeft: sb.scrollLeft, scrollWidth: sb.scrollWidth,
          clientWidth: sb.clientWidth, overflowX: getComputedStyle(sb).overflowX,
          minWidth: getComputedStyle(sb).minWidth, maxWidth: getComputedStyle(sb).maxWidth,
          firstTab: document.querySelector(".tabbrowser-tab") ? rect(document.querySelector(".tabbrowser-tab")) : null
        };
        // Can we restyle the shadow scrollbox at all?
        sb.style.setProperty("min-width", "0", "important");
        sb.style.setProperty("max-width", "100%", "important");
        await new Promise((r) => setTimeout(r, 200));
        out.shadowInline = {
          rect: rect(sb), clientWidth: sb.clientWidth, scrollWidth: sb.scrollWidth
        };
        sb.scrollLeft = 400;
        await new Promise((r) => setTimeout(r, 200));
        out.shadowInline.scrollLeft = sb.scrollLeft;
        out.shadowInline.firstTab = document.querySelector(".tabbrowser-tab") ? rect(document.querySelector(".tabbrowser-tab")) : null;
      }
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
