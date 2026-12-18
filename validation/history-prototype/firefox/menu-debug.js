// Inspects tabContextMenu localization in a running Zen via Marionette.
// Usage: node menu-debug.js <port>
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
    const reg = L10nRegistry.getInstance();
    const proto = Object.getPrototypeOf(reg);
    const methods = Object.getOwnPropertyNames(proto).filter(n => n !== "constructor");
    const out = { methods };
    try {
      const srcNames = [];
      for (const name of ["app", "5-browser", "browser"]) {
        if (reg.hasSource(name)) srcNames.push(name);
      }
      out.hasSource = srcNames;
    } catch (e) { out.hasSourceError = String(e); }
    try {
      out.sourceNames = reg.getSourceNames ? reg.getSourceNames() : "no-getSourceNames";
    } catch (e) { out.sourceNamesError = String(e); }
    try {
      const cat = [];
      let entries = Services.catMan.enumerateCategory("l10n-registry");
      while (entries.hasMoreElements()) {
        const e = entries.getNext().QueryInterface(Ci.nsISupportsCString);
        cat.push(e.data);
      }
      out.categoryEntries = cat;
    } catch (e) { out.categoryError = String(e); }
    const menu = document.getElementById("tabContextMenu");
    const reload = menu.querySelector("#context_reloadTab");
    const pause = menu.querySelector("#context_pauseHistoryTab");
    out.beforeLabels = { reload: reload.label, pause: pause ? pause.label : "missing" };
    gBrowser.translateTabContextMenu();
    await new Promise(r => setTimeout(r, 1000));
    out.afterLabels = { reload: reload.label, pause: pause ? pause.label : "missing" };
    const msgs = await document.l10n.formatMessages([{ id: "reload-tab" }, { id: "tab-context-pause-history" }]);
    out.messages = msgs;
    const links = [...document.querySelectorAll('link[rel="localization"]')].map(l => l.getAttribute("href"));
    out.linkCount = links.length;
    const missing = [];
    for (const href of links) {
      const url = "resource:///localization/en-US/" + href;
      try {
        const r = await fetch(url);
        if (!r.ok) missing.push(href + " status=" + r.status);
      } catch (e) { missing.push(href + " ERR " + e.name); }
    }
    out.missing = missing;
    return JSON.stringify(out, null, 1);
  })();
`;
async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  const text = result && result.value !== undefined ? result.value : JSON.stringify(result);
  console.log(String(text));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
