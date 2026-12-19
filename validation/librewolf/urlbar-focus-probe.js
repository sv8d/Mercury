// Focuses the urlbar (and opens its results view), dumps geometry, screenshots.
// Usage: node urlbar-focus-probe.js <port>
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

async function shot(name) {
  const s = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof s === 'string' ? s : s.value;
  fs.writeFileSync(outDir + '\\' + name, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + name);
}

const dump = `
  return (async () => {
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const u = document.querySelector("#urlbar");
    const bg = u?.querySelector(".urlbar-background");
    const view = u?.querySelector(".urlbarView");
    const input = u?.querySelector("#urlbar-input");
    const cont = document.querySelector("#urlbar-container");
    const cs = u ? getComputedStyle(u) : null;
    const ccs = cont ? getComputedStyle(cont) : null;
    return JSON.stringify({
      urlbar: rect(u), background: rect(bg), view: rect(view), input: rect(input),
      container: rect(cont),
      urlbarPosition: cs ? cs.position : null,
      urlbarTop: cs ? cs.top : null,
      urlbarLeft: cs ? cs.left : null,
      offsetParent: u && u.offsetParent ? (u.offsetParent.id || u.offsetParent.tagName) : null,
      containerPosition: ccs ? ccs.position : null,
      styles: (() => {
        const pack = (el) => { if (!el) return null; const cs = getComputedStyle(el); return { outline: cs.outline, outlineColor: cs.outlineColor, boxShadow: String(cs.boxShadow).slice(0, 60), border: cs.border, borderColor: cs.borderColor, borderTopColor: cs.borderTopColor, radius: cs.borderRadius, radiusTL: cs.borderTopLeftRadius, radiusBL: cs.borderBottomLeftRadius, bgImage: String(cs.backgroundImage).slice(0, 100), bgColor: cs.backgroundColor }; };
        return { urlbar: pack(u), bg: pack(bg), view: pack(view), row: pack(u?.querySelector(".urlbarView-row")), inputContainer: pack(u?.querySelector(".urlbar-input-container")), input: pack(input) };
      })(),
      focused: u?.hasAttribute("focused"), open: u?.hasAttribute("open"),
      breakout: u?.getAttribute("breakout-extend"),
      viewVisible: view ? getComputedStyle(view).display : null,
      inputValue: input ? String(input.value).slice(0, 12) : null
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  console.log('BEFORE ' + String(await exec(dump)));
  await exec(`
    return (async () => {
      const u = window.gURLBar;
      u.focus();
      u.select();
      await new Promise((r) => setTimeout(r, 800));
      return "focused";
    })();
  `);
  console.log('FOCUSED ' + String(await exec(dump)));
  await shot('capture-librewolf-urlbar-focused.png');
  await exec(`
    return (async () => {
      const u = window.gURLBar;
      u.value = "mozilla";
      u.inputField.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 1200));
      return "typed";
    })();
  `);
  console.log('TYPED ' + String(await exec(dump)));
  await shot('capture-librewolf-urlbar-results.png');
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}





