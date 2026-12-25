// README screenshots: paper mode, ink mode (new-tab page in both).
// Usage: node readme-shots.js <port>
const net = require('net');
const fs = require('fs');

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

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function shot(file) {
  const res = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof res === 'string' ? res : res.value;
  fs.writeFileSync(file, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + file);
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await sleep(6000);
  const info = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const root = document.documentElement;
        // Clean screenshot: drop Marionette's remote-control styling.
        root.removeAttribute("remotecontrol");
        const tab = gBrowser.addTab("about:newtab", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        gBrowser.selectedTab = tab;
        window.__readmeTab = tab;
        await sleep(3000);
        // Force paper mode.
        if (root.getAttribute("mercury-mode") === "ink") {
          document.getElementById("mercury-ink-button")?.doCommand();
          await sleep(1500);
        }
        root.removeAttribute("remotecontrol");
        return "mode=" + root.getAttribute("mercury-mode") + " sidebar=" + (SidebarController?.currentID || "none");
      })();
    `,
    args: [],
  });
  console.log(String(info && info.value !== undefined ? info.value : info));
  await shot('E:\\mercury\\docs\\assets\\screenshot-paper.png');
  // Ink mode.
  await send('WebDriver:ExecuteScript', {
    script: `
      document.documentElement.removeAttribute("remotecontrol");
      document.getElementById("mercury-ink-button")?.doCommand();
      return "mode=" + document.documentElement.getAttribute("mercury-mode");
    `,
    args: [],
  });
  await sleep(1800);
  await send('WebDriver:ExecuteScript', {
    script: `document.documentElement.removeAttribute("remotecontrol"); return "clean";`,
    args: [],
  });
  await shot('E:\\mercury\\docs\\assets\\screenshot-ink.png');
  // Restore paper mode, drop the probe tab.
  await send('WebDriver:ExecuteScript', {
    script: `
      document.getElementById("mercury-ink-button")?.doCommand();
      if (window.__readmeTab) gBrowser.removeTab(window.__readmeTab);
      return "restored mode=" + document.documentElement.getAttribute("mercury-mode");
    `,
    args: [],
  });
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
