// Reads the computed font of Sidebery tab titles.
// Usage: node font-probe.js <port>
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
  await new Promise(r => setTimeout(r, 6000));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        const out = [];
        const sb = document.getElementById("sidebar");
        let doc = sb && sb.contentDocument;
        if (!doc) return "sidebar document not accessible";
        // Webext sidebars are wrapped: webext-panels.xhtml contains the
        // extension browser.
        for (let i = 0; i < 3 && doc && !doc.querySelector(".Tab"); i++) {
          const candidates = [...doc.querySelectorAll("browser, iframe")];
          let inner = candidates.find(el => el.contentDocument && el.contentDocument.location.href.includes("moz-extension"));
          if (!inner) inner = candidates.find(el => el.contentDocument);
          if (!inner) {
            return "no inner found; tags=" + [...doc.querySelectorAll("*")].map(e => e.tagName).slice(0, 20).join(",") + " body=" + (doc.body ? doc.body.innerHTML.slice(0, 300) : "?");
          }
          doc = inner.contentDocument;
        }
        const tab = doc.querySelector(".Tab");
        if (!tab) return "no .Tab found; doc=" + doc.location.href + " tabs=" + doc.querySelectorAll("[class*=Tab]").length + " rootChildren=" + (doc.getElementById(\"root\")?.children.length ?? \"?\");
        const nodes = [tab, ...tab.querySelectorAll("*")];
        for (const el of nodes) {
          const cs = getComputedStyle(el);
          if (el.className && String(el.className).match(/title|t-box|body/)) {
            out.push("<" + el.tagName + "> class=" + el.className + " font=" + cs.fontFamily + " size=" + cs.fontSize);
          }
        }
        const root = doc.getElementById("root");
        if (root) out.push("#root font var=" + getComputedStyle(root).getPropertyValue("--general-font-family"));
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



