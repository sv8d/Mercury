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
      if (entry) {
        pending.delete(id);
        if (error) entry.reject(new Error(JSON.stringify(error)));
        else entry.resolve(result);
      }
    } else if (message.applicationType) {
      run().catch((error) => { console.error("FATAL " + String(error)); process.exit(1); });
    }
  }
}
socket.on("data", (data) => { buffer = Buffer.concat([buffer, data]); pump(); });
socket.on("error", (error) => { console.error("SOCKET_ERROR " + error.message); process.exit(1); });
async function run() {
  await send("WebDriver:NewSession", { capabilities: {} });
  await send("Marionette:SetContext", { value: "chrome" });
  await new Promise((r) => setTimeout(r, 1800));
  const result = await send("WebDriver:ExecuteScript", {
    script: `
      return (async () => {
        const tb = document.querySelector("#tabbrowser-tabpanels browser");
        const br = document.getElementById("browser");
        return JSON.stringify({
          transparent: tb ? tb.getAttribute("transparent") : "no-browser",
          browserBgImage: br ? String(getComputedStyle(br).backgroundImage).slice(0, 90) : null,
          browserBgColor: br ? getComputedStyle(br).backgroundColor : null,
          panelBg: (() => { const p = document.getElementById("tabbrowser-tabpanels"); return p ? getComputedStyle(p).backgroundColor : null; })(),
          containerBg: (() => { const c = document.querySelector(".browserContainer"); return c ? getComputedStyle(c).backgroundColor : null; })(),
          imageLoads: await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve("loaded " + img.width + "x" + img.height);
            img.onerror = () => resolve("error");
            img.src = "file:///E:/mercury/mercury_halftone_recognizable.png";
            setTimeout(() => resolve("timeout"), 4000);
          })
        }, null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => {});
  socket.end();
  process.exit(0);
}

