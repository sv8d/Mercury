// Dumps the urlbar/navbar computed backgrounds to find the red striped fill.
// Usage: node urlbar-probe.js <port>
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
      return (() => {
        const out = [];
        const ids = ["urlbar", "urlbar-background", "urlbar-input-container", "nav-bar", "navigator-toolbox"];
        for (const id of ids) {
          const el = document.getElementById(id) || document.querySelector("." + id);
          if (!el) { out.push(id + ": missing"); continue; }
          const cs = getComputedStyle(el);
          out.push(id + " bg=" + cs.backgroundColor + " img=" + cs.backgroundImage.slice(0, 200) + " h=" + el.getBoundingClientRect().height);
        }
        // Any element in the nav bar painting a gradient?
        for (const el of document.querySelectorAll("#nav-bar *")) {
          const cs = getComputedStyle(el);
          if (cs.backgroundImage && cs.backgroundImage !== "none") {
            out.push((el.id || el.className || el.tagName) + " IMG " + cs.backgroundImage.slice(0, 160));
          }
        }
        const root = getComputedStyle(document.documentElement);
        for (const v of ["--urlbar-background-color", "--mc-dither", "--mc-line", "--toolbar-field-background-color"]) {
          out.push(v + " = " + root.getPropertyValue(v));
        }
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
