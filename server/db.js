// SQLite database (Node's built-in node:sqlite, so there is nothing to npm install).
// Needs Node 22.13 or newer.
const fs = require('fs');
const path = require('path');

// node:sqlite prints an "experimental" warning on load; hide only that one line so test output stays clean.
const realEmit = process.emitWarning;
process.emitWarning = function (w, ...rest) {
  const msg = typeof w === 'string' ? w : (w && w.message) || '';
  if (/SQLite/i.test(msg)) return;
  return realEmit.call(process, w, ...rest);
};
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  process.emitWarning = realEmit;
  console.error(`This project stores its data in SQLite using Node's built-in "node:sqlite" module.\n` +
    `Your Node version is ${process.version}. Please install Node 22.13 or newer (the current LTS is fine) from https://nodejs.org`);
  process.exit(1);
}
process.emitWarning = realEmit;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('student','staff','reviewer')),
  password_hash TEXT NOT NULL,                 -- scrypt hash with its own random salt, never the password
  token_version INTEGER NOT NULL DEFAULT 0,    -- bumped on sign-out: older session tokens stop working
  created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  correlation_id  TEXT NOT NULL,
  owner_id        INTEGER REFERENCES users(id),   -- the student who owns it (NULL = created by staff for a walk-in)
  student_name    TEXT NOT NULL,
  scholarship     TEXT NOT NULL,
  deadline        INTEGER NOT NULL,               -- milliseconds since 1970
  status          TEXT NOT NULL,
  reviewer_id     INTEGER REFERENCES users(id),
  decision_result TEXT,                           -- confidential until the application is decided
  decision_note   TEXT,
  fail_mode       TEXT NOT NULL DEFAULT 'none',   -- demo only
  missing_queued  INTEGER NOT NULL DEFAULT 0,     -- so each reminder is queued only once
  deadline_queued INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_owner  ON applications(owner_id);
CREATE INDEX IF NOT EXISTS idx_applications_review ON applications(reviewer_id);
CREATE TABLE IF NOT EXISTS requirements (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  status         TEXT NOT NULL,                   -- missing | submitted | accepted | rejected
  note           TEXT,
  UNIQUE (application_id, name)
);
CREATE TABLE IF NOT EXISTS notices (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  correlation_id  TEXT NOT NULL,
  application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL,                  -- missing_items | deadline_alert | status_update
  status          TEXT NOT NULL,                  -- pending | retrying | sent | needs_review | resolved
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT,
  fail_mode       TEXT NOT NULL DEFAULT 'none'
);
CREATE INDEX IF NOT EXISTS idx_notices_status ON notices(status);
`;

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  db.exec(SCHEMA);
  return db;
}

module.exports = { open };
