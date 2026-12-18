// Finds the element rendering the "+" new-tab glyph, hovers it, screenshots.
// Usage: node plus-probe.js <port> <outDir>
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));

  const info = await exec(`
    return (async () => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      };
      const desc = (el) => ({
        tag: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 50),
        rect: rect(el)
      });
      const out = {};
      for (const sel of ["#tabs-newtab-button", "#vertical-tabs-newtab-button",
                        "#zen-create-new-button"]) {
        const el = document.querySelector(sel);
        out[sel] = el ? desc(el) : "missing";
      }
      // Elements overlapping the + glyph area (approx x 430..485, y 0..46).
      out.nearPlus = [...document.querySelectorAll("#tabbrowser-tabs *, #TabsToolbar *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width >= 8 && r.height >= 8 && r.right > 425 && r.left < 490 && r.top < 46 && r.bottom > 0;
        }).map(desc).slice(0, 30);
      const at = document.elementFromPoint(455, 22);
      out.atPoint = at ? desc(at) : null;
      return JSON.stringify(out, null, 1);
    })();
  `);
  console.log(String(info));

  let pt = null;
  try {
    const parsed = JSON.parse(String(info));
    if (parsed.atPoint && parsed.atPoint.rect[2] > 0) {
      const r = parsed.atPoint.rect;
      pt = { x: r[0] + Math.round(r[2] / 2), y: r[1] + Math.round(r[3] / 2) };
    }
  } catch (e) { }
  if (!pt) {
    console.log('NO_PLUS_POINT');
  } else {
    await send('WebDriver:PerformActions', {
      actions: [{
        type: 'pointer', id: 'mouse1', parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', duration: 100, origin: 'viewport', x: pt.x, y: pt.y },
          { type: 'pause', duration: 900 },
        ],
      }],
    }).catch((e) => console.log('ACTIONS_ERR ' + e.message));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const hoverInfo = await exec(`
      return (async () => {
        const chain = [...document.querySelectorAll(':hover')].map((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
                '.' + ((el.getAttribute('class') || '').slice(0, 35)),
            rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
            bg: cs.backgroundColor, radius: cs.borderRadius
          };
        });
        return JSON.stringify(chain.slice(-10), null, 1);
      })();
    `);
    console.log('HOVER_PLUS ' + String(hoverInfo));
    const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
    const base64 = typeof shot === 'string' ? shot : shot.value;
    const out = outDir + '\\hover-plus-mercury.png';
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    console.log('SAVED ' + out);
  }
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
