// Verifies MERCURY history pause in LibreWolf via the real context-menu
// commands. Usage: node history-pause-probe.js <port>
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
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = window.gBrowser;
    const tab = g.selectedTab;
    const menu = document.getElementById("tabContextMenu");
    const syncMenu = () => { menu.dispatchEvent(new Event("popupshowing")); };
    const checked = () => document.getElementById("mercury-pause-tab").hasAttribute("checked");
    const visits = async (url) => {
      try {
        const entry = await PlacesUtils.history.fetch(url, { includeVisits: true });
        return entry && entry.visits ? entry.visits.length : 0;
      } catch (e) { return "err:" + e.message; }
    };
    const load = async (url) => {
      g.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      await wait(3500);
    };
    const out = {};
    // Phase 1: paused tab must not record its reload.
    await load("https://example.com/?mercury=1");
    out.phase1a = await visits("https://example.com/?mercury=1");
    TabContextMenu.contextTab = tab;
    syncMenu();
    document.getElementById("mercury-pause-tab").dispatchEvent(new Event("command"));
    syncMenu();
    out.pausedAfterCommand = checked();
    out.pausedAttr = tab.getAttribute("mercury-history-paused");
    out.pausedStored = (() => { try { return SessionStore.getCustomTabValue(tab, "mercury-history-paused"); } catch (e) { return "err"; } })();
    out.tabOutline = (() => { const cs = getComputedStyle(tab); return cs.outlineStyle + " " + cs.outlineWidth + " " + cs.outlineColor + " offset=" + cs.outlineOffset; })();
    out.bgOutline = (() => { const bg = tab.querySelector(".tab-background"); if (!bg) return null; const cs = getComputedStyle(bg); return cs.outlineStyle + " " + cs.outlineWidth + " " + cs.outlineColor + " offset=" + cs.outlineOffset + " radius=" + cs.borderRadius; })();
    out.rings = (() => { const pack = (el, pseudo) => { if (!el) return null; const cs = getComputedStyle(el, pseudo || null); return { sel: el.tagName.toLowerCase() + (el.getAttribute("class") ? "." + el.getAttribute("class").split(" ")[0] : "") + (pseudo || ""), border: cs.border, borderColor: cs.borderColor, boxShadow: String(cs.boxShadow).slice(0, 80), outline: cs.outline, bg: cs.backgroundColor }; }; const bg = tab.querySelector(".tab-background"); const stack = tab.querySelector(".tab-stack"); const content = tab.querySelector(".tab-content"); return [pack(tab), pack(bg), pack(bg, "::before"), pack(bg, "::after"), pack(stack), pack(content)].filter(Boolean); })();
    g.reloadTab(tab);
    await wait(3500);
    out.phase1b = await visits("https://example.com/?mercury=1");
    // Phase 2: resumed tab records again.
    TabContextMenu.contextTab = tab;
    syncMenu();
    document.getElementById("mercury-pause-tab").dispatchEvent(new Event("command"));
    syncMenu();
    out.pausedAfterUnpause = checked();
    out.checkedAttrAfterUnpause = document.getElementById("mercury-pause-tab").hasAttribute("checked");
    await load("https://example.com/?mercury=2");
    out.phase2 = await visits("https://example.com/?mercury=2");
    // Phase 3: site pause blocks a different URL on the same host.
    TabContextMenu.contextTab = tab;
    syncMenu();
    document.getElementById("mercury-pause-site").dispatchEvent(new Event("command"));
    const sitesPref = Services.prefs.getStringPref("mercury.history.paused_sites", "");
    await load("https://example.com/?mercury=3");
    out.phase3 = await visits("https://example.com/?mercury=3");
    out.sitePausedIndicator = tab.hasAttribute("mercury-site-paused");
    out.sitePausedBorder = (() => { const bg = tab.querySelector(".tab-background"); const cs = bg ? getComputedStyle(bg) : null; return cs ? cs.borderStyle + " " + cs.borderColor : null; })();
    out.sitesPref = sitesPref;
    // Cleanup: unpause the site.
    document.getElementById("mercury-pause-site").dispatchEvent(new Event("command"));
    // Phase 4: hibernate a background tab.
    const t2 = g.addTab("https://example.org/", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    await wait(2500);
    g.selectedTab = tab;
    await wait(300);
    TabContextMenu.contextTab = t2;
    document.getElementById("mercury-hibernate-tab").dispatchEvent(new Event("command"));
    await wait(1500);
    out.hibernate = { pending: t2.hasAttribute("pending"),
                      hasBrowser: !!t2.linkedBrowser,
                      discarded: t2.linkedBrowser ? !!t2.linkedBrowser.isDiscarded : null };
    g.removeTab(t2);
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}







