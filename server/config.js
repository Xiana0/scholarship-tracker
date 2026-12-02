// Settings come from environment variables or an optional .env file (never committed).
const fs = require('fs');
const path = require('path');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
const num = (key, fallback) => {
  const v = Number(process.env[key]);
  return process.env[key] !== undefined && process.env[key] !== '' && !Number.isNaN(v) ? v : fallback;
};
const DAY = 24 * 60 * 60 * 1000;

module.exports = {
  APP_ENV: process.env.APP_ENV || 'development', // development | test | staging (never production for this prototype)
  PORT: num('PORT', 3000),
  TICK_MS: num('TICK_MS', 5000),

  // Automation timing
  MISSING_ITEM_LEAD_MS: num('MISSING_ITEM_LEAD_MS', 3 * DAY), // remind about missing documents 3 days before the deadline
  DEADLINE_ALERT_LEAD_MS: num('DEADLINE_ALERT_LEAD_MS', 1 * DAY), // final deadline alert 1 day before
  MAX_ATTEMPTS: num('MAX_ATTEMPTS', 3),
  BACKOFF_MS: [num('BACKOFF_1_MS', 30 * 1000), num('BACKOFF_2_MS', 2 * 60 * 1000)],
  DEMO_MODE: process.env.DEMO_MODE === 'true',

  // ---- Database (SQLite file, created on first start). Use ':memory:' for throwaway test runs. ----
  DB_FILE: process.env.DB_FILE || path.join(__dirname, '..', 'data', 'scholarship.db'),

  // ---- Login ----
  AUTH_SECRET: process.env.AUTH_SECRET || '',                    // signs session tokens (secret, 32+ characters)
  TOKEN_TTL_MS: num('TOKEN_TTL_MS', 60 * 60 * 1000),            // a session lasts 1 hour
  MAX_LOGIN_FAILURES: num('MAX_LOGIN_FAILURES', 5),             // wrong passwords before a temporary lock
  LOCKOUT_MS: num('LOCKOUT_MS', 60 * 1000),                     // lock length

  // Fictional scholarships and the documents each one requires (controlled data only).
  SCHOLARSHIPS: {
    'Academic Excellence Grant': ['Transcript of records', 'Recommendation letter', 'Personal statement'],
    'Community Service Scholarship': ['Barangay certificate', 'Service hours log', 'Personal statement'],
    'Financial Assistance Grant': ['Income statement (sample)', 'Enrollment certificate'],
  },
  // Reviewers are now real user accounts (role = reviewer). The scheduler assigns the least-loaded one.

  // ---- Secure channel to the notification receiver (all optional) ----
  SECURE_RECEIVER_URL: process.env.SECURE_RECEIVER_URL || '', // e.g. https://localhost:3443/messages
  RECEIVER_PORT: num('RECEIVER_PORT', 3443),
  MSG_KEY: process.env.MSG_KEY || '',               // 32 random bytes, base64 (secret)
  RECEIVER_TOKEN: process.env.RECEIVER_TOKEN || '', // shared API token (secret)
  TLS_KEY_FILE: process.env.TLS_KEY_FILE || '',
  TLS_CERT_FILE: process.env.TLS_CERT_FILE || '',   // also used by the sender to trust the receiver
};
