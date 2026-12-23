// Opens the Glance overlay on example.com and checks it is a live browser.
// Usage: node glance-probe.js <port>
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
  await new Promise(r => setTimeout(r, 3000));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const out = [];
        out.push("menu item=" + !!document.getElementById("mercury-glance-open"));
        if (!window.mercuryGlance) return out.join("\\n") + "\\nNO HOOK";
        window.mercuryGlance.open("https://example.com");
        await sleep(4000);
        const el = document.getElementById("mercury-glance");
        const br = document.getElementById("mercury-glance-browser");
        out.push("glance hidden=" + el?.hidden);
        const r = el?.getBoundingClientRect();
        out.push("rect=" + Math.round(r.x) + "," + Math.round(r.y) + " " + Math.round(r.width) + "x" + Math.round(r.height));
        out.push("uri=" + (br?.currentURI?.spec || "?"));
        out.push("loading=" + (br?.webProgress?.isLoadingDocument ?? "?"));
        out.push("contentTitle=" + (br?.contentTitle || "?"));
        document.dispatchEvent(new KeyboardEvent("keydown", { keyCode: 27, bubbles: true, cancelable: true }));
        await sleep(400);
        out.push("after Esc hidden=" + el?.hidden + " uri=" + (br?.currentURI?.spec || "?"));
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  require('fs').writeFileSync('E:\\mercury\\validation\\ui-prototype\\capture-glance.png', Buffer.from(base64, 'base64'));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

