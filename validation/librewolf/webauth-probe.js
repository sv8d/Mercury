// Checks WebAuthn (FIDO2) API exposure and platform authenticator availability.
// Usage: node webauth-probe.js <port>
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
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'content' });
  await send('WebDriver:Navigate', { url: 'https://example.com/' });
  await sleep(3000);
  const res = await send('WebDriver:ExecuteScript', {
    script: `
      return (async () => {
        const out = { type: typeof PublicKeyCredential, secure: window.isSecureContext };
        try {
          out.platformUV = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        } catch (e) { out.platformUV = "err:" + e.name; }
        try {
          if (PublicKeyCredential.isConditionalMediationAvailable) {
            out.conditionalMediation = await PublicKeyCredential.isConditionalMediationAvailable();
          }
        } catch (e) { out.conditionalMediation = "err:" + e.name; }
        return JSON.stringify(out);
      })();
    `,
    args: [],
  });
  console.log(String(res && res.value !== undefined ? res.value : res));
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  socket.end();
  process.exit(0);
}
