// Toggles a Zen folder and a tab group collapsed state and dumps visibility.
// Usage: node collapse-probe.js <port>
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
    const g = window.gBrowser;
    const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const state = (label) => {
      const folders = [...document.querySelectorAll("zen-folder")];
      const groups = [...document.querySelectorAll("tab-group")];
      const pack = (cont) => {
        if (!cont) return null;
        const cs = getComputedStyle(cont);
        const r = cont.getBoundingClientRect();
        const visibleTabs = [...cont.querySelectorAll(".tabbrowser-tab")].filter((t) => {
          const tr = t.getBoundingClientRect();
          return tr.height > 0 && tr.width > 0;
        }).length;
        return { display: cs.display, hidden: cont.hasAttribute("hidden"),
                 rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
                 tabs: cont.querySelectorAll(".tabbrowser-tab").length,
                 visibleTabs: visibleTabs };
      };
      return {
        label: label,
        folderCollapsed: folders.map((f) => f.hasAttribute("collapsed")),
        folderContainerHidden: folders.map((f) => f.groupContainer?.hasAttribute("hidden")),
        folderVisibleTabs: folders.map((f) => [...f.querySelectorAll(".tabbrowser-tab")].filter((t) => {
          const r = t.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }).length),
        groupCollapsed: groups.map((gr) => gr.hasAttribute("collapsed")),
        groupVisibleTabs: groups.map((gr) => [...gr.querySelectorAll(".tabbrowser-tab")].filter((t) => {
          const r = t.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }).length)
      };
    };
    const out = [];
    const f1 = g.addTab("https://example.com/", opts);
    const f2 = g.addTab("https://example.org/", opts);
    const folder = window.gZenFolders.createFolder([f1, f2], { label: "Coll" });
    await wait(600);
    out.push(state("folder expanded"));
    // Simulate the user clicking the folder label.
    const folderLabel = folder.querySelector(".tab-group-label-container");
    folderLabel.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    folderLabel.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
    folderLabel.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    await wait(600);
    out.push(state("folder after label click"));
    folder.collapsed = true;
    await wait(600);
    out.push(state("folder collapsed"));
    folder.collapsed = false;
    await wait(600);
    out.push(state("folder re-expanded"));
    const t1 = g.addTab("https://example.net/", opts);
    const t2 = g.addTab("https://www.mozilla.org/", opts);
    const grp = g.addTabGroup([t1, t2], { label: "Grp", color: "blue", insertBefore: g.tabs[g.tabs.length - 1] });
    await wait(600);
    out.push(state("group expanded"));
    grp.collapsed = true;
    await wait(600);
    out.push(state("group collapsed"));
    grp.collapsed = false;
    await wait(600);
    out.push(state("group re-expanded"));
    return JSON.stringify(out, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  console.log(String(result && result.value !== undefined ? result.value : result));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
