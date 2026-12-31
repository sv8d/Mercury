// Full WebAuthn round-trip on localhost: create() then get() with the
// created credential. Both should trigger Windows Hello prompts.
// Usage: node webauth-get-probe.js <port>
const net = require('net');
const http = require('http');

const port = Number(process.argv[2] || 2829);
const HTTP_PORT = 8772;

const page = `<!doctype html>
<html><head><meta charset="utf-8"><title>WebAuthn round-trip</title></head>
<body style="font-family:sans-serif;background:#efece3;color:#141414;padding:24px">
<h1 id="status">starting...</h1>
<pre id="detail"></pre>
<script>
const status = document.getElementById('status');
const detail = document.getElementById('detail');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
(async () => {
  try {
    status.textContent = 'CREATE calling...';
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'MERCURY Test', id: 'localhost' },
        user: { id: userId, name: 'mercury-test', displayName: 'MERCURY Test' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          requireUserVerification: true,
          residentKey: 'preferred',
        },
        extensions: {
          credProps: true,
          largeBlob: { support: 'required' },
        },
        timeout: 300000,
      },
    });
    detail.textContent = 'created id=' + b64(cred.rawId);
    status.textContent = 'GET calling...';
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: 'localhost',
        allowCredentials: [{
          type: 'public-key',
          id: cred.rawId,
          transports: ['internal'],
        }],
        userVerification: 'required',
        extensions: {
          largeBlob: { include: true },
        },
        timeout: 300000,
      },
    });
    status.textContent = 'GET OK';
    detail.textContent += '\\nassertion id=' + b64(assertion.rawId) +
      ' userHandle=' + (assertion.response.userHandle ? b64(assertion.response.userHandle) : 'none');
  } catch (e) {
    status.textContent = 'ERROR ' + e.name;
    detail.textContent += '\\n' + e.message;
  }
})();
</script>
</body></html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(page);
});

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

async function run() {
  await new Promise(r => server.listen(HTTP_PORT, '127.0.0.1', r));
  console.log('serving on http://localhost:' + HTTP_PORT);
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url: 'http://localhost:' + HTTP_PORT + '/' });
  console.log('round-trip started, expect TWO Windows Hello prompts (create, then get). Waiting up to 240s...');
  let last = '';
  const deadline = Date.now() + 240000;
  let final = '';
  while (Date.now() < deadline) {
    try {
      const res = await send('WebDriver:ExecuteScript', {
        script: `return document.getElementById('status')?.textContent + ' | ' + (document.getElementById('detail')?.textContent || '');`,
        args: [],
      });
      const text = String(res && res.value !== undefined ? res.value : res);
      if (text !== last) {
        console.log('PAGE: ' + text);
        last = text;
      }
      if (text.startsWith('GET OK') || text.startsWith('ERROR')) {
        final = text;
        break;
      }
    } catch (e) {
      console.log('poll err: ' + e.message);
    }
    await sleep(5000);
  }
  console.log('RESULT: ' + (final || 'TIMEOUT last=' + last));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  server.close();
  socket.end();
  process.exit(final ? 0 : 2);
}
