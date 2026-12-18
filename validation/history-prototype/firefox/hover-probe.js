// Hovers toolbar buttons via Marionette pointer actions and screenshots each
// hover state; also dumps :hover rules and computed hover styles.
// Usage: node hover-probe.js <port> <outDir>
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
  ['back', '#back-button'],
  ['forward', '#forward-button'],
  ['reload', '#reload-button'],
  ['newtab', '#tabs-newtab-button'],
  ['appmenu', '#PanelUI-button'],
];

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));

  // Hover rules inventory.
  const rules = await exec(`
    return (async () => {
      const hits = [];
      const walk = (rules, href) => {
        for (const rule of rules) {
          try {
            if (rule.cssRules && !rule.selectorText) { walk(rule.cssRules, href); continue; }
            const sel = rule.selectorText || "";
            if (/toolbarbutton|tabs-newtab/.test(sel) && sel.includes(":hover")) {
              hits.push({ href: href, sel: sel.slice(0, 120), css: (rule.cssText || "").slice(0, 220) });
            }
          } catch (e) { }
        }
      };
      for (const sheet of document.styleSheets) {
        let rules = null;
        try { rules = sheet.cssRules; } catch (e) { continue; }
        if (rules) walk(rules, sheet.href || "(inline)");
      }
      return JSON.stringify(hits.slice(0, 30), null, 1);
    })();
  `);
  console.log('HOVER_RULES ' + String(rules));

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
          { type: 'pause', duration: 900 },
        ],
      }],
    }).catch((e) => console.log('ACTIONS_ERR ' + name + ' ' + e.message));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const hoverInfo = await exec(`
      return (async () => {
        const chain = [...document.querySelectorAll(':hover')].map((el) =>
          el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
          '.' + ((el.getAttribute('class') || '').slice(0, 30)));
        const el = document.querySelector(${JSON.stringify(sel)});
        const cs = el ? getComputedStyle(el) : null;
        const before = el ? getComputedStyle(el, '::before') : null;
        const after = el ? getComputedStyle(el, '::after') : null;
        return JSON.stringify({
          chain: chain.slice(-8),
          bg: cs ? cs.backgroundColor : '-',
          bgImage: cs ? String(cs.backgroundImage).slice(0, 60) : '-',
          radius: cs ? cs.borderRadius : '-',
          beforeContent: before ? before.content : '-',
          beforeBg: before ? before.backgroundColor : '-',
          afterContent: after ? after.content : '-',
          afterBg: after ? after.backgroundColor : '-',
        }, null, 1);
      })();
    `);
    console.log('HOVER ' + name + ' ' + String(hoverInfo));
    const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
    const base64 = typeof shot === 'string' ? shot : shot.value;
    const out = outDir + '\\hover-' + name + '-gate.png';
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    console.log('SAVED ' + out);
  }
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
