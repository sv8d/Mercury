// Creates a tab group, toggles it, dumps geometry and screenshots.
// Usage: node tabgroup-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2829);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-librewolf-tabgroup.png';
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

async function exec(script) {
  const r = await send('WebDriver:ExecuteScript', { script, args: [] });
  return r && r.value !== undefined ? r.value : r;
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1500));
  const setup = await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      const a = g.addTab("https://example.com/", opts);
      const b = g.addTab("https://example.org/", opts);
      const c = g.addTab("https://example.net/", opts);
      const grp = g.addTabGroup([a, b], { label: "Group 1", color: "blue", insertBefore: g.tabs[g.tabs.length - 1] });
      g.selectedTab = g.tabs[0];
      await new Promise((r) => setTimeout(r, 800));
      return "ok tabs=" + g.tabs.length;
    })();
  `);
  console.log('SETUP ' + String(setup));
  const state = (label) => `
    return (async () => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      };
      const grp = document.querySelector("tab-group");
      const cont = grp ? grp.querySelector(".tab-group-container") : null;
      return JSON.stringify({
        label: ${JSON.stringify(label)},
        collapsed: grp ? grp.hasAttribute("collapsed") : null,
        labelRect: grp ? rect(grp.querySelector(".tab-group-label-container")) : null,
        tabs: [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
          rect: rect(t), grp: !!t.closest("tab-group")
        }))
      }, null, 1);
    })();
  `;
  console.log(String(await exec(state('expanded'))));
  await exec(`
    return (async () => {
      const grp = document.querySelector("tab-group");
      if (grp) grp.collapsed = true;
      await new Promise((r) => setTimeout(r, 700));
      return "collapsed";
    })();
  `);
  console.log(String(await exec(state('collapsed'))));
  await exec(`
    return (async () => {
      const grp = document.querySelector("tab-group");
      if (grp) grp.collapsed = false;
      await new Promise((r) => setTimeout(r, 700));
      return "expanded";
    })();
  `);
  console.log(String(await exec(state('re-expanded'))));
  const hib = await exec(`
    return (async () => {
      const grp = document.querySelector("tab-group");
      const member = grp ? grp.querySelector(".tabbrowser-tab") : null;
      if (!member) return "no-member";
      TabContextMenu.contextTab = member;
      document.getElementById("tabContextMenu").dispatchEvent(new Event("popupshowing"));
      const item = document.getElementById("mercury-hibernate-group");
      if (!item) return "no-item";
      const visible = !item.hidden;
      item.dispatchEvent(new Event("command"));
      await new Promise((r) => setTimeout(r, 2000));
      const pending = [...grp.querySelectorAll(".tabbrowser-tab")].map((t) => t.hasAttribute("pending"));
      return JSON.stringify({ itemVisible: visible, groupTabsPending: pending });
    })();
  `);
  console.log('HIBERNATE-GROUP ' + String(hib));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
