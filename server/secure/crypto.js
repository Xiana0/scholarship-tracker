// Authenticated encryption with AES-256-GCM using Node's built-in, well-tested crypto module.
// We do NOT invent our own algorithm. GCM gives confidentiality AND tamper detection.
// The message header (id, timestamp, correlation id) is bound to the ciphertext as
// "additional authenticated data" (AAD): change any header field and decryption fails.
const crypto = require('crypto');
const ALG = 'aes-256-gcm';

function parseKey(b64) {
  const key = Buffer.from(b64 || '', 'base64');
  if (key.length !== 32) throw new Error('MSG_KEY must be 32 random bytes encoded as base64');
  return key;
}

function encrypt(payload, key, { cid, id = crypto.randomUUID(), ts = Date.now() } = {}) {
  const header = { v: 1, id, ts, cid };
  const iv = crypto.randomBytes(12); // fresh random nonce for every message
  const cipher = crypto.createCipheriv(ALG, key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify(header)));
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return { header, iv: iv.toString('base64'), ct: ct.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

// Throws if the message was altered, uses a different key, or is malformed.
function decrypt(msg, key) {
  const iv = Buffer.from(msg.iv, 'base64');
  const tag = Buffer.from(msg.tag, 'base64');
  if (iv.length !== 12 || tag.length !== 16) throw new Error('bad iv or tag length'); // refuse truncated tags
  const decipher = crypto.createDecipheriv(ALG, key, iv);
  decipher.setAAD(Buffer.from(JSON.stringify(msg.header)));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(Buffer.from(msg.ct, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

// Constant-time comparison for shared tokens.
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
module.exports = { parseKey, encrypt, decrypt, safeEqual };
