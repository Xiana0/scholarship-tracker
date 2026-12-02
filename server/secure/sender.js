const https = require('https');
const { encrypt } = require('./crypto');

// Data minimization: the receiver only needs these fields.
// The student's name, the scholarship, document names and any decision are NOT sent.
const minimize = (n) => ({ kind: 'notice', noticeKind: n.kind, applicationId: n.applicationId });

// Low-level POST. `ca` pins the receiver's certificate, so a self-signed test cert is trusted
// only because we chose to trust it (we never switch certificate checking off).
function post({ url, ca, token, body }) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['x-api-token'] = token;
    const req = https.request(url, { method: 'POST', ca, headers, timeout: 5000 }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve({ status: res.statusCode, json: d ? JSON.parse(d) : {} }); } catch { resolve({ status: res.statusCode, json: {} }); } });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end(body);
  });
}

function sendSecure({ url, ca, token, key, notice }) {
  const msg = encrypt(minimize(notice), key, { cid: notice.correlationId });
  return post({ url, ca, token, body: JSON.stringify(msg) });
}
module.exports = { minimize, post, sendSecure };
