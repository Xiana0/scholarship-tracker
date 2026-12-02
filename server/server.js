const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const store = require('./store');
const auth = require('./auth');
const scheduler = require('./scheduler');
const { log } = require('./logger');

// ---- helpers ----------------------------------------------------------------
const CORS = {
  'Access-Control-Allow-Origin': '*', // local testing only; restrict to the web app's address when deployed
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};
const MAX_BODY = 16 * 1024; // bytes; nothing in this API needs more
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(body)); };
const fail = (res, code, errCode, message) => send(res, code, { error: { code: errCode, message } });

// Reads and parses the JSON body. On a problem it answers the request itself (400 or 413) and returns null.
const readBody = (req, res) => new Promise((ok) => {
  let d = '', size = 0, done = false;
  const end = (value) => { if (!done) { done = true; ok(value); } };
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) {
      res.setHeader('Connection', 'close');
      res.on('finish', () => req.destroy()); // stop reading once the answer has been sent
      fail(res, 413, 'PAYLOAD_TOO_LARGE', 'The request is too large.');
      return end(null);
    }
    d += c;
  });
  req.on('end', () => {
    try { end(JSON.parse(d || '{}')); } catch { fail(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.'); end(null); }
  });
  req.on('error', () => end(null));
});

// What each role may see. Demo fields and internal ids are never sent.
// Students never see the reviewer, and see the decision only after the application is decided.
const view = (a, role) => {
  const { failMode, flags, ownerId, reviewerId, ...safe } = a;
  if (role === 'student') {
    delete safe.reviewer;
    safe.decision = a.status === 'decided' && a.decision ? { result: a.decision.result } : null;
  }
  return safe;
};
const noticeView = (n) => { const { failMode, nextAttemptAt, ...safe } = n; return safe; };
const userView = (u) => ({ username: u.username, displayName: u.displayName, role: u.role });

// Who is calling? Reads the session token from "Authorization: Bearer <token>", checks it, and checks the role.
// Answers 401 (not signed in / session ended) or 403 (signed in but not allowed) itself and returns null.
function authenticate(req, res, allowedRoles) {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  const t = m ? auth.verifyToken(m[1]) : { ok: false, reason: 'missing' };
  const user = t.ok ? store.getUserById(t.payload.sub) : null;
  if (!t.ok || !user || user.tokenVersion !== t.payload.v) {
    const reason = !t.ok ? t.reason : 'signed_out';
    if (reason !== 'missing') log('auth_failed', { reason });
    fail(res, 401, 'AUTH_REQUIRED', reason === 'expired' ? 'Your session has expired. Please sign in again.' : 'Please sign in to continue.');
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    log('access_denied', { userId: user.id, role: user.role, method: req.method });
    fail(res, 403, 'FORBIDDEN', 'You do not have permission for this action.');
    return null;
  }
  return user;
}

// Can this user open this application? Students: their own. Reviewers: the ones assigned to them. Staff: all.
const canOpen = (user, a) => user.role === 'staff'
  || (user.role === 'student' && a.ownerId === user.id)
  || (user.role === 'reviewer' && a.reviewerId === user.id);

const gaps = (a) => a.requirements.some((r) => r.status === 'missing' || r.status === 'rejected');

// ---- routes -----------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    const p = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean);

    // Health check for monitoring: no login, and no personal data in the answer.
    if (req.method === 'GET' && p[0] === 'health' && !p[1]) {
      const sch = scheduler.status();
      const stale = sch.running && (sch.lastTickAt === null || Date.now() - sch.lastTickAt > cfg.TICK_MS * 3);
      let dbOk = false;
      try { dbOk = store.ping(); } catch { dbOk = false; }
      const degraded = stale || !dbOk;
      return send(res, degraded ? 503 : 200, {
        status: degraded ? 'degraded' : 'ok',
        env: cfg.APP_ENV,
        uptimeSeconds: Math.round(process.uptime()),
        database: dbOk ? 'ok' : 'unreachable',
        scheduler: { running: sch.running, lastTickAt: sch.lastTickAt ? new Date(sch.lastTickAt).toISOString() : null },
        queue: dbOk ? store.noticeCounts() : null,
      });
    }

    // Sign in. Same answer for "no such user" and "wrong password" so accounts cannot be guessed.
    if (req.method === 'POST' && p[0] === 'login' && !p[1]) {
      const b = await readBody(req, res); if (!b) return;
      if (typeof b.username !== 'string' || typeof b.password !== 'string' || !b.username.trim() || !b.password) {
        return fail(res, 422, 'VALIDATION', 'Enter your username and password.');
      }
      if (b.username.length > 64 || b.password.length > 128) return fail(res, 422, 'VALIDATION', 'Username or password is too long.');
      const username = b.username.trim();
      const wait = auth.lockedFor(username);
      if (wait > 0) {
        log('login_locked', {});
        return fail(res, 429, 'TOO_MANY_ATTEMPTS', `Too many wrong passwords. Try again in ${Math.ceil(wait / 1000)} seconds.`);
      }
      const user = store.getUserByUsername(username);
      const good = user ? auth.verifyPassword(b.password, user.passwordHash) : (auth.burnTime(b.password), false);
      if (!good) {
        auth.recordFailure(username);
        log('login_failed', {}); // never log the username or password that was tried
        return fail(res, 401, 'BAD_CREDENTIALS', 'Wrong username or password.');
      }
      auth.recordSuccess(username);
      log('login_ok', { userId: user.id, role: user.role });
      return send(res, 200, { token: auth.signToken(user), expiresAt: Date.now() + cfg.TOKEN_TTL_MS, user: userView(user) });
    }

    // Sign out: every token issued so far for this account stops working.
    if (req.method === 'POST' && p[0] === 'logout' && !p[1]) {
      const user = authenticate(req, res); if (!user) return;
      store.bumpTokenVersion(user.id);
      log('logout', { userId: user.id });
      return send(res, 200, { ok: true });
    }

    // List applications. Students see their own, reviewers the ones assigned to them, staff everything.
    if (req.method === 'GET' && p[0] === 'applications' && !p[1]) {
      const user = authenticate(req, res); if (!user) return;
      const list = user.role === 'staff' ? store.allApps()
        : user.role === 'student' ? store.appsForOwner(user.id)
        : store.appsForReviewer(user.id);
      return send(res, 200, list.map((a) => view(a, user.role)));
    }
    // Notices that automation could not deliver: staff handle them by hand.
    if (req.method === 'GET' && p[0] === 'manual-queue') {
      const user = authenticate(req, res, ['staff']); if (!user) return;
      return send(res, 200, store.manualNotices().map(noticeView));
    }

    // Application setup
    if (req.method === 'POST' && p[0] === 'applications' && !p[1]) {
      const user = authenticate(req, res, ['student', 'staff']); if (!user) return;
      const b = await readBody(req, res); if (!b) return;
      // A student applies as themselves (the name comes from their account). Staff enter a walk-in applicant's name.
      const name = user.role === 'student' ? user.displayName : String(b.studentName || '').trim();
      const deadline = Date.parse(b.deadline);
      if (!name) return fail(res, 422, 'VALIDATION', 'Student name is required.');
      if (name.length > 80) return fail(res, 422, 'VALIDATION', 'Student name must be 80 characters or fewer.');
      if (!Object.keys(cfg.SCHOLARSHIPS).includes(b.scholarship)) return fail(res, 422, 'VALIDATION', 'Please choose a listed scholarship.');
      if (Number.isNaN(deadline)) return fail(res, 422, 'VALIDATION', 'Deadline must be a valid date.');
      if (deadline <= Date.now()) return fail(res, 422, 'VALIDATION', 'Deadline must be in the future.');
      const failMode = cfg.DEMO_MODE && ['transient', 'permanent'].includes(b.failMode) ? b.failMode : 'none';
      const a = store.createApp({
        ownerId: user.role === 'student' ? user.id : null,
        studentName: name, scholarship: b.scholarship, deadline, failMode,
        requirements: cfg.SCHOLARSHIPS[b.scholarship].map((n) => ({ name: n, status: 'missing', note: null })),
      });
      log('application_created', { correlationId: a.correlationId, applicationId: a.id, role: user.role, userId: user.id });
      return send(res, 201, view(a, user.role));
    }

    // Staff close a manual-handling item
    if (req.method === 'POST' && p[0] === 'notices' && p[1] && p[2] === 'resolve') {
      const user = authenticate(req, res, ['staff']); if (!user) return;
      const n = store.getNotice(p[1]);
      if (!n) return fail(res, 404, 'NOT_FOUND', 'Notice not found.');
      if (n.status !== 'needs_review') return fail(res, 409, 'INVALID_STATE', 'Only items in the manual queue can be resolved.');
      const b = await readBody(req, res); if (!b) return;
      n.status = 'resolved';
      store.saveNotice(n);
      log('manual_handling_resolved', { correlationId: n.correlationId, noticeId: n.id, role: user.role, userId: user.id, noteLength: String(b.note || '').length });
      return send(res, 200, noticeView(n));
    }

    // Actions on one application: documents | validate | decide
    if (req.method === 'POST' && p[0] === 'applications' && p[1] && p[2]) {
      const allowed = { documents: ['student'], validate: ['staff'], decide: ['reviewer'] }[p[2]];
      if (!allowed) return fail(res, 404, 'NOT_FOUND', 'Route not found.');
      const user = authenticate(req, res, allowed); if (!user) return;
      const a = store.getApp(p[1]);
      // Someone else's application answers "not found", the same as one that does not exist.
      if (!a || !canOpen(user, a)) return fail(res, 404, 'NOT_FOUND', 'Application not found.');
      const b = await readBody(req, res); if (!b) return;
      const role = user.role;
      const base = { correlationId: a.correlationId, applicationId: a.id, role, userId: user.id };

      if (p[2] === 'documents') { // student submits (or resubmits) one required document
        if (!['open', 'needs_correction'].includes(a.status)) return fail(res, 409, 'INVALID_STATE', `Documents cannot be submitted while the application is ${a.status}.`);
        if (a.deadline <= Date.now()) return fail(res, 409, 'INVALID_STATE', 'The deadline has passed.');
        const r = a.requirements.find((x) => x.name === b.name);
        if (!r) return fail(res, 422, 'VALIDATION', 'Unknown document.');
        if (!['missing', 'rejected'].includes(r.status)) return fail(res, 409, 'INVALID_STATE', `That document is already ${r.status}.`);
        r.status = 'submitted'; r.note = null;
        store.saveApp(a);
        log('document_submitted', base);
        const next = !gaps(a) ? 'submitted' : a.requirements.some((x) => x.status === 'rejected') ? 'needs_correction' : 'open';
        if (next !== a.status) store.setStatus(a, next, role);
        return send(res, 200, view(a, role));
      }

      if (p[2] === 'validate') { // staff accept or reject a submitted document
        if (!['open', 'needs_correction', 'submitted'].includes(a.status)) return fail(res, 409, 'INVALID_STATE', `Documents cannot be validated while the application is ${a.status}.`);
        const r = a.requirements.find((x) => x.name === b.name);
        if (!r) return fail(res, 422, 'VALIDATION', 'Unknown document.');
        if (typeof b.accept !== 'boolean') return fail(res, 422, 'VALIDATION', 'accept must be true or false.');
        const note = String(b.note || '').trim();
        if (note.length > 200) return fail(res, 422, 'VALIDATION', 'Note must be 200 characters or fewer.');
        if (!b.accept && !note) return fail(res, 422, 'VALIDATION', 'A correction note is required when rejecting a document.');
        if (r.status !== 'submitted') return fail(res, 409, 'INVALID_STATE', 'Only submitted documents can be validated.');
        r.status = b.accept ? 'accepted' : 'rejected';
        r.note = b.accept ? null : note;
        store.saveApp(a);
        log(b.accept ? 'document_accepted' : 'document_rejected', base);
        if (!b.accept) {
          if (a.status !== 'needs_correction') store.setStatus(a, 'needs_correction', role);
          store.createNotice(a, 'status_update');
        } else if (a.requirements.every((x) => x.status === 'accepted')) {
          store.setStatus(a, 'ready_for_review', role); // the scheduler assigns a reviewer on its next run
        }
        return send(res, 200, view(a, role));
      }

      if (p[2] === 'decide') { // the assigned reviewer records the decision
        if (a.status !== 'under_review') return fail(res, 409, 'INVALID_STATE', 'Only applications under review can be decided.');
        if (!['approved', 'declined'].includes(b.result)) return fail(res, 422, 'VALIDATION', 'Result must be approved or declined.');
        const note = String(b.note || '').trim();
        if (note.length > 200) return fail(res, 422, 'VALIDATION', 'Note must be 200 characters or fewer.');
        a.decision = { result: b.result, note };
        store.setStatus(a, 'decided', role); // saves the decision too
        store.createNotice(a, 'status_update'); // the notice never contains the decision
        log('decision_recorded', { ...base, noteLength: note.length }); // the decision itself is never logged
        return send(res, 200, view(a, role));
      }
    }
    fail(res, 404, 'NOT_FOUND', 'Route not found.');
  } catch (err) {
    log('server_error', { error: err.message }); // detail stays in the protected log
    if (!res.headersSent) fail(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again later.');
  }
});

if (require.main === module) {
  if (cfg.APP_ENV === 'production' && cfg.DEMO_MODE) {
    console.error('Refusing to start: DEMO_MODE must be false when APP_ENV=production.');
    process.exit(1);
  }
  const keyPath = process.env.TLS_KEY_FILE || 'certs/key.pem';
  const certPath = process.env.TLS_CERT_FILE || 'certs/cert.pem';
  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    console.error('No TLS certificate found. Run:  node scripts/gen-cert.js   (then start the server again)');
    process.exit(1);
  }
  const { seedDemoUsers } = require('./seed');
  if (cfg.DEMO_MODE) seedDemoUsers();
  if (store.countUsers() === 0) console.warn('No user accounts yet, so nobody can sign in. Create one with:  node scripts/create-user.js <username> <student|staff|reviewer> "<Display Name>"');
  if (auth.ephemeralSecret) log('auth_secret_not_set', { note: 'sessions end when the server restarts; set AUTH_SECRET in .env (node scripts/gen-secrets.js)' });
  const secureServer = https.createServer({ key: fs.readFileSync(path.resolve(keyPath)), cert: fs.readFileSync(path.resolve(certPath)) },
    (req, res) => server.emit('request', req, res));
  secureServer.listen(cfg.PORT, () => log('server_started', { env: cfg.APP_ENV, port: cfg.PORT, https: true, demoMode: cfg.DEMO_MODE, database: cfg.DB_FILE === ':memory:' ? 'memory' : 'file' }));
  scheduler.start();
}

module.exports = server;
