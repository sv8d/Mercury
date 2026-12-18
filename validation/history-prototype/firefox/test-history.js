// MERCURY history-gate end-to-end test (Marionette, Firefox/Zen).
//
// Exercises, against the fixture server on 127.0.0.1:8791:
//   1. normal recording            -> visit recorded
//   2. per-tab pause               -> no visit, site data intact
//   3. resume                      -> visit recorded again
//   4. per-site pause              -> no visit (even with tab resumed)
//   5. site pause removed          -> recording resumes
//
// Requires: Zen running with --marionette and
// MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1, fixture server running.
//
// Usage: node test-history.js [port]
const net = require('net');

const PORT = Number(process.argv[2] || 2828);
const BASE = 'http://127.0.0.1:8791';
const ONE = BASE + '/one.html';
const TWO = BASE + '/two.html';

const socket = net.connect(PORT, '127.0.0.1');
let buffer = Buffer.alloc(0);
let nextId = 1;
const pending = new Map();
const results = [];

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
        finish(1);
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(label, condition, detail) {
  results.push({ label, pass: !!condition, detail });
  console.log((condition ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
}

async function chromeEval(script) {
  await send('Marionette:SetContext', { value: 'chrome' });
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  return typeof result === 'object' && result !== null && 'value' in result
    ? result.value
    : result;
}

async function contentEval(script) {
  await send('Marionette:SetContext', { value: 'content' });
  const result = await send('WebDriver:ExecuteScript', { script, args: [] });
  return typeof result === 'object' && result !== null && 'value' in result
    ? result.value
    : result;
}

async function navigate(url) {
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url });
  await sleep(1500);
}

// Visit count for a URL, polling briefly because Places writes asynchronously.
async function visitCount(url) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const count = await chromeEval(`
      return (async () => {
        const info = await PlacesUtils.history.fetch(${JSON.stringify(url)}, { includeVisits: true });
        return info && info.visits ? info.visits.length : 0;
      })();
    `);
    if (count > 0) return count;
    await sleep(500);
  }
  return 0;
}

async function setTabPaused(paused) {
  await chromeEval(`
    const tab = gBrowser.selectedTab;
    const browser = tab.linkedBrowser;
    if (${paused ? 'true' : 'false'}) {
      tab.setAttribute("mercury-history-paused", "true");
      browser.setAttribute("mercury-history-paused", "true");
    } else {
      tab.removeAttribute("mercury-history-paused");
      browser.removeAttribute("mercury-history-paused");
    }
    Services.prefs.setBoolPref("mercury.history.tab_paused", false);
    return "ok";
  `);
}

async function setSitePaused(domain, paused) {
  await chromeEval(`
    const pref = "mercury.history.paused_sites";
    let sites = Services.prefs.getStringPref(pref, "").split(",").map(s => s.trim()).filter(Boolean);
    const at = sites.indexOf(${JSON.stringify(domain)});
    if (${paused ? 'true' : 'false'} && at < 0) sites.push(${JSON.stringify(domain)});
    if (!${paused ? 'true' : 'false'} && at >= 0) sites.splice(at, 1);
    Services.prefs.setStringPref(pref, sites.join(","));
    return Services.prefs.getStringPref(pref, "");
  `);
}

async function fixtureState() {
  return contentEval(`
    return {
      cookie: document.cookie,
      local: localStorage.getItem("mercury_fixture_local"),
      state: document.getElementById("state")?.textContent || ""
    };
  `);
}

async function run() {
  await send('WebDriver:NewSession', { capabilities: {} });

  // Clean slate.
  await chromeEval(`
    Services.prefs.setStringPref("mercury.history.paused_sites", "");
    Services.prefs.setBoolPref("mercury.history.pause_all", false);
    Services.prefs.setBoolPref("mercury.history.tab_paused", false);
    return PlacesUtils.history.remove([${JSON.stringify(ONE)}, ${JSON.stringify(TWO)}]);
  `);
  await setTabPaused(false);
  await sleep(500);

  // 1. Normal recording.
  await navigate(ONE);
  const oneAfterFirst = await visitCount(ONE);
  check('records visit when not paused', oneAfterFirst === 1, 'visits(one)=' + oneAfterFirst);

  // 2. Per-tab pause: no visit, site data intact.
  await setTabPaused(true);
  await navigate(TWO);
  await sleep(1000);
  const twoWhileTabPaused = await visitCount(TWO);
  check('excludes visit while tab paused', twoWhileTabPaused === 0, 'visits(two)=' + twoWhileTabPaused);
  const stateWhilePaused = await fixtureState();
  check(
    'site data intact while tab paused',
    String(stateWhilePaused.cookie).includes('mercury_fixture=two') &&
      stateWhilePaused.local === 'two' &&
      String(stateWhilePaused.state).includes('idb=one'),
    JSON.stringify(stateWhilePaused)
  );

  // 3. Resume: recording works again.
  await setTabPaused(false);
  await navigate(ONE);
  const oneAfterResume = await visitCount(ONE);
  check('records again after tab resume', oneAfterResume === 2, 'visits(one)=' + oneAfterResume);

  // 4. Per-site pause wins even with the tab resumed (precedence).
  await setSitePaused('127.0.0.1', true);
  await navigate(TWO);
  await sleep(1000);
  const twoWhileSitePaused = await visitCount(TWO);
  check('excludes visit while site paused', twoWhileSitePaused === 0, 'visits(two)=' + twoWhileSitePaused);

  // 5. Removing the site pause restores recording.
  await setSitePaused('127.0.0.1', false);
  await navigate(TWO);
  const twoAfterSiteResume = await visitCount(TWO);
  check('records again after site resume', twoAfterSiteResume === 1, 'visits(two)=' + twoAfterSiteResume);

  const failed = results.filter((r) => !r.pass);
  console.log(failed.length === 0 ? 'ALL_PASS' : 'FAILURES=' + failed.length);
  finish(failed.length === 0 ? 0 : 1);
}

function finish(code) {
  send('Marionette:Quit', { flags: ['eForceQuit'] })
    .catch(() => {})
    .finally(() => {
      socket.end();
      process.exit(code);
    });
}
