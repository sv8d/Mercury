// Repairs uBO filter selection: core defaults + annoyance/cookie extras.
// Usage: node ubo-fix-probe.js <port>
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
  await send('Marionette:SetContext', { value: 'chrome' });
  await sleep(5000);
  const uriRes = await send('WebDriver:ExecuteScript', {
    script: `
      const policy = WebExtensionPolicy.getByID("uBlock0@raymondhill.net");
      return policy && policy.extension && policy.extension.baseURI ? policy.extension.baseURI.spec : "none";
    `,
    args: [],
  });
  const spec = String(uriRes && uriRes.value !== undefined ? uriRes.value : uriRes);
  const m = spec.match(/moz-extension:\/\/([^/]+)\//);
  if (!m) { console.log('NO UUID: ' + spec); process.exit(1); }
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url: `moz-extension://${m[1]}/dashboard.html#3p-filters.html` });
  await sleep(5000);
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep2 = (ms) => new Promise(r => setTimeout(r, ms));
        for (let i = 0; i < 30 && typeof vAPI === "undefined"; i++) await sleep2(1000);
        if (typeof vAPI === "undefined") return "vAPI undefined";
        const CORE = ['ublock-filters','ublock-badware','ublock-privacy','ublock-unbreak','easylist','easyprivacy'];
        const isSelected = (d) => !d || d.off !== true;
        const details = await vAPI.messaging.send('dashboard', { what: 'getLists' });
        const available = (details && details.available) || {};
        const keys = Object.keys(available);
        const patternKeys = keys.filter(k => /annoy|cookie|fanboy|adguard|peter/i.test(k));
        const currently = keys.filter(k => isSelected(available[k]));
        const desired = new Set([...currently, ...CORE.filter(k => Object.hasOwn(available, k)), ...patternKeys]);
        await vAPI.messaging.send('dashboard', {
          what: 'applyFilterListSelection',
          toSelect: [...desired],
          toImport: '',
          toRemove: [],
        });
        await vAPI.messaging.send('dashboard', { what: 'reloadAllFilters' });
        await sleep2(3000);
        const after = await vAPI.messaging.send('dashboard', { what: 'getLists' });
        const availAfter = (after && after.available) || {};
        const selectedAfter = Object.keys(availAfter).filter(k => isSelected(availAfter[k]));
        return JSON.stringify({
          patternKeys,
          corePresent: CORE.filter(k => Object.hasOwn(available, k)),
          selectedBeforeCount: currently.length,
          selectedAfter,
          netFilterCount: after.netFilterCount,
          cosmeticFilterCount: after.cosmeticFilterCount,
        }, null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
