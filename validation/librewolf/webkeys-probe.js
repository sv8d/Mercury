// Alt+Arrow tab switching through WebDriver key actions.
// Usage: node webkeys-probe.js <port>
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

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function pressAlt(keyValue) {
  await send('WebDriver:PerformActions', {
    actions: [
      {
        type: 'key',
        id: 'keyboard',
        actions: [
          { type: 'keyDown', value: '\uE00A' },
          { type: 'keyDown', value: keyValue },
          { type: 'keyUp', value: keyValue },
          { type: 'keyUp', value: '\uE00A' },
        ],
      },
    ],
  });
  await sleep(600);
}

async function state() {
  await send('Marionette:SetContext', { value: 'chrome' });
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      const tabs = [...gBrowser.tabs].filter(t => !t.hidden);
      return "selected=" + tabs.indexOf(gBrowser.selectedTab) + " of " + tabs.length;
    `,
    args: [],
  });
  return String(res && res.value);
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise(r => setTimeout(r, 4000));
  await send('WebDriver:ExecuteScript', {
    script: `
      let tabs = [...gBrowser.tabs].filter(t => !t.hidden);
      while (tabs.length < 3) {
        gBrowser.addTab("about:blank", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        tabs = [...gBrowser.tabs].filter(t => !t.hidden);
      }
      gBrowser.selectedTab = tabs[1];
      return "setup selected=1 of " + tabs.length;
    `,
    args: [],
  });
  console.log('start: ' + (await state()));
  await send('WebDriver:ExecuteScript', { script: `window.__keyLog = []; document.addEventListener("keydown", (e) => { window.__keyLog.push({ code: e.keyCode, alt: e.altKey, ctrl: e.ctrlKey, trusted: e.isTrusted }); }, { mozSystemGroup: true }); return "logger set";`, args: [] });
  await send('Marionette:SetContext', { value: 'content' });
  for (const [label, key] of [
    ['Alt+Up', '\uE013'],
    ['Alt+Down', '\uE015'],
    ['Alt+Left', '\uE012'],
    ['Alt+Right', '\uE014'],
  ]) {
    await pressAlt(key);
    console.log(label + ': ' + (await state()));
    await send('Marionette:SetContext', { value: 'content' });
  }
  await send('Marionette:SetContext', { value: 'chrome' });
  const log = await send('WebDriver:ExecuteScript', { script: `return JSON.stringify(window.__keyLog || []);`, args: [] });
  console.log('keylog: ' + (log && log.value));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

