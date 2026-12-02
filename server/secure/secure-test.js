// Secure data-exchange checks:  node server/secure/secure-test.js
// Uses fictional data and throw-away keys/certificate created just for this run.
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
process.env.LOG_FILE = path.join(__dirname, '..', '..', 'evidence', 'secure-test.log');
fs.writeFileSync(process.env.LOG_FILE, '');
const { genCert } = require('../../scripts/gen-cert');
const { createReceiver } = require('./receiver');
const { encrypt } = require('./crypto');
const { minimize, post, sendSecure } = require('./sender');
require('../logger').setSilent(true);

let certs;
try { certs = genCert(fs.mkdtempSync(path.join(os.tmpdir(), 'sec-'))); }
catch (e) { console.log(e.message); process.exit(2); }

const key = crypto.randomBytes(32), wrongKey = crypto.randomBytes(32);
const token = crypto.randomBytes(16).toString('hex');
const tls = { key: fs.readFileSync(certs.key), cert: fs.readFileSync(certs.cert) };
const { server, inbox } = createReceiver({ key, token, tls });

// A notice as the scheduler holds it. studentName is here ONLY to prove minimize() drops it.
const notice = () => ({ id: 1, correlationId: 'cid-demo-1', applicationId: 1, kind: 'status_update', studentName: 'Ana Sample', decision: 'approved' });
const flip = (b64) => { const b = Buffer.from(b64, 'base64'); b[0] ^= 1; return b.toString('base64'); };

server.listen(0, async () => {
  const url = `https://localhost:${server.address().port}/messages`;
  const ca = tls.cert;
  const send = (msg, tok = token) => post({ url, ca, token: tok, body: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  const fresh = () => encrypt(minimize(notice()), key, { cid: 'cid-demo-1' });

  const replayMsg = fresh();
  const cases = [ // [name, expected, run -> actual]
    ['HAPPY: valid encrypted message over HTTPS', 200, async () => (await send(fresh())).status],
    ['HAPPY: only minimized fields stored (no name, no decision)', 'ok', async () => {
      const text = JSON.stringify(inbox);
      return text.includes('Ana') || text.includes('approved') ? 'data leaked' : 'ok'; }],
    ['ADVERSE 1: missing API token', 401, async () => (await post({ url, ca, body: JSON.stringify(fresh()) })).status],
    ['ADVERSE 2: wrong API token', 401, async () => (await send(fresh(), 'wrong-token')).status],
    ['ADVERSE 3: altered ciphertext', 400, async () => { const m = fresh(); m.ct = flip(m.ct); return (await send(m)).status; }],
    ['ADVERSE 4: altered header (timestamp changed)', 400, async () => { const m = fresh(); m.header.ts += 1; return (await send(m)).status; }],
    ['ADVERSE 5: replayed message (same id twice) - 1st ok', 200, async () => (await send(replayMsg)).status],
    ['ADVERSE 5: replayed message - 2nd rejected', 409, async () => (await send(replayMsg)).status],
    ['ADVERSE 6: expired message (2 min old)', 400, async () => (await send(encrypt(minimize(notice()), key, { ts: Date.now() - 120000 }))).status],
    ['ADVERSE 7: encrypted with the wrong key', 400, async () => (await send(encrypt(minimize(notice()), wrongKey))).status],
    ['ADVERSE 8: oversized body (10 KB)', 413, async () => (await send('x'.repeat(10240))).status],
    ['ADVERSE 9: malformed JSON', 400, async () => (await send('{not json')).status],
    ['ADVERSE 10: client without the trusted certificate refuses to connect', 'TLS_ERROR', async () => {
      try { await sendSecure({ url, token, key, notice: notice() }); return 'connected'; } catch (e) { return 'TLS_ERROR'; } }],
    ['LOG CHECK: logs contain no key, token, name, or decision', 'clean', async () => {
      const text = fs.readFileSync(process.env.LOG_FILE, 'utf8');
      return [key.toString('base64'), token, 'Ana', 'approved'].some((s) => text.includes(s)) ? 'LEAK' : 'clean'; }],
  ];

  let pass = 0;
  for (const [name, expected, run] of cases) {
    const actual = await run();
    const ok = actual === expected; if (ok) pass += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (expected ${expected}, actual ${actual})`);
  }
  console.log(`\n${pass}/${cases.length} passed  -  ${new Date().toISOString()}  -  Node ${process.version}`);
  server.close(); fs.rmSync(path.dirname(certs.key), { recursive: true, force: true });
  process.exit(pass === cases.length ? 0 : 1);
});
