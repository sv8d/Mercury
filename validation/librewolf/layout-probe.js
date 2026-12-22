// Dumps the toolbar layout state (rows, window controls, mode attributes).
// Usage: node layout-probe.js <port>
const net = require('net');

const port = Number(process.argv[2] || 2829);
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
      run().catch(e => {
        console.error('FATAL ' + String(e));
        process.exit(1);
      });
    }
  }
}

socket.on('data', d => {
  buffer = Buffer.concat([buffer, d]);
  pump();
});
socket.on('error', e => {
  console.error('SOCKET_ERROR ' + e.message);
  process.exit(1);
});

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise(r => setTimeout(r, 1500));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => { try {
        const out = [];
        const root = document.documentElement;
        out.push("mercury-sidebery-mode=" + root.hasAttribute("mercury-sidebery-mode"));
        const toolbox = document.getElementById("navigator-toolbox");
        out.push("tabs-hidden=" + toolbox.hasAttribute("tabs-hidden"));
        for (const id of ["titlebar", "TabsToolbar", "nav-bar", "PersonalToolbar"]) {
          const el = document.getElementById(id);
          if (!el) { out.push(id + ": missing"); continue; }
          const r = el.getBoundingClientRect();
          out.push(id + " h=" + Math.round(r.height) + " y=" + Math.round(r.top) + " display=" + getComputedStyle(el).display);
        }
        for (const el of document.querySelectorAll(".titlebar-buttonbox-container")) {
          const r = el.getBoundingClientRect();
          let p = el.parentElement, chain = [];
          while (p && chain.length < 4) { chain.push(p.id || p.className.split(" ")[0] || p.tagName); p = p.parentElement; }
          out.push("buttonbox h=" + Math.round(r.height) + " y=" + Math.round(r.top) + " display=" + getComputedStyle(el).display + " in " + chain.join("<"));
        }
        return out.join("\\n"); } catch (e) { return "ERR " + e + " after: " + out.join(" | "); }
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

