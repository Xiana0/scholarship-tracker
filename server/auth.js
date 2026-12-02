// Login support: password hashing, signed session tokens, and a simple lock after repeated wrong passwords.
// Only Node's built-in crypto is used (scrypt for passwords, HMAC-SHA256 for tokens): no custom algorithms.
const crypto = require('crypto');
const cfg = require('./config');

// ---- passwords -----------------------------------------------------------------------------------------------
const SCRYPT = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, KEYLEN, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('hex')}$${key.toString('hex')}`;
}
function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[2], 'hex'), expected = Buffer.from(parts[3], 'hex');
  const key = crypto.scryptSync(password, salt, expected.length, { ...SCRYPT, N: Number(parts[1]) });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}
// Used when the username does not exist, so "unknown user" takes as long as "wrong password".
const DUMMY_HASH = hashPassword('not-a-real-password');
const burnTime = (password) => { verifyPassword(password, DUMMY_HASH); };

// Minimum rules for a new password (used by create-user and the demo seed).
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password must be 128 characters or fewer.';
  return null;
}

// ---- session tokens -------------------------------------------------------------------------------------------
// token = base64url(payload) + "." + base64url(HMAC-SHA256(payload)). The payload holds user id, expiry and token version.
if (cfg.AUTH_SECRET && cfg.AUTH_SECRET.length < 32) throw new Error('AUTH_SECRET must be at least 32 characters. Run: node scripts/gen-secrets.js');
const ephemeralSecret = !cfg.AUTH_SECRET; // no secret configured: use a random one that lasts until restart
const SECRET = cfg.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const mac = (data) => crypto.createHmac('sha256', SECRET).update(data).digest();

function signToken(user, now = Date.now(), ttl = cfg.TOKEN_TTL_MS) {
  const payload = b64(JSON.stringify({ sub: user.id, v: user.tokenVersion, exp: now + ttl }));
  return `${payload}.${b64(mac(payload))}`;
}
function verifyToken(token, now = Date.now()) {
  const [payload, sig, extra] = String(token).split('.');
  if (!payload || !sig || extra !== undefined) return { ok: false, reason: 'malformed' };
  const given = Buffer.from(sig, 'base64url'), want = mac(payload);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return { ok: false, reason: 'bad_signature' };
  let data;
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return { ok: false, reason: 'malformed' }; }
  if (typeof data.exp !== 'number' || data.exp <= now) return { ok: false, reason: 'expired' };
  return { ok: true, payload: data };
}

// ---- lock after repeated wrong passwords ----------------------------------------------------------------------------
const attempts = new Map(); // username (lower case) -> { failures, lockedUntil }
function lockedFor(username, now = Date.now()) {
  const a = attempts.get(String(username).toLowerCase());
  return a && a.lockedUntil > now ? a.lockedUntil - now : 0;
}
function recordFailure(username, now = Date.now()) {
  const key = String(username).toLowerCase();
  const a = attempts.get(key) || { failures: 0, lockedUntil: 0 };
  if (a.lockedUntil && a.lockedUntil <= now) { a.failures = 0; a.lockedUntil = 0; } // lock ended: start counting again
  a.failures += 1;
  if (a.failures >= cfg.MAX_LOGIN_FAILURES) a.lockedUntil = now + cfg.LOCKOUT_MS;
  attempts.set(key, a);
}
const recordSuccess = (username) => attempts.delete(String(username).toLowerCase());
const resetLocks = () => attempts.clear();

module.exports = { hashPassword, verifyPassword, burnTime, passwordProblem, signToken, verifyToken, lockedFor, recordFailure, recordSuccess, resetLocks, ephemeralSecret };
