// Opens about:newtab and dumps what paints around the wordmark.
// Usage: node homepage-box-probe.js <port>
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
        const g = window.gBrowser;
        const tab = g.addTab("about:newtab", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        g.selectedTab = tab;
        await new Promise((r) => setTimeout(r, 10000));
        return g.selectedBrowser.currentURI.spec;
      })();
    `,
    args: [],
  });
  await send('Marionette:SetContext', { value: 'content' });
  const info = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        const root = document.querySelector("#root");
        const pts = [[400, 130], [100, 130], [700, 130], [400, 200]];
        const at = pts.map(([x, y]) => ({
          at: [x, y],
          stack: document.elementsFromPoint(x, y).slice(0, 8).map((el) => {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return (el.tagName.toLowerCase()) + (el.id ? "#" + el.id : "") +
              (typeof el.className === "string" && el.className ? "." + el.className.split(" ").slice(0, 2).join(".") : "") +
              " rect=" + [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(",") +
              " bg=" + cs.backgroundColor + " bgi=" + String(cs.backgroundImage).slice(0, 30) +
              " shadow=" + String(cs.boxShadow).slice(0, 30);
          })
        }));
        return JSON.stringify({
          href: location.href,
          rootChildren: root ? root.children.length : -1,
          rootHtmlLen: root ? root.innerHTML.length : -1,
          bodyBg: String(getComputedStyle(document.body).backgroundImage).slice(0, 60),
          at: at
        }, null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(info && info.value !== undefined ? info.value : info));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
