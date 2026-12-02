// SQLite-backed store. Data now survives a restart.
// Functions return plain objects shaped like before (requirements array, decision object, flags), so the scheduler
// and routes read them the same way. After changing an object, call saveApp / saveNotice to write it back.
const crypto = require('crypto');
const cfg = require('./config');
const { open } = require('./db');
const { log } = require('./logger');

const db = open(cfg.DB_FILE);

// ---- helpers ------------------------------------------------------------------------------------------------
const cache = new Map();
const stmt = (sql) => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); cache.set(sql, s); } return s; };
function tx(fn) { // all-or-nothing group of writes
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---- users --------------------------------------------------------------------------------------------------
const userOf = (r) => r && ({ id: r.id, username: r.username, displayName: r.display_name, role: r.role, passwordHash: r.password_hash, tokenVersion: r.token_version });
function createUser({ username, displayName, role, passwordHash }) {
  const r = stmt('INSERT INTO users (username, display_name, role, password_hash, created_at) VALUES (?,?,?,?,?)')
    .run(username, displayName, role, passwordHash, Date.now());
  return getUserById(Number(r.lastInsertRowid));
}
const getUserByUsername = (u) => userOf(stmt('SELECT * FROM users WHERE username = ?').get(String(u)));
const getUserById = (id) => userOf(stmt('SELECT * FROM users WHERE id = ?').get(Number(id)));
const usersByRole = (role) => stmt('SELECT * FROM users WHERE role = ? ORDER BY id').all(role).map(userOf);
const countUsers = () => stmt('SELECT COUNT(*) AS n FROM users').get().n;
const bumpTokenVersion = (id) => { stmt('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(Number(id)); };

// ---- applications -------------------------------------------------------------------------------------------
const APP_SQL = 'SELECT a.*, r.display_name AS reviewer_name FROM applications a LEFT JOIN users r ON r.id = a.reviewer_id';

function hydrate(rows, reqRows) {
  const byApp = new Map();
  for (const q of reqRows) {
    if (!byApp.has(q.application_id)) byApp.set(q.application_id, []);
    byApp.get(q.application_id).push({ name: q.name, status: q.status, note: q.note });
  }
  return rows.map((a) => ({
    id: a.id,
    correlationId: a.correlation_id,     // appears in every log line for this application
    ownerId: a.owner_id,
    studentName: a.student_name,
    scholarship: a.scholarship,
    deadline: a.deadline,
    status: a.status,
    reviewerId: a.reviewer_id,
    reviewer: a.reviewer_name || null,   // display name; hidden from students by the API
    decision: a.decision_result ? { result: a.decision_result, note: a.decision_note || '' } : null, // confidential until decided
    failMode: a.fail_mode,               // demo only
    flags: { missingQueued: !!a.missing_queued, deadlineQueued: !!a.deadline_queued },
    requirements: byApp.get(a.id) || [],
    createdAt: a.created_at,
  }));
}
function listApps(where = '', params = []) {
  const rows = stmt(`${APP_SQL} ${where} ORDER BY a.id`).all(...params);
  const reqs = stmt(`SELECT * FROM requirements WHERE application_id IN (SELECT a.id FROM applications a ${where}) ORDER BY id`).all(...params);
  return hydrate(rows, reqs);
}

function createApp(data) {
  return tx(() => {
    const r = stmt(`INSERT INTO applications (correlation_id, owner_id, student_name, scholarship, deadline, status, fail_mode, created_at)
                    VALUES (?,?,?,?,?,?,?,?)`)
      .run(crypto.randomUUID(), data.ownerId ?? null, data.studentName, data.scholarship, data.deadline, data.status || 'open', data.failMode || 'none', Date.now());
    const id = Number(r.lastInsertRowid);
    for (const q of data.requirements) {
      stmt('INSERT INTO requirements (application_id, name, status, note) VALUES (?,?,?,?)').run(id, q.name, q.status || 'missing', q.note ?? null);
    }
    return getApp(id);
  });
}

function saveApp(a) { // write the whole application (status, reviewer, decision, flags, documents) back
  tx(() => {
    stmt(`UPDATE applications SET status = ?, reviewer_id = ?, decision_result = ?, decision_note = ?, missing_queued = ?, deadline_queued = ? WHERE id = ?`)
      .run(a.status, a.reviewerId ?? null, a.decision ? a.decision.result : null, a.decision ? a.decision.note : null,
        a.flags.missingQueued ? 1 : 0, a.flags.deadlineQueued ? 1 : 0, a.id);
    for (const q of a.requirements) {
      stmt('UPDATE requirements SET status = ?, note = ? WHERE application_id = ? AND name = ?').run(q.status, q.note ?? null, a.id, q.name);
    }
  });
}

// Every application status change goes through here, so the audit trail is consistent.
function setStatus(app, to, actor) {
  const from = app.status;
  app.status = to;
  saveApp(app);
  log('status_changed', { correlationId: app.correlationId, applicationId: app.id, from, to, actor });
}

const getApp = (id) => listApps('WHERE a.id = ?', [Number(id)])[0];
const allApps = () => listApps();
const appsForOwner = (userId) => listApps('WHERE a.owner_id = ?', [Number(userId)]);
const appsForReviewer = (userId) => listApps(`WHERE a.reviewer_id = ? AND a.status IN ('under_review','decided')`, [Number(userId)]);
const activeApps = () => listApps(`WHERE a.status IN ('open','needs_correction','ready_for_review')`); // the only ones the scheduler needs
const reviewerLoad = (userId) => stmt(`SELECT COUNT(*) AS n FROM applications WHERE reviewer_id = ? AND status = 'under_review'`).get(Number(userId)).n;

// ---- notices ------------------------------------------------------------------------------------------------
const noticeOf = (r) => r && ({
  id: r.id, correlationId: r.correlation_id, applicationId: r.application_id, kind: r.kind, status: r.status,
  attempts: r.attempts, nextAttemptAt: r.next_attempt_at, lastError: r.last_error, failMode: r.fail_mode,
});
function createNotice(app, kind) {
  const r = stmt(`INSERT INTO notices (correlation_id, application_id, kind, status, attempts, next_attempt_at, fail_mode) VALUES (?,?,?,?,?,?,?)`)
    .run(app.correlationId, app.id, kind, 'pending', 0, 0, app.failMode || 'none');
  return getNotice(Number(r.lastInsertRowid));
}
const saveNotice = (n) => { stmt('UPDATE notices SET status = ?, attempts = ?, next_attempt_at = ?, last_error = ? WHERE id = ?').run(n.status, n.attempts, n.nextAttemptAt, n.lastError ?? null, n.id); };
const getNotice = (id) => noticeOf(stmt('SELECT * FROM notices WHERE id = ?').get(Number(id)));
const allNotices = () => stmt('SELECT * FROM notices ORDER BY id').all().map(noticeOf);
const dueNotices = () => stmt(`SELECT * FROM notices WHERE status IN ('pending','retrying') ORDER BY id`).all().map(noticeOf);
const manualNotices = () => stmt(`SELECT * FROM notices WHERE status = 'needs_review' ORDER BY id`).all().map(noticeOf);
function noticeCounts() {
  const n = (sql) => stmt(sql).get().n;
  return {
    waiting: n(`SELECT COUNT(*) AS n FROM notices WHERE status IN ('pending','retrying')`),
    manualHandling: n(`SELECT COUNT(*) AS n FROM notices WHERE status = 'needs_review'`),
  };
}

// Clears applications and notices (NOT users). Tests and demo.js use this with an in-memory database.
function reset() {
  db.exec(`DELETE FROM notices; DELETE FROM requirements; DELETE FROM applications;
           DELETE FROM sqlite_sequence WHERE name IN ('notices','requirements','applications');`);
}
const ping = () => stmt('SELECT 1 AS ok').get().ok === 1; // used by /health

module.exports = {
  createUser, getUserByUsername, getUserById, usersByRole, countUsers, bumpTokenVersion,
  createApp, saveApp, setStatus, getApp, allApps, appsForOwner, appsForReviewer, activeApps, reviewerLoad,
  createNotice, saveNotice, getNotice, allNotices, dueNotices, manualNotices, noticeCounts,
  reset, ping,
};
