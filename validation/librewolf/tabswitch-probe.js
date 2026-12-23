// Alt+Arrow tab switching, driven with real OS keystrokes (SendKeys) because
// WebDriver drops modifier state.
// Usage: node tabswitch-probe.js <port>
const net = require('net');
const { execSync } = require('child_process');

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

async function selected() {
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
  await new Promise(r => setTimeout(r, 4500));
  const setup = await send('WebDriver:ExecuteScript', {
    script: `
      const tabs = [...gBrowser.tabs].filter(t => !t.hidden);
      while (tabs.length < 3) {
        gBrowser.addTab("about:blank", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        tabs.push(gBrowser.tabs[gBrowser.tabs.length - 1]);
      }
      gBrowser.selectedTab = tabs[1];
      return "setup selected=" + tabs.indexOf(gBrowser.selectedTab) + " of " + tabs.length;
    `,
    args: [],
  });
  console.log(String(setup && setup.value));

  const press = keys =>
    execSync(
      `powershell -NoProfile -ExecutionPolicy Bypass -File "E:\\mercury\\validation\\librewolf\\send-keys.ps1" -Keys "${keys}"`,
      { encoding: 'utf8' }
    ).trim();

  for (const [label, keys] of [
    ['Alt+Up', '%{UP}'],
    ['Alt+Down', '%{DOWN}'],
    ['Alt+Left', '%{LEFT}'],
    ['Alt+Right', '%{RIGHT}'],
  ]) {
    console.log(press(keys) + ' -> ' + label);
    await sleep(900);
    console.log('  ' + (await selected()));
    await sleep(200);
  }

  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
