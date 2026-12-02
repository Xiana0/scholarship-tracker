// Structured logging: one JSON object per line. Log IDs and states only, never personal data or secrets.
const fs = require('fs');
const path = require('path');
const FILE = process.env.LOG_FILE || path.join(__dirname, '..', 'evidence', 'app.log');
let silent = false;
function log(event, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...fields });
  if (!silent) console.log(line);
  fs.appendFileSync(FILE, line + '\n');
}
module.exports = { log, setSilent: (v) => (silent = v), FILE };
