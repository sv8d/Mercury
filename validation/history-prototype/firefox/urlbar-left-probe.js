// Finds what paints at the left of the urlbar (mercury profile).
// Usage: node urlbar-left-probe.js <port>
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
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const describe = (el) => {
      if (!el) return null;
      const chain = [];
      let n = el;
      while (n && chain.length < 6) {
        chain.push((n.id ? "#" + n.id : "") + "." + ((n.getAttribute && n.getAttribute("class")) || "").split(" ").slice(0, 2).join("."));
        n = n.parentElement;
      }
      return { tag: el.tagName.toLowerCase(), chain: chain.join(" < "), rect: rect(el) };
    };
    const out = {};
    out.points = [126, 132, 138, 144, 150, 156, 162, 168, 174, 180].map((x) => ({
      x: x, el: describe(document.elementFromPoint(x, 55))
    }));
    const ub = document.querySelector("moz-urlbar") || document.querySelector("#urlbar");
    out.urlbarTag = ub ? ub.tagName.toLowerCase() : "missing";
    if (ub) {
      out.children = [...ub.children].map((el) => ({
        tag: el.tagName.toLowerCase(), id: el.id || null,
        cls: (el.getAttribute("class") || "").slice(0, 40), rect: rect(el)
      }));
      out.shadow = ub.shadowRoot ? [...ub.shadowRoot.querySelectorAll("*")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.x < 260 && r.y < 80;
      }).slice(0, 30).map((el) => ({
        tag: el.tagName.toLowerCase(), id: el.id || null,
        part: (el.getAttribute("part") || "").slice(0, 40),
        cls: (el.getAttribute("class") || "").slice(0, 40), rect: rect(el)
      })) : "no-shadow";
    }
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
