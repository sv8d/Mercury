// Finds who renders the "Tabs" header in the sidebar.
// Usage: node header-probe.js <port>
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
  await new Promise(r => setTimeout(r, 2000));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        const out = [];
        const header = document.getElementById("sidebar-header");
        out.push("sidebar-header: " + (header ? "display=" + getComputedStyle(header).display + " h=" + Math.round(header.getBoundingClientRect().height) : "missing"));
        const box = document.getElementById("sidebar-box");
        out.push("sidebar-box command=" + (box ? box.getAttribute("sidebarcommand") : "?"));
        const sb = document.getElementById("sidebar");
        out.push("sidebar element=" + (sb ? sb.tagName + " id=" + sb.id : "?"));
        try {
          const doc = sb.contentDocument;
          if (doc) {
            const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT);
            let n, hits = 0;
            while ((n = walker.nextNode()) && hits < 10) {
              const t = n.nodeValue.trim();
              if (t === "Tabs" || t.startsWith("Tabs")) {
                const p = n.parentElement;
                out.push("sidebar doc text '" + t.slice(0,30) + "' in " + (p ? (p.id || p.className || p.tagName) : "?"));
                hits++;
              }
            }
          } else out.push("sidebar doc: none");
        } catch (e) { out.push("sidebar doc err: " + e); }
        const main = document.querySelector("sidebar-main");
        out.push("sidebar-main: " + (main ? "found h=" + Math.round(main.getBoundingClientRect().height) : "missing"));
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
