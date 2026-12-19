// Read-only strip state: scroll metrics + tab rects. Usage: node strip-state.js <port>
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
    const ab = document.querySelector("#tabbrowser-arrowscrollbox");
    const sb = ab?.shadowRoot?.querySelector('[part~="scrollbox"]');
    const tabs = [...document.querySelectorAll(".tabbrowser-tab")];
    const vis = tabs.filter((t) => { const r = t.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    return JSON.stringify({
      win: [window.innerWidth, window.innerHeight],
      scroll: sb ? { left: Math.round(sb.scrollLeft), top: Math.round(sb.scrollTop),
                     sw: sb.scrollWidth, cw: sb.clientWidth, sh: sb.scrollHeight, ch: sb.clientHeight,
                     rect: (() => { const r = sb.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() } : null,
      host: ab ? (() => { const r = ab.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() : null,
      essentials: (() => { const e = document.querySelector("#zen-essentials"); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })(),
      essentialsCS: (() => { const e = document.querySelector("#zen-essentials"); if (!e) return null; const cs = getComputedStyle(e); return { maxWidth: cs.maxWidth, minWidth: cs.minWidth, width: cs.width, flex: cs.flex, overflowX: cs.overflowX, display: cs.display, scrollWidth: e.scrollWidth }; })(),
      essentialsTabs: (() => { const e = document.querySelector("#zen-essentials"); return e ? { tabs: e.querySelectorAll(".tabbrowser-tab").length, firstTabRect: e.querySelector(".tabbrowser-tab") ? rect(e.querySelector(".tabbrowser-tab")) : null } : null; })(),
      hostScroll: ab ? { left: Math.round(ab.scrollLeft), top: Math.round(ab.scrollTop) } : null,
      total: tabs.length,
      visible: vis.length,
      firstTabs: vis.slice(0, 5).map((t) => ({ rect: rect(t), cls: (t.getAttribute("class") || "").slice(0, 30) })),
      lastTabs: vis.slice(-3).map((t) => ({ rect: rect(t) })),
      workspace: (() => { const w = document.querySelector("zen-workspace"); return w ? rect(w) : null; })(),
      workspaces: [...document.querySelectorAll("zen-workspace")].map((w) => ({
        rect: rect(w),
        attrs: [...w.attributes].map((a) => a.name + "=" + a.value.slice(0, 24)),
        style: w.getAttribute("style"),
        transform: getComputedStyle(w).transform,
        display: getComputedStyle(w).display,
        position: getComputedStyle(w).position,
        visibility: getComputedStyle(w).visibility
      })),
      section: (() => { const s = document.querySelector(".zen-workspace-normal-tabs-section"); return s ? rect(s) : null; })()
    }, null, 1);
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
