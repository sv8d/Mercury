// Reproduces cross-tab host matching: a paused tab on google.com should not
// cause searches from other tabs to vanish from history.
// Usage: node search-drop-probe.js <port>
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
        const uniq = "mercuryprobe" + Date.now();
        // Dump visit event shape for one google search.
        window.__visitSample = null;
        const listener = (visits) => {
          for (const v of visits) {
            if (!window.__visitSample && String(v.url).includes("google.com/search")) {
              window.__visitSample = {
                keys: Object.keys(v),
                url: v.url,
                browser: v.browser ? String(v.browser) : null,
                tabId: v.tabId ?? null,
                originator: v.originator ? String(v.originator) : null,
                transition: v.transition ?? null,
              };
            }
          }
        };
        PlacesObservers.addListener(["page-visited"], listener);

        const open = async (url) => {
          const tab = gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
          gBrowser.selectedTab = tab;
          await sleep(4000);
          return tab;
        };

        // Tab A: paused on google.com
        const tabA = await open("https://www.google.com/search?q=" + uniq + "paused");
        document.getElementById("mercury-page-pause-tab").doCommand();
        out.push("A paused=" + tabA.hasAttribute("mercury-history-paused") + " uri=" + tabA.linkedBrowser.currentURI.spec.slice(0, 60));

        // Tab B: unpaused, searches google then visits example.com (path varies)
        const tabB = await open("https://www.google.com/search?q=" + uniq + "fresh");
        const searchURL = tabB.linkedBrowser.currentURI.spec;
        out.push("B search uri=" + searchURL.slice(0, 80));
        tabB.linkedBrowser.loadURI(Services.io.newURI("https://example.com/" + uniq), {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        await sleep(3500);
        const exURL = "https://example.com/" + uniq;

        // A again while paused: this search must NOT be recorded.
        gBrowser.selectedTab = tabA;
        tabA.linkedBrowser.loadURI(Services.io.newURI("https://www.google.com/search?q=" + uniq + "paused2"), {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        await sleep(4000);
        const pausedSearchURL = tabA.linkedBrowser.currentURI.spec;

        const countVisits = async (url) => {
          try { return await PlacesUtils.history.removeVisitsByFilter({ url }); }
          catch (e) { return "err:" + e; }
        };
        out.push("visits searchURL (want >=1): " + await countVisits(searchURL));
        out.push("visits exampleURL (want >=1): " + await countVisits(exURL));
        out.push("visits pausedSearchURL (want 0): " + await countVisits(pausedSearchURL));
        out.push("event sample: " + JSON.stringify(window.__visitSample));

        try { PlacesObservers.removeListener(["page-visited"], listener); } catch (e) {}
        // Unpause A and clear its persisted URL so the profile is left clean.
        gBrowser.selectedTab = tabA;
        if (tabA.hasAttribute("mercury-history-paused")) {
          document.getElementById("mercury-page-pause-tab").doCommand();
        }
        gBrowser.removeTab(tabA);
        gBrowser.removeTab(tabB);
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
