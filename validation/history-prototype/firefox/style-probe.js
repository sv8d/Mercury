// Reports computed styles of the urlbar and the selected tab background.
// Usage: node style-probe.js <port>
const net = require('net');

const port = Number(process.argv[2] || 2828);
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

const script = `
  return (async () => {
    const pick = (el, props) => {
      if (!el) return "missing";
      const cs = getComputedStyle(el);
      const o = {};
      for (const p of props) o[p] = cs.getPropertyValue(p);
      return o;
    };
    const out = {};
    out.urlbar = pick(document.getElementById("urlbar"),
      ["background-color", "border", "font-family", "color", "--zen-urlbar-background", "--toolbar-field-background-color", "--toolbar-field-border-color"]);
    out.urlbarBackground = pick(document.querySelector("#urlbar-background"),
      ["background-color", "border", "border-radius", "box-shadow"]);
    const input = document.querySelector("#urlbar input, #urlbar-input");
    out.input = pick(input, ["background-color", "font-family", "color", "font-style"]);
    const selected = document.querySelector(".tabbrowser-tab[selected] .tab-background, .tabbrowser-tab[visuallyselected] .tab-background");
    out.selectedTabBg = pick(selected, ["background-color", "border-left", "border"]);
    const tab = document.querySelector(".tabbrowser-tab[selected], .tabbrowser-tab[visuallyselected]");
    out.selectedTabAttrs = tab ? [...tab.attributes].map(a => a.name + "=" + a.value.slice(0, 40)) : "none";
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
