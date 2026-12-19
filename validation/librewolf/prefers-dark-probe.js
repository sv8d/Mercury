// Checks whether the content color-scheme override reaches web pages.
// Usage: node prefers-dark-probe.js <port>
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
  const setPref = async (v) => {
    const r = await send('WebDriver:ExecuteScript', {
      script: `Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", ${v}); return ${v};`,
      args: [],
    });
    await new Promise((res) => setTimeout(res, 400));
    return r && r.value !== undefined ? r.value : r;
  };
  const dark = async () => {
    const r = await send('WebDriver:ExecuteScript', {
      script: `return matchMedia("(prefers-color-scheme: dark)").matches;`,
      args: [],
    });
    return r && r.value !== undefined ? r.value : r;
  };
  await send('Marionette:SetContext', { value: 'content' }).catch(() => {});
  const results = {};
  for (const [name, v] of [['overrideDark', 0], ['overrideLight', 1]]) {
    await send('Marionette:SetContext', { value: 'chrome' });
    await setPref(v);
    await send('Marionette:SetContext', { value: 'content' });
    results[name] = await dark();
  }
  await send('Marionette:SetContext', { value: 'chrome' });
  await setPref(1);
  console.log(JSON.stringify(results, null, 1));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
