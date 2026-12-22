// Renders a Linux-font comparison sheet in the browser and screenshots it.
// Usage: node font-sheet-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2829);
const fontDir = 'C:\\Users\\souli\\AppData\\Local\\Temp\\opencode\\linux-fonts';
const outFile = 'E:\\mercury\\validation\\ui-prototype\\font-sheet.png';
const fonts = [
  ['Cantarell', 'Cantarell.ttf'],
  ['Ubuntu', 'Ubuntu.ttf'],
  ['Inter', 'Inter.ttf'],
  ['Noto Sans', 'NotoSans.ttf'],
];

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

function buildHtml() {
  let faces = '';
  let rows = '';
  fonts.forEach(([name, file], i) => {
    const path = require('path').join(fontDir, file);
    if (!fs.existsSync(path)) return;
    const b64 = fs.readFileSync(path).toString('base64');
    const fam = 'F' + i;
    faces += `@font-face{font-family:${fam};src:url(data:font/ttf;base64,${b64});}`;
    rows += `<div class="row"><span class="n">${i + 1}</span><span style="font-family:${fam}">New Tab &nbsp; How I make Windows look good &nbsp; (1)</span><span class="lbl">${name}</span></div>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    ${faces}
    body{margin:0;padding:14px 18px;background:#1e1e1e;color:#e6e4df;font:12px sans-serif;}
    h1{font:600 12px sans-serif;color:#8c8779;margin:0 0 12px;}
    .row{display:flex;align-items:baseline;gap:14px;height:34px;font-size:13px;}
    .n{color:#c9a86b;font:10px Consolas,monospace;width:10px;}
    .lbl{color:#8c8779;font:10px Consolas,monospace;}
  </style></head><body><h1>Linux UI fonts - pick a number</h1>${rows}</body></html>`;
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise(r => setTimeout(r, 2000));
  const html = buildHtml();
  const url = 'data:text/html;base64,' + Buffer.from(html).toString('base64');
  const open = await send('WebDriver:ExecuteScript', {
    script: `
      return (() => {
        try { if (SidebarController?.currentID) SidebarController.hide(); } catch (e) {}
        const tab = gBrowser.addTab(${JSON.stringify(url)}, {
          triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        });
        gBrowser.selectedTab = tab;
        return "opened " + tab.linkedBrowser.currentURI.scheme;
      })();
    `,
    args: [],
  });
  console.log('OPEN ' + String(open && open.value !== undefined ? open.value : open));
  await new Promise(r => setTimeout(r, 2500));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
