// Opener inheritance: a tab opened from a paused tab must be paused too,
// and must clear when the opener is unpaused.
// Usage: node inherit-probe.js <port>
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
        const principal = Services.scriptSecurityManager.getSystemPrincipal();
        const A = gBrowser.addTab("https://example.com/", { triggeringPrincipal: principal });
        gBrowser.selectedTab = A;
        await sleep(3000);
        out.push("A pausedOnCreate=" + A.hasAttribute("mercury-history-paused"));
        // Isolate the opener path: clear any group flags on A's panel
        // (completes a group resume), so A starts unpaused.
        const DATA_KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:data";
        const GROUP_KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:mercuryPauseGroup";
        let aPanel = "";
        try { aPanel = JSON.parse(SessionStore.getCustomTabValue(A, DATA_KEY) || "{}").panelId || ""; } catch (e) {}
        out.push("A panel=" + aPanel);
        if (aPanel) {
          for (const t of gBrowser.tabs) {
            try {
              const d = JSON.parse(SessionStore.getCustomTabValue(t, DATA_KEY) || "{}");
              if (d.panelId === aPanel) {
                SessionStore.deleteCustomTabValue(t, GROUP_KEY);
              }
            } catch (e) {}
          }
          await sleep(4500);
          out.push("A after panel resume=" + A.hasAttribute("mercury-history-paused"));
        }
        const pauseStart = Date.now();
        document.getElementById("mercury-page-pause-tab").doCommand();
        out.push("A paused=" + A.hasAttribute("mercury-history-paused"));

        // Child opened from A (the openerBrowser link clicks pass):
        const B = gBrowser.addTab("https://www.iana.org/domains/example", {
          triggeringPrincipal: principal,
          openerBrowser: A.linkedBrowser,
        });
        gBrowser.selectedTab = B;
        await sleep(4500);
        out.push("B openerIsA=" + (B.openerTab === A));
        out.push("B inheritedPaused=" + B.hasAttribute("mercury-history-paused"));
        out.push("B pill=" + document.documentElement.hasAttribute("mercury-current-tab-paused"));
        const bURL = B.linkedBrowser.currentURI.spec;
        const bVisitsRemoved = await PlacesUtils.history.removeVisitsByFilter({
          url: bURL,
          beginDate: new Date(pauseStart - 2000),
        }).catch(e => "err:" + e);
        out.push("B visits since pause (want false): " + bVisitsRemoved);

        // Unpause A: B must clear.
        gBrowser.selectedTab = A;
        document.getElementById("mercury-page-pause-tab").doCommand();
        out.push("A after unpause=" + A.hasAttribute("mercury-history-paused"));
        gBrowser.selectedTab = B;
        await sleep(4500);
        out.push("B after parent unpause=" + B.hasAttribute("mercury-history-paused"));
        out.push("B pill after=" + document.documentElement.hasAttribute("mercury-current-tab-paused"));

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
