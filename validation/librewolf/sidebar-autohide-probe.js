// Checks the sidebar auto-hide attribute and its computed effect.
// Usage: node sidebar-autohide-probe.js <port>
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

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 2500));
  const result = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const root = document.documentElement;
        const main = document.getElementById("sidebar-container");
        const out = {};
        out.sidebarEls = [...document.querySelectorAll("[id*=sidebar], [id*=Sidebar]")].slice(0, 15).map((el) => { const r = el.getBoundingClientRect(); return el.tagName.toLowerCase() + "#" + el.id + " rect=" + [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(",") + " display=" + getComputedStyle(el).display; });
        out.attrAtStart = root.hasAttribute("mercury-sidebar-hidden");
        out.displayAtStart = main ? getComputedStyle(main).display : "missing";
        out.jsHooked = main ? main.hasAttribute("mercury-autohide-hooked") : "missing";
        if (main) {
          root.removeAttribute("mercury-sidebar-hidden");
          await wait(150);
          out.displayShown = getComputedStyle(main).display;
          root.setAttribute("mercury-sidebar-hidden", "true");
          await wait(150);
          out.displayHidden = getComputedStyle(main).display;
        }
        // Hover path: edge shows, leaving hides again.
        window.dispatchEvent(new MouseEvent("mousemove", { clientX: 2, bubbles: true }));
        await wait(120);
        out.hoverEdge = { attr: root.hasAttribute("mercury-sidebar-hidden"), display: main ? getComputedStyle(main).display : null, contentWidth: Math.round(document.getElementById("tabbrowser-tabbox")?.getBoundingClientRect().width || 0), boxHidden: document.getElementById("sidebar-box")?.hasAttribute("hidden") };
        window.dispatchEvent(new MouseEvent("mousemove", { clientX: 400, bubbles: true }));
        await wait(800);
        out.hoverAway = { attr: root.hasAttribute("mercury-sidebar-hidden"), display: main ? getComputedStyle(main).display : null, contentWidth: Math.round(document.getElementById("tabbrowser-tabbox")?.getBoundingClientRect().width || 0), boxHidden: document.getElementById("sidebar-box")?.hasAttribute("hidden") };
        // Native open must win over auto-hide.
        try {
          await SidebarController.toggle("viewHistorySidebar");
        } catch (e) { out.toggleError = String(e); }
        await wait(900);
        out.nativeOpen = {
          attr: root.hasAttribute("mercury-sidebar-hidden"),
          contDisplay: main ? getComputedStyle(main).display : null,
          boxHidden: document.getElementById("sidebar-box")?.hasAttribute("hidden"),
          boxDisplay: document.getElementById("sidebar-box") ? getComputedStyle(document.getElementById("sidebar-box")).display : null
        };
        try {
          await SidebarController.toggle("viewHistorySidebar");
        } catch (e) { out.toggleError2 = String(e); }
        await wait(900);
        out.nativeClosed = {
          attr: root.hasAttribute("mercury-sidebar-hidden"),
          contDisplay: main ? getComputedStyle(main).display : null,
          boxHidden: document.getElementById("sidebar-box")?.hasAttribute("hidden")
        };
        return JSON.stringify(out, null, 1);
      })();
    `,
    args: [],
  });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}








