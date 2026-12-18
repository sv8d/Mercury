// Dumps zen layout prefs and top-row structure (fresh capture profile).
// Usage: node prefs-probe.js <port>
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
    const pref = (name) => {
      try { return String(Services.prefs.getBoolPref(name)); } catch (e) { return "unset"; }
    };
    const out = { prefs: {} };
    for (const p of ["zen.tabs.vertical", "zen.view.use-single-toolbar", "zen.view.sidebar-expanded",
                     "sidebar.verticalTabs", "toolkit.legacyUserProfileCustomizations.stylesheets"]) {
      out.prefs[p] = pref(p);
    }
    out.themeLoaded = !!document.querySelector("style, link[rel=stylesheet]") && [...document.styleSheets].some((s) => String(s.href || "").includes("userChrome.css"));
    out.rows = {};
    for (const sel of ["#navigator-toolbox", "#titlebar", "#TabsToolbar", "#nav-bar",
                       "#zen-appcontent-navbar-container", "#tabbrowser-tabs", "zen-workspace",
                       "#urlbar", "#tabs-newtab-button", "#zen-sidebar-top-buttons"]) {
      const el = document.querySelector(sel);
      out.rows[sel] = el ? { rect: rect(el), display: getComputedStyle(el).display } : "missing";
    }
    out.tabLabels = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => t.textContent.trim().slice(0, 30));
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
