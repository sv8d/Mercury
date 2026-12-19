// Opens about:newtab and checks the MERCURY userContent overrides in the
// page's DOM. Usage: node newtab-probe.js <port>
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
  await new Promise((r) => setTimeout(r, 1500));
  const opened = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const tab = gBrowser.addTab("about:newtab", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
        gBrowser.selectedTab = tab;
        await new Promise((r) => setTimeout(r, 6000));
        return gBrowser.selectedBrowser.currentURI.spec;
      })();
    `,
    args: [],
  });
  console.log('OPENED ' + String(opened && opened.value !== undefined ? opened.value : opened));
  await send('Marionette:SetContext', { value: 'content' });
  const info = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        const doc = { href: document.location.href, ready: document.readyState, bodyKids: document.body ? document.body.children.length : -1, html: document.documentElement ? document.documentElement.innerHTML.length : -1 };
        const wordmark = document.querySelector(".logo-and-wordmark .wordmark");
        const logo = document.querySelector(".logo-and-wordmark .logo");
        const search = document.querySelector(".search-wrapper .search-handoff-button") || document.querySelector(".search-wrapper input");
        const cs = wordmark ? getComputedStyle(wordmark) : null;
        const before = wordmark ? getComputedStyle(wordmark, "::before") : null;
        const classes = [...document.querySelectorAll("body *")].map((e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.split(" ").slice(0, 2).join(".") : "")).slice(0, 80);
        return JSON.stringify({
          doc: doc, classes: classes,
          bodyBg: String(getComputedStyle(document.body).backgroundImage).slice(0, 90),
          stack: [100, 300, 900, 500].map((x, i) => [x, [300, 300, 300, 300][i]]).map(([x, y]) => ({ at: [x, y], els: document.elementsFromPoint(x, y).slice(0, 6).map((e) => ({ tag: e.tagName.toLowerCase(), id: e.id || null, cls: (typeof e.className === "string" ? e.className : "").slice(0, 30), bg: getComputedStyle(e).backgroundColor, bgi: String(getComputedStyle(e).backgroundImage).slice(0, 40) })) })),
          bodyBgColor: getComputedStyle(document.body).backgroundColor, hasWordmark: !!wordmark, hasLogo: !!logo, hasSearch: !!search,
          wordmarkBg: cs ? cs.backgroundImage : null,
          wordmarkFont: cs ? cs.fontFamily + " " + cs.fontSize : null,
          wordmarkColor: cs ? cs.color : null,
          beforeContent: before ? before.content : null,
          logoDisplay: logo ? getComputedStyle(logo).display : null,
          searchRadius: search ? getComputedStyle(search).borderRadius : null,
          searchBg: search ? getComputedStyle(search).backgroundColor : null
        }, null, 1);
      })();
    `,
    args: [],
  });
  console.log('NEWTAB ' + String(info && info.value !== undefined ? info.value : info));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}





