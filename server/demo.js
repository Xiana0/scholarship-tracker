// Evidence generator:  node server/demo.js   (simulated clock, runs instantly)
const fs = require('fs');
process.env.SECURE_RECEIVER_URL = ''; // keep the demo self-contained
process.env.DB_FILE = ':memory:';      // throwaway database: the demo never touches your real data
const store = require('./store');
const auth = require('./auth');
const sched = require('./scheduler');
const cfg = require('./config');
const logger = require('./logger');
fs.writeFileSync(logger.FILE, '');
store.reset();
store.createUser({ username: 'demo_reviewer', displayName: 'Dr. Lim', role: 'reviewer', passwordHash: auth.hashPassword('Demo-only-pass-1') }); // case 5 needs a reviewer account

const DAY = 24 * 3600 * 1000, t0 = Date.now();
const reqs = (names) => names.map((name) => ({ name, status: 'missing', note: null }));
const mk = (label, failMode, deadline, requirements) => store.createApp({
  studentName: label, scholarship: 'Academic Excellence Grant', deadline, failMode,
  requirements: requirements || reqs(cfg.SCHOLARSHIPS['Academic Excellence Grant']),
});

mk('Case 1 - missing-item reminder, then deadline alert', 'none', t0 + 2 * DAY);
mk('Case 2 - transient failure, recovered by retry', 'transient', t0 + 2.5 * DAY);
mk('Case 3 - permanent failure, routed to staff', 'permanent', t0 + 2.5 * DAY);
mk('Case 4 - deadline passed, closed incomplete', 'none', t0 - 1000);
const done = reqs(['Transcript of records', 'Recommendation letter', 'Personal statement']).map((r) => ({ ...r, status: 'accepted' }));
const c5 = mk('Case 5 - all documents accepted, reviewer assigned', 'none', t0 + 5 * DAY, done);
store.setStatus(c5, 'ready_for_review', 'demo');

console.log('--- Run 1: reminder windows open ---');
let now = t0; sched.tick(now);
console.log('--- Run 2: after first backoff (retry) ---');
now += cfg.BACKOFF_MS[0] + 1000; sched.tick(now);
console.log('--- Run 3: one day later (deadline alert for case 1) ---');
now = t0 + DAY + 1000; sched.tick(now);
console.log('--- Final states: applications ---');
console.table(store.allApps().map((a) => ({ id: a.id, case: a.studentName, status: a.status, reviewer: a.reviewer })));
console.log('--- Final states: notices ---');
console.table(store.allNotices().map((n) => ({ id: n.id, app: n.applicationId, kind: n.kind, status: n.status, attempts: n.attempts, lastError: n.lastError })));
