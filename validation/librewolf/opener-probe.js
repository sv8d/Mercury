// Creates a tab with openerBrowser (what link clicks pass) and dumps how the
// new tab exposes its opener to chrome JS.
// Usage: node opener-probe.js <port>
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
  await new Promise(r => setTimeout(r, 5000));
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const out = [];
        const A = gBrowser.addTab("https://example.com/", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        await sleep(2500);
        const B = gBrowser.addTab("https://www.iana.org/domains/example", {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          openerBrowser: A.linkedBrowser,
        });
        await sleep(1500);
        out.push("B.openerTab===A: " + (B.openerTab === A) + " typeof=" + typeof B.openerTab);
        const names = [];
        let o = B;
        for (let d = 0; d < 4 && o; d++) {
          names.push(...Object.getOwnPropertyNames(o).filter(n => /open/i.test(n)));
          o = Object.getPrototypeOf(o);
        }
        out.push("open-ish props on B: " + [...new Set(names)].join(","));
        const bnames = [];
        o = B.linkedBrowser;
        for (let d = 0; d < 4 && o; d++) {
          bnames.push(...Object.getOwnPropertyNames(o).filter(n => /open/i.test(n)));
          o = Object.getPrototypeOf(o);
        }
        out.push("open-ish props on B.linkedBrowser: " + [...new Set(bnames)].join(","));
        out.push("B attrs: " + [...B.attributes].map(a => a.name + "=" + String(a.value).slice(0, 30)).join(" | "));
        try { out.push("tabId: B.tabId=" + B.tabId + " B.linkedBrowser.tabId=" + B.linkedBrowser.tabId); } catch (e) { out.push("tabId err " + e); }
        try { out.push("B group: " + (B.group ? B.group.id || B.group.name || "?" : null)); } catch (e) {}
        gBrowser.removeTab(B);
        gBrowser.removeTab(A);
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
