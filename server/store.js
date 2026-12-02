// In-memory store. Replace with a database later without touching scheduler.js.
// Two collections: applications (the workflow) and notices (queued notifications with retry state).
const crypto = require('crypto');
const { log } = require('./logger');

const apps = new Map();
const notices = new Map();
let nextAppId = 0;
let nextNoticeId = 0;

function createApp(data) {
  nextAppId += 1;
  const app = {
    id: nextAppId,
    correlationId: crypto.randomUUID(), // appears in every log line for this application
    status: 'open',
    reviewer: null,
    decision: null,        // { result, note } - confidential, hidden from students until decided
    failMode: 'none',      // demo only: none | transient | permanent
    flags: { missingQueued: false, deadlineQueued: false }, // so each reminder is queued only once
    ...data,
  };
  apps.set(nextAppId, app);
  return app;
}

function createNotice(app, kind) {
  nextNoticeId += 1;
  const n = {
    id: nextNoticeId,
    correlationId: app.correlationId,
    applicationId: app.id,
    kind,                  // missing_items | deadline_alert | status_update
    status: 'pending',     // pending -> sent | retrying -> sent | needs_review -> resolved
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    failMode: app.failMode,
  };
  notices.set(nextNoticeId, n);
  return n;
}

// Every application status change goes through here, so the audit trail is consistent.
function setStatus(app, to, actor) {
  const from = app.status;
  app.status = to;
  log('status_changed', { correlationId: app.correlationId, applicationId: app.id, from, to, actor });
}

const getApp = (id) => apps.get(Number(id));
const allApps = () => [...apps.values()];
const getNotice = (id) => notices.get(Number(id));
const allNotices = () => [...notices.values()];
function reset() { apps.clear(); notices.clear(); nextAppId = 0; nextNoticeId = 0; }

module.exports = { createApp, createNotice, setStatus, getApp, allApps, getNotice, allNotices, reset };
