// Finds tabs whose favicon overlaps their label and dumps layout facts only
// (no URLs or titles). Usage: node overlap-probe.js <port>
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
    const out = [];
    [...document.querySelectorAll(".tabbrowser-tab")].forEach((t, i) => {
      const img = t.querySelector(".tab-icon-image");
      const stack = t.querySelector(".tab-icon-stack");
      const label = t.querySelector(".tab-label");
      const labelC = t.querySelector(".tab-label-container");
      if (!label || !stack) return;
      const ir = stack.getBoundingClientRect();
      const lr = label.getBoundingClientRect();
      const overlap = ir.width > 0 && lr.width > 0 && ir.right > lr.left + 1;
      if (!overlap) return;
      const flags = {
        essential: t.hasAttribute("zen-essential"),
        pinned: t.hasAttribute("pinned"),
        pinnedChanged: t.hasAttribute("zen-pinned-changed"),
        group: !!t.closest("tab-group"),
        folder: !!t.closest("zen-folder"),
        selected: t.hasAttribute("selected") || t.hasAttribute("visuallyselected")
      };
      const chain = [];
      let n = t;
      while (n && chain.length < 8) {
        chain.push({ tag: n.tagName.toLowerCase(), cls: (n.getAttribute("class") || "").slice(0, 45) });
        n = n.parentElement;
      }
      out.push({
        i: i, flags: flags, chain: chain,
        tabRect: rect(t), stackRect: rect(stack), imgRect: img ? rect(img) : null,
        labelRect: rect(label), labelCRect: labelC ? rect(labelC) : null,
        stackDisplay: getComputedStyle(stack).display,
        stackWidth: getComputedStyle(stack).width,
        imgDisplay: img ? getComputedStyle(img).display : null,
        imgWidth: img ? getComputedStyle(img).width : null
      });
    });
    return JSON.stringify({ count: out.length, items: out.slice(0, 6) }, null, 1);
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
