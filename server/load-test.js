// Week 16 workload check:  node server/load-test.js
// Starts the API inside this process (plain HTTP, mock delivery, fictional data) and runs two workload models.
// Because client and server share one machine and there is no TLS or real network, results are OPTIMISTIC:
// they compare the two models and catch gross problems; they do not predict production capacity.
const path = require('path');
const os = require('os');
process.env.LOG_FILE = path.join(__dirname, '..', 'evidence', 'load-test.log');
process.env.DB_FILE = ':memory:'; // throwaway database (an in-memory SQLite is faster than a file, so results stay optimistic)
process.env.SECURE_RECEIVER_URL = '';
process.env.DEMO_MODE = 'false';
require('fs').writeFileSync(process.env.LOG_FILE, '');
const http = require('http');
const server = require('./server');
const scheduler = require('./scheduler');
const store = require('./store');
const auth = require('./auth');
require('./logger').setSilent(true);

const agent = new http.Agent({ keepAlive: true, maxSockets: 200 });
const future = () => new Date(Date.now() + 5 * 86400000).toISOString();

function call(port, method, p, token, body) {
  const t0 = process.hrtime.bigint();
  return new Promise((resolve) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ port, method, path: p, headers, agent }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => { let json = null; try { json = JSON.parse(d); } catch {} resolve({ status: res.statusCode, ms: Number(process.hrtime.bigint() - t0) / 1e6, json }); });
    });
    req.on('error', () => resolve({ status: 0, ms: Number(process.hrtime.bigint() - t0) / 1e6 }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
const pct = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : 0;

// One virtual user journey: create -> submit both documents -> list. Every 10th journey also sends one invalid request.
async function journey(port, i, rec, token) {
  const track = async (expected, ...args) => { const r = await call(port, ...args); rec.push({ status: r.status, ms: r.ms, ok: r.status === expected }); return r; };
  const body = { studentName: `Load Test ${i}`, scholarship: 'Financial Assistance Grant', deadline: future() };
  const created = await call(port, 'POST', '/applications', token, body);
  rec.push({ status: created.status, ms: created.ms, ok: created.status === 201 });
  if (created.status !== 201) return;
  const id = created.json.id; // each virtual user works on the application it just created
  await track(200, 'POST', `/applications/${id}/documents`, token, { name: 'Income statement (sample)' });
  await track(200, 'POST', `/applications/${id}/documents`, token, { name: 'Enrollment certificate' });
  await track(200, 'GET', '/applications', token);
  if (i % 10 === 0) await track(422, 'POST', '/applications', token, { ...body, scholarship: 'Free Money' }); // expected rejection
}

async function runModel(port, name, users, journeysPerUser, token) {
  const rec = []; let next = 0; const total = users * journeysPerUser;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: users }, async () => {
    while (next < total) { const i = ++next; await journey(port, i, rec, token); }
  }));
  const wall = (Date.now() - t0) / 1000;
  const lat = rec.map((r) => r.ms).sort((a, b) => a - b);
  const bad = rec.filter((r) => !r.ok).length;
  return { model: name, users, requests: rec.length, unexpected: bad, 'p50 ms': +pct(lat, 0.5).toFixed(1), 'p95 ms': +pct(lat, 0.95).toFixed(1), 'p99 ms': +pct(lat, 0.99).toFixed(1), 'max ms': +lat[lat.length - 1].toFixed(1), 'req/s': +(rec.length / wall).toFixed(0), 'wall s': +wall.toFixed(2) };
}

server.listen(0, async () => {
  const port = server.address().port;
  console.log(`Load test  ${new Date().toISOString()}  Node ${process.version}  ${os.platform()} ${os.cpus().length} CPUs  env=${require('./config').APP_ENV}`);
  console.log('Fictional data, mock delivery, in-process HTTP (no TLS). Results are comparative, not capacity claims.\n');
  // One test student signs in once (password hashing is deliberately slow, so it is not part of the measured journey).
  store.createUser({ username: 'load_student', displayName: 'Load Student', role: 'student', passwordHash: auth.hashPassword('Load-test-pass-1') });
  const token = await new Promise((done) => {
    const r = http.request({ port, method: 'POST', path: '/login', headers: { 'Content-Type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => done(JSON.parse(d).token));
    });
    r.end(JSON.stringify({ username: 'load_student', password: 'Load-test-pass-1' }));
  });
  const results = [];
  results.push(await runModel(port, 'A: ordinary office use', 5, 10, token));
  scheduler.tick(Date.now());                       // let the scheduler run once between models
  results.push(await runModel(port, 'B: deadline peak', 50, 10, token));
  console.table(results);
  const h = await new Promise((ok) => http.get({ port, path: '/health', agent }, (res) => { let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => ok(JSON.parse(d))); }));
  console.log('Health after load:', JSON.stringify(h));
  console.log(`Applications stored: ${store.allApps().length}`);
  server.close(); agent.destroy();
  process.exit(results.some((r) => r.unexpected > 0) ? 1 : 0);
});
