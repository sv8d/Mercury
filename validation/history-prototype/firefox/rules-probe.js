// Enumerates author CSS rules that set tab width or tabpanel backgrounds.
// Usage: node rules-probe.js <port>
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
    const widthRules = [];
    const tabpanelRules = [];
    const walk = (rules, href) => {
      for (const rule of rules) {
        try {
          if (rule.cssRules && !rule.selectorText) {
            walk(rule.cssRules, href);
            continue;
          }
          const sel = rule.selectorText || "";
          const text = rule.cssText || "";
          if (sel.includes("tabbrowser-tab") && /(^|[^-])width\\s*:/.test(text)) {
            widthRules.push({ href, sel: sel.slice(0, 90), width: (text.match(/(?:^|[;{]\\s*)width\\s*:[^;]+/) || [""])[0].trim().slice(0, 60) });
          }
          if (/(tabbrowser-tabpanels|browserSidebarContainer|tab-panel)/.test(sel) && /background/.test(text)) {
            tabpanelRules.push({ href, sel: sel.slice(0, 80), bg: (text.match(/background[^;]*/) || [""])[0].slice(0, 70) });
          }
        } catch (e) { }
      }
    };
    for (const sheet of document.styleSheets) {
      let rules = null;
      try { rules = sheet.cssRules; } catch (e) { continue; }
      if (rules) walk(rules, sheet.href || "(inline)");
    }
    return JSON.stringify({ widthRules: widthRules.slice(0, 15), tabpanelRules: tabpanelRules.slice(0, 10) }, null, 1);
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
