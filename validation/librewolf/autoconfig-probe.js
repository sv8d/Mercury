// Diagnoses whether fx-autoconfig is active in LibreWolf. Usage: node autoconfig-probe.js <port>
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

const script = `
  return (async () => {
    const out = {};
    const pref = (n, d) => { try { return String(Services.prefs.getStringPref(n, d)); } catch (e) { return "err:" + e.name; } };
    const boolPref = (n, d) => { try { return Services.prefs.getBoolPref(n, d); } catch (e) { return "err"; } };
    out.generalConfigFilename = pref("general.config.filename", "none");
    out.sandboxEnabled = boolPref("general.config.sandbox_enabled", true);
    out.obscureValue = (() => { try { return Services.prefs.getIntPref("general.config.obscure_value", -1); } catch (e) { return "err"; } })();
    out.ucPrefs = ["userChromeJS.scripts_dir", "userChromeJS.enabled", "userChromeJS.inject_once_per_window"]
      .map((n) => n + "=" + pref(n, "unset"));
    try {
      await ChromeUtils.importESModule("chrome://userchromejs/content/boot.sys.mjs");
      out.bootModule = "imported";
    } catch (e) {
      out.bootModule = "failed: " + String(e.message).slice(0, 80);
    }
    const profile = Services.dirsvc.get("ProfD", Ci.nsIFile);
    const jsDir = profile.clone(); jsDir.append("chrome"); jsDir.append("JS");
    out.jsDir = jsDir.path + " exists=" + jsDir.exists();
    if (jsDir.exists()) {
      out.jsFiles = [...jsDir.directoryEntries].map((f) => f.QueryInterface(Ci.nsIFile).leafName);
    }
    out.mercuryAttr = document.documentElement.getAttribute("mercury-autoconfig");
    out.mercuryMenu = ["mercury-pause-tab", "mercury-pause-site", "mercury-hibernate-tab", "mercury-hibernate-others"]
      .map((id) => id + "=" + !!document.getElementById(id));
    out.mercurySitesPref = (() => { try { return Services.prefs.getStringPref("mercury.history.paused_sites", ""); } catch (e) { return "err"; } })();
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

