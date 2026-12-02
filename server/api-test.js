// Repeatable checks:  node server/api-test.js
process.env.LOG_FILE = require('path').join(__dirname, '..', 'evidence', 'api-test.log');
process.env.SECURE_RECEIVER_URL = '';   // keep the test self-contained
process.env.DEMO_MODE = 'true';
require('fs').writeFileSync(process.env.LOG_FILE, '');
const http = require('http');
const server = require('./server');
const scheduler = require('./scheduler');
require('./logger').setSilent(true);

const call = (port, method, path, role, body) => new Promise((ok) => {
  const headers = { 'Content-Type': 'application/json' }; if (role) headers['x-role'] = role;
  const r = http.request({ port, method, path, headers }, (res) => {
    let d = ''; res.on('data', (c) => (d += c));
    res.on('end', () => ok({ status: res.statusCode, body: d ? JSON.parse(d) : {} }));
  });
  if (body !== undefined) r.write(typeof body === 'string' ? body : JSON.stringify(body)); r.end();
});

server.listen(0, async () => {
  const port = server.address().port, future = new Date(Date.now() + 5 * 86400000).toISOString();
  const good = { studentName: 'Ana Sample', scholarship: 'Financial Assistance Grant', deadline: future };
  const DOC1 = 'Income statement (sample)', DOC2 = 'Enrollment certificate';
  const T = [ // [name, expectedStatus, run]
    ['HAPPY: create valid application', 201, () => call(port, 'POST', '/applications', 'student', good)],
    ['ADVERSE 1: missing student name', 422, () => call(port, 'POST', '/applications', 'student', { ...good, studentName: ' ' })],
    ['ADVERSE 2: deadline in the past', 422, () => call(port, 'POST', '/applications', 'student', { ...good, deadline: '2020-01-01T00:00:00Z' })],
    ['ADVERSE 3: scholarship not in list', 422, () => call(port, 'POST', '/applications', 'student', { ...good, scholarship: 'Free Money' })],
    ['ADVERSE 4: malformed JSON', 400, () => call(port, 'POST', '/applications', 'student', '{bad json')],
    ['ADVERSE 5: no role (unauthenticated)', 401, () => call(port, 'GET', '/applications', null)],
    ['ADVERSE 6: student opens manual queue (unauthorized)', 403, () => call(port, 'GET', '/manual-queue', 'student')],
    ['ADVERSE 7: unknown application', 404, () => call(port, 'POST', '/applications/99/documents', 'student', { name: DOC1 })],
    ['ADVERSE 8: unknown document name', 422, () => call(port, 'POST', '/applications/1/documents', 'student', { name: 'Secret file' })],
    ['ADVERSE 9: staff cannot submit documents for a student', 403, () => call(port, 'POST', '/applications/1/documents', 'staff', { name: DOC1 })],
    ['HAPPY: student submits a document', 200, () => call(port, 'POST', '/applications/1/documents', 'student', { name: DOC1 })],
    ['ADVERSE 10: submit the same document twice', 409, () => call(port, 'POST', '/applications/1/documents', 'student', { name: DOC1 })],
    ['ADVERSE 11: student validates a document', 403, () => call(port, 'POST', '/applications/1/validate', 'student', { name: DOC1, accept: true })],
    ['ADVERSE 12: staff rejects without a note', 422, () => call(port, 'POST', '/applications/1/validate', 'staff', { name: DOC1, accept: false })],
    ['ADVERSE 13: validate a document that was never submitted', 409, () => call(port, 'POST', '/applications/1/validate', 'staff', { name: DOC2, accept: true })],
    ['HAPPY: staff rejects with a correction note', 200, () => call(port, 'POST', '/applications/1/validate', 'staff', { name: DOC1, accept: false, note: 'Please upload a clearer copy.' })],
    ['HAPPY: student resubmits the rejected document', 200, () => call(port, 'POST', '/applications/1/documents', 'student', { name: DOC1 })],
    ['HAPPY: student submits the second document', 200, () => call(port, 'POST', '/applications/1/documents', 'student', { name: DOC2 })],
    ['ADVERSE 14: decide before review starts', 409, () => call(port, 'POST', '/applications/1/decide', 'reviewer', { result: 'approved' })],
    ['HAPPY: staff accepts first document', 200, () => call(port, 'POST', '/applications/1/validate', 'staff', { name: DOC1, accept: true })],
    ['HAPPY: staff accepts last document -> ready_for_review', 200, async () => {
      const r = await call(port, 'POST', '/applications/1/validate', 'staff', { name: DOC2, accept: true });
      return r.body.status === 'ready_for_review' ? r : { status: 500 }; }],
    ['HAPPY: automation assigns a reviewer (scheduler run)', 200, async () => {
      scheduler.tick(Date.now());
      const r = await call(port, 'GET', '/applications', 'staff');
      return r.body[0].status === 'under_review' && r.body[0].reviewer ? { status: 200 } : { status: 500 }; }],
    ['ADVERSE 15: student cannot see the reviewer or any decision yet', 200, async () => {
      const r = await call(port, 'GET', '/applications', 'student');
      return 'reviewer' in r.body[0] || r.body[0].decision !== null ? { status: 500 } : { status: 200 }; }],
    ['ADVERSE 16: staff cannot record a decision', 403, () => call(port, 'POST', '/applications/1/decide', 'staff', { result: 'approved' })],
    ['ADVERSE 17: invalid decision value', 422, () => call(port, 'POST', '/applications/1/decide', 'reviewer', { result: 'maybe' })],
    ['HAPPY: reviewer records the decision', 200, () => call(port, 'POST', '/applications/1/decide', 'reviewer', { result: 'approved', note: 'Strong file.' })],
    ['ADVERSE 18: decide twice', 409, () => call(port, 'POST', '/applications/1/decide', 'reviewer', { result: 'declined' })],
    ['ADVERSE 19: students and demo fields stay hidden (no failMode/flags)', 200, async () => {
      const r = await call(port, 'GET', '/applications', 'student');
      return 'failMode' in r.body[0] || 'flags' in r.body[0] ? { status: 500 } : { status: 200 }; }],
    ['HAPPY: permanent-failure notice reaches the staff manual queue', 200, async () => {
      await call(port, 'POST', '/applications', 'student', { ...good, failMode: 'permanent' });
      scheduler.tick(Date.now() + 4 * 86400000); // inside the 3-day reminder window
      const r = await call(port, 'GET', '/manual-queue', 'staff');
      return r.body.length >= 1 ? { status: 200 } : { status: 500 }; }],
    ['HAPPY: health check works without a role', 200, () => call(port, 'GET', '/health', null)],
    ['ADVERSE 20: health response contains no personal data', 200, async () => {
      const r = await call(port, 'GET', '/health', null);
      return JSON.stringify(r.body).includes('Ana') || 'studentName' in r.body ? { status: 500 } : { status: 200 }; }],
    ['HAPPY: staff resolves the manual item', 200, async () => {
      const q = await call(port, 'GET', '/manual-queue', 'staff'); // look up the real notice id
      return call(port, 'POST', `/notices/${q.body[0].id}/resolve`, 'staff', { note: 'Contacted student by phone.' }); }],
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
