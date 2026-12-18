// Per-target hover style dump (button + wrapper + ::before) with screenshots.
// Usage: node hover2-probe.js <port> <outDir>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outDir = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype';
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

async function exec(script) {
  const r = await send('WebDriver:ExecuteScript', { script, args: [] });
  return r && r.value !== undefined ? r.value : r;
}

const targets = [
  ['back2', '#back-button'],
  ['reload2', '#reload-button'],
  ['newtab2', '#tabbrowser-arrowscrollbox-periphery #tabs-newtab-button'],
];

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));

  // Tab geometry snapshot (same profile/window as the live session).
  const geo = await exec(`
    return (async () => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      };
      const tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => {
        const c = t.querySelector(".tab-content");
        const cs = c ? getComputedStyle(c) : null;
        return {
          label: t.textContent.trim().slice(0, 20), rect: rect(t),
          selected: t.hasAttribute("selected") || t.hasAttribute("visuallyselected"),
          contentPad: cs ? cs.paddingLeft + "/" + cs.paddingRight : "-",
          margin: getComputedStyle(t).marginLeft + "/" + getComputedStyle(t).marginRight
        };
      });
      const sec = document.querySelector(".zen-workspace-normal-tabs-section");
      return JSON.stringify({
        innerW: window.innerWidth,
        tabs: tabs,
        sectionRect: sec ? rect(sec) : null,
        sectionJustify: sec ? getComputedStyle(sec).justifyContent : "-"
      }, null, 1);
    })();
  `);
  console.log('GEO ' + String(geo));

  // Enable buttons for hover diagnosis (remove disabled), then hover each.
  await exec(`
    return (async () => {
      for (const sel of ["#back-button", "#forward-button", "#reload-button"]) {
        const el = document.querySelector(sel);
        if (el) el.removeAttribute("disabled");
      }
      return "enabled";
    })();
  `);

  for (const [name, sel] of targets) {
    const info = await exec(`
      return (async () => {
        const el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return "missing";
        const r = el.getBoundingClientRect();
        return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
                                w: Math.round(r.width), h: Math.round(r.height) });
      })();
    `);
    let pt = null;
    try { pt = JSON.parse(String(info)); } catch (e) { }
    if (!pt || pt === 'missing' || (pt.w === 0 && pt.h === 0)) {
      console.log('SKIP ' + name + ' ' + String(info));
      continue;
    }
    await send('WebDriver:PerformActions', {
      actions: [{
        type: 'pointer', id: 'mouse1', parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', duration: 100, origin: 'viewport', x: pt.x, y: pt.y },
          { type: 'pause', duration: 700 },
        ],
      }],
    }).catch((e) => console.log('ACTIONS_ERR ' + name + ' ' + e.message));
    await new Promise((resolve) => setTimeout(resolve, 250));
    const hoverInfo = await exec(`
      return (async () => {
        const el = document.querySelector(${JSON.stringify(sel)});
        const wrap = el ? el.closest("toolbaritem, .toolbaritem") : null;
        const pack = (node, label) => {
          if (!node) return label + ":none";
          const cs = getComputedStyle(node);
          const b = getComputedStyle(node, "::before");
          const r = node.getBoundingClientRect();
          return label + " rect=" + [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(",") +
            " bg=" + cs.backgroundColor + " radius=" + cs.borderRadius +
            " before{content=" + b.content + ",bg=" + b.backgroundColor +
            ",radius=" + b.borderRadius + ",w=" + b.width + ",h=" + b.height + "}";
        };
        return JSON.stringify({ button: pack(el, "button"), wrapper: pack(wrap, "wrapper") }, null, 1);
      })();
    `);
    console.log('HOVER ' + name + ' ' + String(hoverInfo));
    const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
    const base64 = typeof shot === 'string' ? shot : shot.value;
    const out = outDir + '\\hover-' + name + '-mercury.png';
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    console.log('SAVED ' + out);
  }
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
