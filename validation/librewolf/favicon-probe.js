// Favicon variant setting: native strip swap, ink/paper follow, window value
// for the Sidebery fork, and the Logo cycle button.
// Usage: node favicon-probe.js <port>
const net = require('net');
const fs = require('fs');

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

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function shot(file) {
  const res = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof res === 'string' ? res : res.value;
  fs.writeFileSync(file, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + file);
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await sleep(6000);
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const out = [];
        const principal = Services.scriptSecurityManager.getSystemPrincipal();
        const WIN_KEY = "extension:{3c078156-979c-498b-8990-85f7987dd929}:mercuryFaviconVariant";
        const favImgFor = (tab) => tab.querySelector(".tab-icon-image");
        out.push("logo button=" + !!document.getElementById("mercury-favicon-button"));
        out.push("pref0=" + Services.prefs.getStringPref("mercury.favicon.variant", "?"));
        out.push("mode0=" + document.documentElement.getAttribute("mercury-mode"));

        const tab = gBrowser.addTab("about:newtab", { triggeringPrincipal: principal });
        gBrowser.selectedTab = tab;
        await sleep(3000);
        let img = favImgFor(tab);
        out.push("paper img attr=" + img?.getAttribute("data-mercury-favicon") + " srcHead=" + (img?.getAttribute("src") || "").slice(0, 40));
        const paperSrc = img?.getAttribute("src");

        // Toggle to ink: auto variant must follow.
        document.getElementById("mercury-ink-button").doCommand();
        await sleep(1200);
        img = favImgFor(tab);
        out.push("mode1=" + document.documentElement.getAttribute("mercury-mode"));
        out.push("ink img attr=" + img?.getAttribute("data-mercury-favicon") + " changed=" + (img?.getAttribute("src") !== paperSrc));
        out.push("win value=" + SessionStore.getCustomWindowValue(window, WIN_KEY));

        // Cycle Logo button: auto -> paper (fixed even in ink mode).
        document.getElementById("mercury-favicon-button").doCommand();
        await sleep(800);
        img = favImgFor(tab);
        out.push("prefAfterCycle=" + Services.prefs.getStringPref("mercury.favicon.variant", "?"));
        out.push("fixed img attr=" + img?.getAttribute("data-mercury-favicon") + " isPaperSrc=" + (img?.getAttribute("src") === paperSrc));

        // Cycle to ink, then roman (leave roman for the screenshot).
        document.getElementById("mercury-favicon-button").doCommand();
        document.getElementById("mercury-favicon-button").doCommand();
        await sleep(800);
        img = favImgFor(tab);
        out.push("prefRoman=" + Services.prefs.getStringPref("mercury.favicon.variant", "?"));
        out.push("roman img attr=" + img?.getAttribute("data-mercury-favicon"));

        window.__favTab = tab;
        return out.join("\\n");
      })();
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  await sleep(1500);
  await shot('E:\\mercury\\validation\\ui-prototype\\capture-favicon-roman.png');
  // Restore auto + paper mode for the user, then remove the probe tab.
  await send('WebDriver:ExecuteScript', {
    script: `
      Services.prefs.setStringPref("mercury.favicon.variant", "auto");
      const inkBtn = document.getElementById("mercury-ink-button");
      if (document.documentElement.getAttribute("mercury-mode") === "ink") inkBtn.doCommand();
      if (window.__favTab) gBrowser.removeTab(window.__favTab);
      return "restored auto/paper";
    `,
    args: [],
  });
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
