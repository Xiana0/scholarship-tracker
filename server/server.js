const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const store = require('./store');
const scheduler = require('./scheduler');
const { log } = require('./logger');

// ---- helpers ----------------------------------------------------------------
const ROLES = ['student', 'staff', 'reviewer'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-role',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(body)); };
const fail = (res, code, errCode, message) => send(res, code, { error: { code: errCode, message } });
const readBody = (req) => new Promise((ok) => {
  let d = ''; req.on('data', (c) => (d += c));
  req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok(null); } });
});

// What each role may see. Demo fields and internal flags are never sent.
// Students never see the reviewer, and see the decision only after the application is decided.
const view = (a, role) => {
  const { failMode, flags, ...safe } = a;
  if (role === 'student') {
    delete safe.reviewer;
    safe.decision = a.status === 'decided' && a.decision ? { result: a.decision.result } : null;
  }
  return safe;
};
const noticeView = (n) => { const { failMode, nextAttemptAt, ...safe } = n; return safe; };

// Role check from the x-role header. NOT real security (anyone can set a header);
// it exists so the UI and tests can show 401/403 states. Real login is the next hardening step.
function roleOf(req, res, allowed) {
  const role = req.headers['x-role'];
  if (!ROLES.includes(role)) { fail(res, 401, 'AUTH_REQUIRED', 'Please choose a role to continue.'); return null; }
  if (allowed && !allowed.includes(role)) { fail(res, 403, 'FORBIDDEN', 'You do not have permission for this action.'); return null; }
  return role;
}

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
      const ns = store.allNotices();
      return send(res, stale ? 503 : 200, {
        status: stale ? 'degraded' : 'ok',
        env: cfg.APP_ENV,
        uptimeSeconds: Math.round(process.uptime()),
        scheduler: { running: sch.running, lastTickAt: sch.lastTickAt ? new Date(sch.lastTickAt).toISOString() : null },
        queue: { waiting: ns.filter((n) => ['pending', 'retrying'].includes(n.status)).length, manualHandling: ns.filter((n) => n.status === 'needs_review').length },
      });
    }

    // List applications. Reviewers only see applications that reached review.
    if (req.method === 'GET' && p[0] === 'applications' && !p[1]) {
      const role = roleOf(req, res); if (!role) return;
      let list = store.allApps();
      if (role === 'reviewer') list = list.filter((a) => ['under_review', 'decided'].includes(a.status));
      return send(res, 200, list.map((a) => view(a, role)));
    }
    // Notices that automation could not deliver: staff handle them by hand.
    if (req.method === 'GET' && p[0] === 'manual-queue') {
      const role = roleOf(req, res, ['staff']); if (!role) return;
      return send(res, 200, store.allNotices().filter((n) => n.status === 'needs_review').map(noticeView));
    }

    // Application setup
    if (req.method === 'POST' && p[0] === 'applications' && !p[1]) {
      const role = roleOf(req, res, ['student', 'staff']); if (!role) return;
      const b = await readBody(req);
      if (!b) return fail(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
      const name = String(b.studentName || '').trim();
      const deadline = Date.parse(b.deadline);
      if (!name) return fail(res, 422, 'VALIDATION', 'Student name is required.');
      if (name.length > 80) return fail(res, 422, 'VALIDATION', 'Student name must be 80 characters or fewer.');
      if (!Object.keys(cfg.SCHOLARSHIPS).includes(b.scholarship)) return fail(res, 422, 'VALIDATION', 'Please choose a listed scholarship.');
      if (Number.isNaN(deadline)) return fail(res, 422, 'VALIDATION', 'Deadline must be a valid date.');
      if (deadline <= Date.now()) return fail(res, 422, 'VALIDATION', 'Deadline must be in the future.');
      const failMode = cfg.DEMO_MODE && ['transient', 'permanent'].includes(b.failMode) ? b.failMode : 'none';
      const a = store.createApp({
        studentName: name, scholarship: b.scholarship, deadline, failMode,
        requirements: cfg.SCHOLARSHIPS[b.scholarship].map((n) => ({ name: n, status: 'missing', note: null })),
      });
      log('application_created', { correlationId: a.correlationId, applicationId: a.id, role });
      return send(res, 201, view(a, role));
    }

    // Staff close a manual-handling item
    if (req.method === 'POST' && p[0] === 'notices' && p[1] && p[2] === 'resolve') {
      const role = roleOf(req, res, ['staff']); if (!role) return;
      const n = store.getNotice(p[1]);
      if (!n) return fail(res, 404, 'NOT_FOUND', 'Notice not found.');
      if (n.status !== 'needs_review') return fail(res, 409, 'INVALID_STATE', 'Only items in the manual queue can be resolved.');
      const b = (await readBody(req)) || {};
      n.status = 'resolved';
      log('manual_handling_resolved', { correlationId: n.correlationId, noticeId: n.id, role, noteLength: String(b.note || '').length });
      return send(res, 200, noticeView(n));
    }

    // Actions on one application: documents | validate | decide
    if (req.method === 'POST' && p[0] === 'applications' && p[1] && p[2]) {
      const allowed = { documents: ['student'], validate: ['staff'], decide: ['reviewer'] }[p[2]];
      if (!allowed) return fail(res, 404, 'NOT_FOUND', 'Route not found.');
      const role = roleOf(req, res, allowed); if (!role) return;
      const a = store.getApp(p[1]);
      if (!a) return fail(res, 404, 'NOT_FOUND', 'Application not found.');
      const b = await readBody(req);
      if (!b) return fail(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
      const base = { correlationId: a.correlationId, applicationId: a.id, role };

      if (p[2] === 'documents') { // student submits (or resubmits) one required document
        if (!['open', 'needs_correction'].includes(a.status)) return fail(res, 409, 'INVALID_STATE', `Documents cannot be submitted while the application is ${a.status}.`);
        if (a.deadline <= Date.now()) return fail(res, 409, 'INVALID_STATE', 'The deadline has passed.');
        const r = a.requirements.find((x) => x.name === b.name);
        if (!r) return fail(res, 422, 'VALIDATION', 'Unknown document.');
        if (!['missing', 'rejected'].includes(r.status)) return fail(res, 409, 'INVALID_STATE', `That document is already ${r.status}.`);
        r.status = 'submitted'; r.note = null;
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
        log(b.accept ? 'document_accepted' : 'document_rejected', base);
        if (!b.accept) {
          if (a.status !== 'needs_correction') store.setStatus(a, 'needs_correction', role);
          store.createNotice(a, 'status_update');
        } else if (a.requirements.every((x) => x.status === 'accepted')) {
          store.setStatus(a, 'ready_for_review', role); // the scheduler assigns a reviewer on its next run
        }
        return send(res, 200, view(a, role));
      }

      if (p[2] === 'decide') { // reviewer records the decision
        if (a.status !== 'under_review') return fail(res, 409, 'INVALID_STATE', 'Only applications under review can be decided.');
        if (!['approved', 'declined'].includes(b.result)) return fail(res, 422, 'VALIDATION', 'Result must be approved or declined.');
        const note = String(b.note || '').trim();
        if (note.length > 200) return fail(res, 422, 'VALIDATION', 'Note must be 200 characters or fewer.');
        a.decision = { result: b.result, note };
        store.setStatus(a, 'decided', role);
        store.createNotice(a, 'status_update'); // the notice never contains the decision
        log('decision_recorded', { ...base, noteLength: note.length }); // the decision itself is never logged
        return send(res, 200, view(a, role));
      }
    }
    fail(res, 404, 'NOT_FOUND', 'Route not found.');
  } catch (err) {
    log('server_error', { error: err.message }); // detail stays in the protected log
    fail(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again later.');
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
  const secureServer = https.createServer({ key: fs.readFileSync(path.resolve(keyPath)), cert: fs.readFileSync(path.resolve(certPath)) },
    (req, res) => server.emit('request', req, res));
  secureServer.listen(cfg.PORT, () => log('server_started', { env: cfg.APP_ENV, port: cfg.PORT, https: true, demoMode: cfg.DEMO_MODE }));
  scheduler.start();
}

module.exports = server;
