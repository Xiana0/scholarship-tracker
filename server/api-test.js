// Repeatable checks:  node server/api-test.js
// Uses a throwaway in-memory database, so it never touches your real data.
process.env.DB_FILE = ':memory:';
process.env.LOG_FILE = require('path').join(__dirname, '..', 'evidence', 'api-test.log');
process.env.SECURE_RECEIVER_URL = '';   // keep the test self-contained
process.env.DEMO_MODE = 'true';
require('fs').writeFileSync(process.env.LOG_FILE, '');
const http = require('http');
const server = require('./server');
const scheduler = require('./scheduler');
const store = require('./store');
const auth = require('./auth');
require('./logger').setSilent(true);

const PASSWORD = 'Test-Pass-12345';
const mkUser = (username, role, displayName) => store.createUser({ username, role, displayName, passwordHash: auth.hashPassword(PASSWORD) });
const sa = mkUser('student_a', 'student', 'Ana Reyes');
mkUser('student_b', 'student', 'Ben Cruz');
mkUser('staff_a', 'staff', 'Maria Santos');
mkUser('reviewer_a', 'reviewer', 'Dr. Lim');
mkUser('reviewer_b', 'reviewer', 'Prof. Tan');
mkUser('lock_me', 'student', 'Lock Test');
mkUser('logout_me', 'student', 'Logout Test');

// token = Bearer token (or null for "not signed in"); extra = additional headers
const call = (port, method, path, token, body, extra = {}) => new Promise((ok) => {
  const headers = { 'Content-Type': 'application/json', ...extra }; if (token) headers.Authorization = `Bearer ${token}`;
  const r = http.request({ port, method, path, headers }, (res) => {
    let d = ''; res.on('data', (c) => (d += c));
    res.on('end', () => ok({ status: res.statusCode, body: d ? JSON.parse(d) : {}, raw: d }));
  });
  r.on('error', () => ok({ status: 0, body: {}, raw: '' }));
  if (body !== undefined) r.write(typeof body === 'string' ? body : JSON.stringify(body)); r.end();
});

server.listen(0, async () => {
  const port = server.address().port, future = new Date(Date.now() + 5 * 86400000).toISOString();
  const login = async (username, password = PASSWORD) => call(port, 'POST', '/login', null, { username, password });
  const tok = {};
  for (const u of ['student_a', 'student_b', 'staff_a', 'reviewer_a', 'reviewer_b']) tok[u] = (await login(u)).body.token;
  const [S, S2, ST, R, R2] = [tok.student_a, tok.student_b, tok.staff_a, tok.reviewer_a, tok.reviewer_b];

  const good = { studentName: 'Ana Reyes', scholarship: 'Financial Assistance Grant', deadline: future };
  const DOC1 = 'Income statement (sample)', DOC2 = 'Enrollment certificate';
  const ok = (cond) => ({ status: cond ? 200 : 500 });
  let wrongBody, logoutToken;
  const T = [ // [name, expectedStatus, run]
    // ---- login and session ----
    ['LOGIN HAPPY: valid username and password', 200, () => login('student_a')],
    ['LOGIN HAPPY: response has a token and role, never a password or hash', 200, async () => {
      const r = await login('student_a'); return ok(r.body.token && r.body.user.role === 'student' && !/password|hash|scrypt/i.test(r.raw)); }],
    ['LOGIN ADVERSE 1: wrong password', 401, async () => { const r = await login('student_a', 'wrong-password-1'); wrongBody = r.body; return r; }],
    ['LOGIN ADVERSE 2: unknown user gives the same answer (cannot guess accounts)', 401, async () => {
      const r = await login('nobody_here'); return r.status === 401 && JSON.stringify(r.body) === JSON.stringify(wrongBody) ? r : { status: 500 }; }],
    ['LOGIN ADVERSE 3: empty password', 422, () => login('student_a', '')],
    ['LOGIN ADVERSE 4: oversized password is refused', 422, () => login('student_a', 'x'.repeat(500))],
    ['LOGIN ADVERSE 5: non-text username (JSON injection style)', 422, () => call(port, 'POST', '/login', null, { username: { $ne: '' }, password: 'x' })],
    ['LOGIN ADVERSE 6: five wrong passwords lock the account (6th attempt)', 429, async () => {
      for (let i = 0; i < 5; i++) await login('lock_me', 'wrong-password-1');
      return login('lock_me'); }], // even the right password is refused while locked
    ['SESSION ADVERSE 1: no token', 401, () => call(port, 'GET', '/applications', null)],
    ['SESSION ADVERSE 2: old x-role header no longer grants access', 401, () => call(port, 'GET', '/applications', null, undefined, { 'x-role': 'staff' })],
    ['SESSION ADVERSE 3: tampered token', 401, () => call(port, 'GET', '/applications', S.slice(0, -3) + 'abc')],
    ['SESSION ADVERSE 4: garbage token', 401, () => call(port, 'GET', '/applications', 'not.a.token')],
    ['SESSION ADVERSE 5: expired token', 401, () => call(port, 'GET', '/applications', auth.signToken(store.getUserById(sa.id), Date.now() - 2 * 3600000))],
    ['SESSION ADVERSE 6: forged token that claims the staff role (bad signature)', 401, () => {
      const forged = Buffer.from(JSON.stringify({ sub: sa.id, v: 0, exp: Date.now() + 1e6, role: 'staff' })).toString('base64url') + '.' + 'A'.repeat(43);
      return call(port, 'GET', '/manual-queue', forged); }],
    ['SESSION HAPPY: sign out works', 200, async () => { logoutToken = (await login('logout_me')).body.token; return call(port, 'POST', '/logout', logoutToken, {}); }],
    ['SESSION ADVERSE 7: the token is dead after sign out', 401, () => call(port, 'GET', '/applications', logoutToken)],

    // ---- application workflow ----
    ['HAPPY: student creates a valid application', 201, () => call(port, 'POST', '/applications', S, good)],
    ['ADVERSE 1: student cannot apply under another name (name comes from the account)', 200, async () => {
      const r = await call(port, 'POST', '/applications', S2, { ...good, studentName: 'Ana Reyes' });
      return ok(r.status === 201 && r.body.studentName === 'Ben Cruz'); }],
    ['ADVERSE 2: staff enters a missing student name', 422, () => call(port, 'POST', '/applications', ST, { ...good, studentName: ' ' })],
    ['ADVERSE 3: deadline in the past', 422, () => call(port, 'POST', '/applications', S, { ...good, deadline: '2020-01-01T00:00:00Z' })],
    ['ADVERSE 4: scholarship not in list', 422, () => call(port, 'POST', '/applications', S, { ...good, scholarship: 'Free Money' })],
    ['ADVERSE 5: malformed JSON', 400, () => call(port, 'POST', '/applications', S, '{bad json')],
    ['ADVERSE 6: oversized request body', 413, () => call(port, 'POST', '/applications', S, { ...good, studentName: 'x'.repeat(20000) })],
    ['ADVERSE 7: student opens manual queue (wrong role)', 403, () => call(port, 'GET', '/manual-queue', S)],
    ['ADVERSE 8: unknown application', 404, () => call(port, 'POST', '/applications/99/documents', S, { name: DOC1 })],
    ['ADVERSE 9: unknown document name', 422, () => call(port, 'POST', '/applications/1/documents', S, { name: 'Secret file' })],
    ['ADVERSE 10: staff cannot submit documents for a student', 403, () => call(port, 'POST', '/applications/1/documents', ST, { name: DOC1 })],
    ['OWNERSHIP 1: another student cannot submit documents to this application', 404, () => call(port, 'POST', '/applications/1/documents', S2, { name: DOC1 })],
    ['OWNERSHIP 2: another student does not see this application in their list', 200, async () => {
      const r = await call(port, 'GET', '/applications', S2); return ok(r.body.length === 1 && r.body[0].studentName === 'Ben Cruz'); }],
    ['HAPPY: student submits a document', 200, () => call(port, 'POST', '/applications/1/documents', S, { name: DOC1 })],
    ['ADVERSE 11: submit the same document twice', 409, () => call(port, 'POST', '/applications/1/documents', S, { name: DOC1 })],
    ['ADVERSE 12: student validates a document', 403, () => call(port, 'POST', '/applications/1/validate', S, { name: DOC1, accept: true })],
    ['ADVERSE 13: staff rejects without a note', 422, () => call(port, 'POST', '/applications/1/validate', ST, { name: DOC1, accept: false })],
    ['ADVERSE 14: validate a document that was never submitted', 409, () => call(port, 'POST', '/applications/1/validate', ST, { name: DOC2, accept: true })],
    ['HAPPY: staff rejects with a correction note', 200, () => call(port, 'POST', '/applications/1/validate', ST, { name: DOC1, accept: false, note: 'Please upload a clearer copy.' })],
    ['HAPPY: student resubmits the rejected document', 200, () => call(port, 'POST', '/applications/1/documents', S, { name: DOC1 })],
    ['HAPPY: student submits the second document', 200, () => call(port, 'POST', '/applications/1/documents', S, { name: DOC2 })],
    ['ADVERSE 15: reviewer cannot decide an application that is not assigned to them yet', 404, () => call(port, 'POST', '/applications/1/decide', R, { result: 'approved' })],
    ['HAPPY: staff accepts first document', 200, () => call(port, 'POST', '/applications/1/validate', ST, { name: DOC1, accept: true })],
    ['HAPPY: staff accepts last document -> ready_for_review', 200, async () => {
      const r = await call(port, 'POST', '/applications/1/validate', ST, { name: DOC2, accept: true });
      return r.body.status === 'ready_for_review' ? r : { status: 500 }; }],
    ['HAPPY: automation assigns a reviewer (scheduler run)', 200, async () => {
      scheduler.tick(Date.now());
      const r = await call(port, 'GET', '/applications', ST);
      const a = r.body.find((x) => x.id === 1);
      return ok(a.status === 'under_review' && a.reviewer === 'Dr. Lim'); }],
    ['ADVERSE 16: student cannot see the reviewer or any decision yet', 200, async () => {
      const r = await call(port, 'GET', '/applications', S);
      return 'reviewer' in r.body[0] || r.body[0].decision !== null ? { status: 500 } : { status: 200 }; }],
    ['OWNERSHIP 3: reviewer not assigned to it does not see it', 200, async () => {
      const r = await call(port, 'GET', '/applications', R2); return ok(r.body.length === 0); }],
    ['OWNERSHIP 4: reviewer not assigned to it cannot decide', 404, () => call(port, 'POST', '/applications/1/decide', R2, { result: 'approved' })],
    ['ADVERSE 17: staff cannot record a decision', 403, () => call(port, 'POST', '/applications/1/decide', ST, { result: 'approved' })],
    ['ADVERSE 18: invalid decision value', 422, () => call(port, 'POST', '/applications/1/decide', R, { result: 'maybe' })],
    ['HAPPY: assigned reviewer records the decision', 200, () => call(port, 'POST', '/applications/1/decide', R, { result: 'approved', note: 'Strong file.' })],
    ['ADVERSE 19: decide twice', 409, () => call(port, 'POST', '/applications/1/decide', R, { result: 'declined' })],
    ['HAPPY: student now sees the decision, but never the reviewer or the note', 200, async () => {
      const r = await call(port, 'GET', '/applications', S); const a = r.body[0];
      return ok(a.decision && a.decision.result === 'approved' && !('note' in a.decision) && !('reviewer' in a)); }],
    ['ADVERSE 20: demo fields and internal ids stay hidden (no failMode, flags, ownerId)', 200, async () => {
      const r = await call(port, 'GET', '/applications', S);
      return ['failMode', 'flags', 'ownerId', 'reviewerId'].some((k) => k in r.body[0]) ? { status: 500 } : { status: 200 }; }],
    ['HAPPY: permanent-failure notice reaches the staff manual queue', 200, async () => {
      await call(port, 'POST', '/applications', S, { ...good, failMode: 'permanent' });
      scheduler.tick(Date.now() + 4 * 86400000); // inside the 3-day reminder window
      const r = await call(port, 'GET', '/manual-queue', ST);
      return r.body.length >= 1 ? { status: 200 } : { status: 500 }; }],
    ['HAPPY: health check works without signing in and reports the database', 200, async () => {
      const r = await call(port, 'GET', '/health', null); return ok(r.status === 200 && r.body.database === 'ok'); }],
    ['ADVERSE 21: health response contains no personal data', 200, async () => {
      const r = await call(port, 'GET', '/health', null);
      return /Ana|Reyes/.test(r.raw) || 'studentName' in r.body ? { status: 500 } : { status: 200 }; }],
    ['HAPPY: staff resolves the manual item', 200, async () => {
      const q = await call(port, 'GET', '/manual-queue', ST); // look up the real notice id
      return call(port, 'POST', `/notices/${q.body[0].id}/resolve`, ST, { note: 'Contacted student by phone.' }); }],
    ['LOG CHECK: logs contain no password, token or hash', 200, async () => {
      const log = require('fs').readFileSync(process.env.LOG_FILE, 'utf8');
      return ok(![PASSWORD, S, 'scrypt$', 'student_a', 'wrong-password-1'].some((x) => log.includes(x))); }],
  ];
  let pass = 0, total = 0;
  for (const [name, expected, run] of T) {
    const actual = (await run()).status; total += 1;
    if (actual === expected) pass += 1;
    console.log(`${actual === expected ? 'PASS' : 'FAIL'}  ${name}  (expected ${expected}, actual ${actual})`);
  }
  console.log(`\n${pass}/${total} passed  -  ${new Date().toISOString()}`);
  server.close(); process.exit(pass === total ? 0 : 1);
});
