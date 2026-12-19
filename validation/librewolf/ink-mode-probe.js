// Toggles the ink/paper mode button and reports state; screenshots ink mode.
// Usage: node ink-mode-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2829);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-librewolf-ink.png';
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1800));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const root = document.documentElement;
        const btn = document.getElementById("mercury-ink-button");
        if (!btn) return JSON.stringify({ hasButton: false });
        const state = () => ({
          mode: root.getAttribute("mercury-mode"),
          pref: Services.prefs.getStringPref("mercury.mode", "?"),
          contentOverride: Services.prefs.getIntPref("layout.css.prefers-color-scheme.content-override", -1),
          toolboxBg: getComputedStyle(document.getElementById("navigator-toolbox")).backgroundColor,
          urlbarBg: getComputedStyle(document.querySelector(".urlbar-background")).backgroundColor,
          glyph: getComputedStyle(btn, "::before").content
        });
        const out = { hasButton: true, initial: state() };
        btn.dispatchEvent(new Event("command"));
        await wait(400);
        out.toInk = state();
        btn.dispatchEvent(new Event("command"));
        await wait(400);
        out.backToPaper = state();
        // Leave it in ink for the screenshot.
        btn.dispatchEvent(new Event("command"));
        await wait(600);
        out.finalForShot = state();
        return JSON.stringify(out, null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
