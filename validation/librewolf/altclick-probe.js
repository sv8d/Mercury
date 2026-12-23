// Alt+Clicks a link with synthesized input and checks the glance opened.
// Usage: node altclick-probe.js <port>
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url: 'https://example.com/' });
  await sleep(3500);
  const rect = await send('WebDriver:ExecuteScript', {
    script: `
      const a = document.querySelector('a');
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    `,
    args: [],
  });
  const pos = rect && rect.value;
  console.log('link at ' + JSON.stringify(pos));
  await send('WebDriver:PerformActions', {
    actions: [
      { type: 'key', id: 'keyboard', actions: [{ type: 'keyDown', value: '\uE00A' }] },
      {
        type: 'pointer',
        id: 'mouse',
        parameters: { pointerType: 'mouse' },
        actions: [
          { type: 'pointerMove', x: pos.x, y: pos.y, origin: 'viewport' },
          { type: 'pointerDown', button: 0 },
          { type: 'pointerUp', button: 0 },
        ],
      },
      { type: 'key', id: 'keyboard', actions: [{ type: 'keyUp', value: '\uE00A' }] },
    ],
  });
  await sleep(2500);
  await send('Marionette:SetContext', { value: 'chrome' });
  await send('WebDriver:ExecuteScript', { script: `window.__clickLog = []; const { ClickHandlerParent } = ChromeUtils.importESModule("resource:///actors/ClickHandlerParent.sys.mjs"); ClickHandlerParent.addContentClickListener({ onContentClick(browser, data) { window.__clickLog.push({ href: data.href, alt: data.altKey, button: data.button }); } }); return "listener set";`, args: [] });
  await send('Marionette:SetContext', { value: 'content' });
  const pos2 = rect.value;
  await send('WebDriver:PerformActions', { actions: [
    { type: 'key', id: 'keyboard', actions: [{ type: 'keyDown', value: '\uE00A' }] },
    { type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [
      { type: 'pointerMove', x: pos2.x, y: pos2.y, origin: 'viewport' },
      { type: 'pointerDown', button: 0 },
      { type: 'pointerUp', button: 0 }
    ] },
    { type: 'key', id: 'keyboard', actions: [{ type: 'keyUp', value: '\uE00A' }] }
  ] });
  await sleep(1500);
  await send('Marionette:SetContext', { value: 'chrome' });
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      const el = document.getElementById('mercury-glance');
      const br = document.getElementById('mercury-glance-browser');
      return 'glance hidden=' + (el ? el.hidden : 'missing') +
        ' uri=' + (br && br.currentURI ? br.currentURI.spec : '?') +
        ' tabs=' + gBrowser.tabs.length +
        ' mainTab=' + gBrowser.selectedBrowser.currentURI.spec +
        ' clicks=' + JSON.stringify(window.__clickLog || []);
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  require('fs').writeFileSync('E:\\mercury\\validation\\ui-prototype\\capture-altclick.png', Buffer.from(base64, 'base64'));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}

