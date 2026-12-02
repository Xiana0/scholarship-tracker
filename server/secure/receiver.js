// Notification receiver: accepts encrypted notice messages over HTTPS.
// Check order: size -> API token -> JSON shape -> decrypt (authenticity) -> freshness -> replay -> payload shape.
const https = require('https');
const { decrypt, safeEqual } = require('./crypto');
const { log } = require('../logger');

function createReceiver({ key, token, tls, maxAgeMs = 60 * 1000, maxBytes = 4096 }) {
  const seen = new Map(); // messageId -> time first seen (replay protection)
  const inbox = [];       // accepted, minimized records
  const reply = (res, code, errCode, message) => {
    res.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' });
    res.end(JSON.stringify(errCode ? { error: { code: errCode, message } } : { ok: true }));
  };
  const reject = (res, code, errCode, reason, extra = {}) => {
    log('secure_message_rejected', { reason, ...extra }); // detail only in the protected log
    reply(res, code, errCode, 'Message rejected.');
  };

  const server = https.createServer(tls, (req, res) => {
    if (req.method !== 'POST' || req.url !== '/messages') return reply(res, 404, 'NOT_FOUND', 'Route not found.');
    if (!safeEqual(req.headers['x-api-token'] || '', token)) return reject(res, 401, 'AUTH_REQUIRED', 'missing or wrong api token');

    const chunks = []; let total = 0; let done = false;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { if (!done) { done = true; reject(res, 413, 'TOO_LARGE', 'body too large'); } }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      let msg;
      try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reject(res, 400, 'BAD_REQUEST', 'malformed json'); }
      if (!msg || typeof msg !== 'object' || !msg.header || typeof msg.header.id !== 'string' || typeof msg.header.ts !== 'number'
          || typeof msg.iv !== 'string' || typeof msg.ct !== 'string' || typeof msg.tag !== 'string') {
        return reject(res, 400, 'BAD_REQUEST', 'missing message fields');
      }
      const ctx = { messageId: msg.header.id, correlationId: msg.header.cid };

      let payload;
      try { payload = decrypt(msg, key); } // fails if altered, wrong key, or header changed
      catch { return reject(res, 400, 'REJECTED', 'authentication failed (altered message or wrong key)', ctx); }

      const age = Date.now() - msg.header.ts;
      if (age > maxAgeMs || age < -maxAgeMs) return reject(res, 400, 'EXPIRED', 'timestamp outside allowed window', ctx);

      for (const [id, t] of seen) if (Date.now() - t > 2 * maxAgeMs) seen.delete(id); // forget old ids
      if (seen.has(msg.header.id)) return reject(res, 409, 'REPLAY', 'message id already used', ctx);
      seen.set(msg.header.id, Date.now());

      if (!payload || payload.kind !== 'notice' || typeof payload.noticeKind !== 'string' || !Number.isInteger(payload.applicationId)) {
        return reject(res, 400, 'BAD_REQUEST', 'payload shape invalid', ctx);
      }
      inbox.push({ applicationId: payload.applicationId, noticeKind: payload.noticeKind, receivedAt: Date.now() });
      log('secure_message_accepted', ctx); // no payload, key or token is ever logged
      reply(res, 200);
    });
  });
  return { server, inbox, seen };
}
module.exports = { createReceiver };
