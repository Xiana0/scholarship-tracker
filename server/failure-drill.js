// Week 16 safe-failure drill:  node server/failure-drill.js
// PREDICTION (written before running): the secure receiver is unreachable, so each hand-off fails and is logged as
// secure_publish_failed. The application workflow does NOT stop: notices still become "sent", nothing crashes,
// and no key, token or personal data appears in the log.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
process.env.LOG_FILE = path.join(__dirname, '..', 'evidence', 'failure-drill.log');
process.env.DB_FILE = ':memory:'; // throwaway database
fs.writeFileSync(process.env.LOG_FILE, '');
const { genCert } = require('../scripts/gen-cert');
let certs;
try { certs = genCert(fs.mkdtempSync(path.join(os.tmpdir(), 'drill-'))); } catch (e) { console.log(e.message); process.exit(2); }
const key = crypto.randomBytes(32).toString('base64'), token = crypto.randomBytes(16).toString('hex');
process.env.MSG_KEY = key; process.env.RECEIVER_TOKEN = token;
process.env.TLS_CERT_FILE = certs.cert;
process.env.SECURE_RECEIVER_URL = 'https://localhost:1/messages'; // nothing listens on port 1
const store = require('./store');
const sched = require('./scheduler');
require('./logger').setSilent(true);

const a = store.createApp({ studentName: 'Drill Student', scholarship: 'Financial Assistance Grant', deadline: Date.now() + 86400000,
  requirements: [{ name: 'Income statement (sample)', status: 'missing', note: null }] });
sched.tick(Date.now());
setTimeout(() => {
  const log = fs.readFileSync(process.env.LOG_FILE, 'utf8');
  const notices = store.allNotices();
  const checks = [
    ['Hand-off failure is logged', /secure_publish_failed/.test(log)],
    ['Notices still reach "sent" (workflow not blocked)', notices.length > 0 && notices.every((n) => n.status === 'sent')],
    ['Application is unchanged and the process is still running', a.status === 'open'],
    ['Log has no key, token or student name', ![key, token, 'Drill Student'].some((s) => log.includes(s))],
  ];
  checks.forEach(([n, ok]) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`));
  console.log(`\n${checks.filter((c) => c[1]).length}/${checks.length} as predicted  -  ${new Date().toISOString()}  -  Node ${process.version}`);
  fs.rmSync(path.dirname(certs.key), { recursive: true, force: true });
  process.exit(checks.every((c) => c[1]) ? 0 : 1);
}, 1500);
