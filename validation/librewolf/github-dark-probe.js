// Loads YouTube with the dark override and reports what the page sees.
// Usage: node youtube-dark-probe.js <port>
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
  await new Promise((r) => setTimeout(r, 1500));
  await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 0);
        const g = window.gBrowser;
        const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
        const tab = g.addTab("https://github.com/", opts);
        g.selectedTab = tab;
        await new Promise((r) => setTimeout(r, 6000));
        return "loaded";
      })();
    `,
    args: [],
  });
  await send('Marionette:SetContext', { value: 'content' });
  const info = await send('WebDriver:ExecuteScript', {
    script: `
      return JSON.stringify({
        mediaDark: matchMedia("(prefers-color-scheme: dark)").matches,
        htmlDark: document.documentElement.hasAttribute("dark"), colorMode: document.documentElement.getAttribute("data-color-mode"), darkTheme: document.documentElement.getAttribute("data-dark-theme"),
        htmlStyle: document.documentElement.getAttribute("style") || "",
        themeColor: (document.querySelector('meta[name="theme-color"]') || {}).content || null
      });
    `,
    args: [],
  });
  console.log('YOUTUBE ' + String(info && info.value !== undefined ? info.value : info));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

