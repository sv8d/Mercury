// Decodes a Firefox sessionstore .jsonlz4 file and summarizes its tabs.
// Usage: node decode-session.js <file> [file...]
const fs = require('fs');

function decompressBlock(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    let token = buf[i++];
    let litLen = token >> 4;
    if (litLen === 15) {
      let b;
      do {
        b = buf[i++];
        litLen += b;
      } while (b === 255);
    }
    for (let j = 0; j < litLen; j++) out.push(buf[i++]);
    if (i >= buf.length) break;
    const offLo = buf[i++];
    const offHi = buf[i++];
    let offset = offLo | (offHi << 8);
    if (offset === 0) throw new Error('bad offset');
    let matchLen = token & 0xf;
    if (matchLen === 15) {
      let b;
      do {
        b = buf[i++];
        matchLen += b;
      } while (b === 255);
    }
    matchLen += 4;
    let pos = out.length - offset;
    for (let j = 0; j < matchLen; j++) out.push(out[pos++]);
  }
  return Buffer.from(out);
}

function decodeSessionFile(path) {
  const buf = fs.readFileSync(path);
  const magic = buf.subarray(0, 8).toString('latin1');
  if (!magic.startsWith('mozLz40')) throw new Error(path + ': bad magic ' + JSON.stringify(magic));
  // mozLz40: 8-byte magic, uint32 uncompressed size, one LZ4 block.
  const expected = buf.readUInt32LE(8);
  const data = decompressBlock(buf.subarray(12));
  if (data.length !== expected) {
    console.error('WARN ' + path + ': decoded ' + data.length + ' bytes, header says ' + expected);
  }
  return JSON.parse(data.toString('utf8'));
}

for (const path of process.argv.slice(2)) {
  try {
    const data = decodeSessionFile(path);
    const wins = data.windows || [];
    let totalTabs = 0;
    console.log('=== ' + path + ' windows=' + wins.length);
    wins.forEach((w, wi) => {
      const tabs = w.tabs || [];
      totalTabs += tabs.length;
      tabs.forEach((t, ti) => {
        const entries = t.entries || [];
        const cur = entries[t.index - 1] || entries[entries.length - 1] || {};
        const ext = t.extData ? Object.keys(t.extData).join(',') : '';
        console.log(
          '  w' + wi + ' t' + ti + ': ' + (cur.title || '(no title)').slice(0, 50) +
          ' | ' + (cur.url || t.url || '?').slice(0, 70) +
          (t.pinned ? ' | PINNED' : '') +
          (ext ? ' | extData:' + ext.slice(0, 80) : '')
        );
      });
    });
    console.log('  TOTAL TABS: ' + totalTabs);
  } catch (e) {
    console.log('=== ' + path + ' FAILED: ' + e.message);
  }
}
