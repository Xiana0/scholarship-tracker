// Proves the database keeps data across a restart:  node server/db-test.js
// It uses a temporary database file, creates data, "restarts" (loads the store again from the same file), and checks.
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbtest-'));
process.env.DB_FILE = path.join(dir, 'test.db');
process.env.LOG_FILE = path.join(__dirname, '..', 'evidence', 'db-test.log');
fs.writeFileSync(process.env.LOG_FILE, '');
require('./logger').setSilent(true);

const checks = [];
const check = (name, ok) => { checks.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
const fresh = () => { Object.keys(require.cache).filter((k) => /server[\\/](store|db|config|auth)\.js$/.test(k)).forEach((k) => delete require.cache[k]); return require('./store'); };

// --- first "run" of the server
let store = fresh();
const u = store.createUser({ username: 'persist_student', displayName: 'Persist Student', role: 'student', passwordHash: 'scrypt$x$y$z' });
const a = store.createApp({ ownerId: u.id, studentName: u.displayName, scholarship: 'Financial Assistance Grant', deadline: Date.now() + 86400000,
  requirements: [{ name: 'Income statement (sample)' }, { name: 'Enrollment certificate' }] });
a.requirements[0].status = 'submitted';
a.flags.missingQueued = true;
store.setStatus(a, 'needs_correction', 'test');
const n = store.createNotice(a, 'status_update'); n.status = 'retrying'; n.attempts = 1; n.nextAttemptAt = 123456; n.lastError = 'Network timeout'; store.saveNotice(n);

// --- "restart": drop the loaded modules and open the same file again
store = fresh();
const b = store.getApp(a.id), n2 = store.getNotice(n.id), u2 = store.getUserByUsername('PERSIST_STUDENT');
check('Account is still there after a restart (username lookup ignores upper/lower case)', !!u2 && u2.displayName === 'Persist Student');
check('Application and its status survive', !!b && b.status === 'needs_correction' && b.ownerId === u.id);
check('Document states survive', b.requirements[0].status === 'submitted' && b.requirements[1].status === 'missing');
check('Reminder flag survives, so a reminder is not sent twice after a restart', b.flags.missingQueued === true && b.flags.deadlineQueued === false);
check('Retry state of a notice survives (attempts, next time, last error)', n2.status === 'retrying' && n2.attempts === 1 && n2.nextAttemptAt === 123456 && n2.lastError === 'Network timeout');
check('The same correlation id is kept for the audit trail', b.correlationId === a.correlationId);
let dup = false; try { store.createUser({ username: 'persist_STUDENT', displayName: 'x', role: 'student', passwordHash: 'x' }); } catch { dup = true; }
check('Duplicate usernames are refused by the database (any capitalisation)', dup);
let badRole = false; try { store.createUser({ username: 'someone', displayName: 'x', role: 'admin', passwordHash: 'x' }); } catch { badRole = true; }
check('An unknown role is refused by the database', badRole);

console.log(`\n${checks.filter(Boolean).length}/${checks.length} passed  -  ${new Date().toISOString()}  -  Node ${process.version}`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(checks.every(Boolean) ? 0 : 1);
