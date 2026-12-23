// Calls the patched ClickHandlerParent.contentAreaClick with altKey set and
// checks that the glance opens (the child process can't be driven with a real
// Alt+Click through WebDriver).
// Usage: node glance-actor-probe.js <port>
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
  await new Promise(r => setTimeout(r, 4000));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const out = [];
        const wgp = gBrowser.selectedBrowser.browsingContext.currentWindowGlobal;
        const actor = wgp.getActor("ClickHandler");
        out.push("actor=" + (actor ? actor.constructor.name : "none"));
        // A plain click is not glanced:
        actor.contentAreaClick({ altKey: false, href: "https://example.com/", button: 0 });
        await sleep(300);
        out.push("plain click glance=" + !!document.getElementById("mercury-glance"));
        // Alt+Click is:
        actor.contentAreaClick({ altKey: true, href: "https://example.com/", button: 0 });
        await sleep(1800);
        const el = document.getElementById("mercury-glance");
        const br = document.getElementById("mercury-glance-browser");
        out.push("alt click glance=" + !!el + " hidden=" + (el && el.hidden) + " uri=" + (br && br.currentURI ? br.currentURI.spec : "?"));
        out.push("tabs=" + gBrowser.tabs.length);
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
