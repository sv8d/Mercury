// Opens the app menu and dumps the elements carrying backgrounds/gradients.
// Usage: node appmenu-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2829);
const outFile = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype\\capture-librewolf-appmenu.png';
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
  const opened = await exec(`
    return (async () => {
      const btn = document.getElementById("PanelUI-menu-button");
      if (btn) btn.click();
      await new Promise((r) => setTimeout(r, 900));
      const popup = document.getElementById("appMenu-popup") || document.querySelector("panel#appMenu-popup") || document.getElementById("PanelUI-menu-button")?.querySelector("panel");
      return popup ? "popup=" + popup.id + " open=" + popup.hasAttribute("panelopen") + " state=" + popup.state : "no-popup";
    })();
  `);
  console.log('OPEN ' + String(opened));
  const dumped = await exec(`
    return (() => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      };
      const roots = [...document.querySelectorAll("#appMenu-popup *, #PanelUI-menu-button panel *")];
      const seen = new Set();
      const items = [];
      for (const el of roots) {
        const cs = getComputedStyle(el);
        const bg = cs.backgroundColor;
        const bgi = String(cs.backgroundImage);
        const bt = cs.borderTopColor, bb = cs.borderBottomColor;
        const hasBorder = (cs.borderTopWidth !== "0px" && bt !== "rgba(0, 0, 0, 0)") ||
                          (cs.borderBottomWidth !== "0px" && bb !== "rgba(0, 0, 0, 0)");
        const before = getComputedStyle(el, "::before");
        const hasBefore = before.backgroundImage !== "none" || (before.backgroundColor !== "rgba(0, 0, 0, 0)" && before.content !== "none");
        const hasBg = (bg && bg !== "rgba(0, 0, 0, 0)") || (bgi && bgi !== "none") || hasBorder || hasBefore;
        if (!hasBg) continue;
        const key = (el.id || "") + "|" + (el.getAttribute("class") || "");
        if (seen.has(key)) continue;
        seen.add(key);
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        items.push({ tag: el.tagName.toLowerCase(), id: el.id || null,
          cls: (el.getAttribute("class") || "").slice(0, 45), rect: rect(el),
          bg: bg, bgImage: bgi.slice(0, 70),
          borderTop: cs.borderTopWidth + " " + bt,
          borderBottom: cs.borderBottomWidth + " " + bb,
          beforeBg: hasBefore ? (before.backgroundColor + " / " + String(before.backgroundImage).slice(0, 50)) : null });
        if (items.length > 30) break;
      }
      const promo = document.getElementById("appMenu-fxa-sign-in-promo");
      if (promo) {
        for (const which of ["::before", "::after"]) {
          const ps = getComputedStyle(promo, which);
          items.push({ tag: "promo" + which, id: null, cls: "",
            rect: null, bg: ps.backgroundColor, bgImage: String(ps.backgroundImage).slice(0, 80),
            borderTop: ps.borderTopWidth + " " + ps.borderTopColor,
            borderBottom: ps.borderBottomWidth + " " + ps.borderBottomColor,
            beforeBg: ps.content + " h=" + ps.height });
        }
        let sib = promo.nextElementSibling;
        for (let i = 0; i < 3 && sib; i++) {
          const cs2 = getComputedStyle(sib);
          items.push({ tag: sib.tagName.toLowerCase(), id: sib.id || null,
            cls: (sib.getAttribute("class") || "").slice(0, 40), rect: rect(sib),
            bg: cs2.backgroundColor, bgImage: String(cs2.backgroundImage).slice(0, 80),
            borderTop: cs2.borderTopWidth + " " + cs2.borderTopColor,
            borderBottom: cs2.borderBottomWidth + " " + cs2.borderBottomColor,
            beforeBg: null });
          sib = sib.nextElementSibling;
        }
      }
      return JSON.stringify(items, null, 1);
    })();
  `);
  console.log('DUMP ' + String(dumped));
  const shot = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof shot === 'string' ? shot : shot.value;
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + outFile);
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}


