const net = require("net");
const port = Number(process.argv[2] || 2829);
const socket = net.connect(port, "127.0.0.1");
let buffer = Buffer.alloc(0);
let nextId = 1;
const pending = new Map();
function send(name, parameters = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const json = JSON.stringify([0, id, name, parameters]);
    socket.write(Buffer.byteLength(json) + ":" + json);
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
      if (entry) { pending.delete(id); if (error) entry.reject(new Error(JSON.stringify(error))); else entry.resolve(result); }
    } else if (message.applicationType) { run().catch((e) => { console.error("FATAL " + String(e)); process.exit(1); }); }
  }
}
socket.on("data", (d) => { buffer = Buffer.concat([buffer, d]); pump(); });
socket.on("error", (e) => { console.error("SOCKET_ERROR " + e.message); process.exit(1); });
async function run() {
  await send("WebDriver:NewSession", { capabilities: {} });
  await send("Marionette:SetContext", { value: "chrome" });
  await new Promise((r) => setTimeout(r, 1800));
  const result = await send("WebDriver:ExecuteScript", {
    script: `
      return (() => {
        const hits = [];
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = walker.nextNode())) {
          if (/[âÂÃ]/.test(n.nodeValue)) {
            const p = n.parentElement;
            hits.push({ text: n.nodeValue.trim().slice(0, 40), parent: p ? (p.id || p.className || p.tagName) : "?" });
          }
        }
        for (const el of document.querySelectorAll("[label]")) {
          const l = el.getAttribute("label");
          if (/[âÂÃ]/.test(l)) hits.push({ label: l.slice(0, 40), id: el.id || el.tagName });
        }
        return JSON.stringify(hits.slice(0, 20), null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => {});
  socket.end();
  process.exit(0);
}
