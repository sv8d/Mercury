// Stress-tests a full tab strip: 30 tabs, scroll to both ends, report
// per-tab visibility and screenshots. Usage: node overflow-probe.js <port>
const net = require('net');
const fs = require('fs');

const port = Number(process.argv[2] || 2828);
const outDir = process.argv[3] || 'E:\\mercury\\validation\\ui-prototype';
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

async function shot(name) {
  const s = await send('WebDriver:TakeScreenshot', { hash: false, full: false, scroll: false });
  const base64 = typeof s === 'string' ? s : s.value;
  fs.writeFileSync(outDir + '\\' + name, Buffer.from(base64, 'base64'));
  console.log('SAVED ' + name);
}

const dump = `
  return (async () => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const ab = document.querySelector("#tabbrowser-arrowscrollbox");
    const sb = ab?.shadowRoot?.querySelector('[part~="scrollbox"]');
    const per = document.querySelector("#tabbrowser-arrowscrollbox-periphery");
    const perCS = per ? getComputedStyle(per) : null;
    const tabs = [...document.querySelectorAll(".tabbrowser-tab")].map((t) => ({
      label: t.textContent.trim().slice(0, 10), rect: rect(t),
      hidden: t.hidden, closing: t.hasAttribute("closing")
    }));
    const widthCount = {};
    for (const t of tabs) widthCount[t.rect[2]] = (widthCount[t.rect[2]] || 0) + 1;
    return JSON.stringify({
      scroll: sb ? { left: Math.round(sb.scrollLeft), max: sb.scrollWidth - sb.clientWidth,
                     sw: sb.scrollWidth, cw: sb.clientWidth, top: sb.scrollTop } : null,
      periphery: per ? { rect: rect(per), display: perCS.display, position: perCS.position,
                         right: perCS.right, insetInlineEnd: perCS.insetInlineEnd,
                         parent: per.parentElement ? per.parentElement.tagName.toLowerCase() + "." + (per.parentElement.getAttribute("class") || "").slice(0, 30) : null } : null,
      tabs: tabs.map((t) => t.rect),
      labels: tabs.map((t) => t.label),
      widthCount: widthCount,
      firstTab: tabs[0]?.rect, lastTab: tabs[tabs.length - 1]?.rect
    }, null, 1);
  })();
`;

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  await new Promise((r) => setTimeout(r, 1200));
  const setup = await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      while (g.tabs.length > 1) g.removeTab(g.tabs[g.tabs.length - 1]);
      while (g.tabs.length < 30) g.addTab("https://example.com/", opts);
      g.selectedTab = g.tabs[0];
      await new Promise((r) => setTimeout(r, 800));
      const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
      if (sb) sb.scrollLeft = 0;
      await new Promise((r) => setTimeout(r, 300));
      return "ok tabs=" + g.tabs.length;
    })();
  `);
  console.log('SETUP ' + String(setup));
  console.log('AT START ' + String(await exec(dump)));
  await shot('capture-overflow-start.png');
  // Scroll to the far end.
  await exec(`
    return (async () => {
      const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
      if (sb) sb.scrollLeft = sb.scrollWidth;
      await new Promise((r) => setTimeout(r, 300));
      return sb ? Math.round(sb.scrollLeft) : "none";
    })();
  `);
  console.log('AT END ' + String(await exec(dump)));
  await shot('capture-overflow-end.png');
  // Select the last tab: does the strip scroll it into view?
  const sel = await exec(`
    return (async () => {
      const g = window.gBrowser;
      g.selectedTab = g.tabs[g.tabs.length - 1];
      await new Promise((r) => setTimeout(r, 600));
      const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
      return JSON.stringify({ scrollLeft: sb ? Math.round(sb.scrollLeft) : null });
    })();
  `);
  console.log('AFTER SELECT LAST ' + String(sel));
  // Interactions while full: open, switch, close.
  const inter = await exec(`
    return (async () => {
      const g = window.gBrowser;
      const opts = { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() };
      const sb = document.querySelector('#tabbrowser-arrowscrollbox')?.shadowRoot?.querySelector('[part~="scrollbox"]');
      const rect = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
      const out = {};
      const before = g.tabs.length;
      const nt = g.addTab("https://example.org/", opts);
      await new Promise((r) => setTimeout(r, 700));
      out.open = { before: before, after: g.tabs.length, newTabRect: rect(nt),
                   newTabIndex: nt.index, selectedIndex: g.selectedTab ? g.selectedTab.index : null,
                   selectedRect: g.selectedTab ? rect(g.selectedTab) : null,
                   newTabVisible: nt.getBoundingClientRect().right > 0 && nt.getBoundingClientRect().left < window.innerWidth,
                   scrollLeft: sb ? Math.round(sb.scrollLeft) : null };
      const mid = g.tabs[10];
      g.selectedTab = mid;
      await new Promise((r) => setTimeout(r, 700));
      out.selectMid = { rect: rect(mid), scrollLeft: sb ? Math.round(sb.scrollLeft) : null,
                        visible: mid.getBoundingClientRect().left >= 0 && mid.getBoundingClientRect().right <= (sb ? sb.clientWidth : window.innerWidth) };
      // Direct diagnostics: why didn't it scroll?
      const strip = document.querySelector("#tabbrowser-arrowscrollbox");
      const beforeScroll = sb ? Math.round(sb.scrollLeft) : null;
      const canScroll = strip && strip._canScrollToElement ? strip._canScrollToElement(mid) : "no-method";
      if (strip && strip.ensureElementIsVisible) strip.ensureElementIsVisible(mid, true);
      await new Promise((r) => setTimeout(r, 500));
      out.ensureVisible = { overflowing: strip ? strip.overflowing : null,
                            hasAttr: strip ? strip.hasAttribute("overflowing") : null,
                            canScroll: canScroll, before: beforeScroll,
                            after: sb ? Math.round(sb.scrollLeft) : null };
      mid.scrollIntoView({ block: "nearest" });
      await new Promise((r) => setTimeout(r, 400));
      out.scrollIntoViewDirect = { after: sb ? Math.round(sb.scrollLeft) : null };
      const closing = mid;
      g.removeTab(closing);
      await new Promise((r) => setTimeout(r, 40));
      out.closingEarly = { rect: rect(closing), closing: closing.hasAttribute("closing"),
                           widths: [...g.tabs].map((t) => Math.round(t.getBoundingClientRect().width)).filter((w) => w === 0).length };
      await new Promise((r) => setTimeout(r, 900));
      out.afterClose = { tabs: g.tabs.length, zeroWidth: [...g.tabs].filter((t) => t.getBoundingClientRect().width === 0 && !t.hidden).length,
                         scrollLeft: sb ? Math.round(sb.scrollLeft) : null };
      return JSON.stringify(out, null, 1);
    })();
  `);
  console.log('INTERACTIONS ' + String(inter));
  await shot('capture-overflow-after.png');
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
