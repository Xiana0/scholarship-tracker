const cfg = require('./config');
const store = require('./store');
const { sendNotice } = require('./sender');
const { notifyRole } = require('./notifier');
const { log } = require('./logger');
const outbox = require('./secure/outbox'); // optional encrypted hand-off to the receiver

// Application status flow:
//   open -> submitted -> ready_for_review -> under_review -> decided
//   open/submitted -> needs_correction (staff rejected a document) -> open/submitted (student resubmits)
//   open/needs_correction -> closed_incomplete   (deadline passed with items still missing)
// Notice status flow:
//   pending -> sent
//   pending -> retrying -> sent
//   pending/retrying -> needs_review (permanent error OR retries used up) -> resolved (staff)
const COLLECTING = ['open', 'needs_correction'];
const hasGaps = (a) => a.requirements.some((r) => r.status === 'missing' || r.status === 'rejected');

function enqueue(a, kind) {
  const n = store.createNotice(a, kind);
  log('notice_queued', { correlationId: a.correlationId, applicationId: a.id, noticeId: n.id, kind });
  return n;
}

// Job 1: look at each application and decide what automation it needs.
function scanApplication(a, now) {
  if (COLLECTING.includes(a.status)) {
    if (a.deadline <= now) {
      store.setStatus(a, 'closed_incomplete', 'scheduler');
      return enqueue(a, 'status_update');
    }
    if (hasGaps(a) && !a.flags.missingQueued && a.deadline - cfg.MISSING_ITEM_LEAD_MS <= now) {
      a.flags.missingQueued = true;
      store.saveApp(a);
      enqueue(a, 'missing_items');
    }
    if (!a.flags.deadlineQueued && a.deadline - cfg.DEADLINE_ALERT_LEAD_MS <= now) {
      a.flags.deadlineQueued = true;
      store.saveApp(a);
      enqueue(a, 'deadline_alert');
    }
  }
  if (a.status === 'ready_for_review') assignReviewer(a);
}

const warnedNoReviewer = new Set();

// Review assignment: the reviewer account with the fewest active reviews gets the application.
// If no reviewer account exists yet, the application simply waits in ready_for_review and is retried on the next run.
function assignReviewer(a) {
  const reviewers = store.usersByRole('reviewer');
  if (reviewers.length === 0) {
    if (!warnedNoReviewer.has(a.id)) { warnedNoReviewer.add(a.id); log('no_reviewer_available', { correlationId: a.correlationId, applicationId: a.id }); } // log once, not every run
    return;
  }
  const best = reviewers.map((u) => ({ u, load: store.reviewerLoad(u.id) })).sort((x, y) => x.load - y.load)[0].u;
  a.reviewerId = best.id;
  a.reviewer = best.displayName;
  log('review_assigned', { correlationId: a.correlationId, applicationId: a.id, reviewerId: best.id });
  store.setStatus(a, 'under_review', 'scheduler'); // saves the reviewer too
  enqueue(a, 'status_update');
}

// Job 2: deliver queued notices with bounded retries.
function processNotice(n, now) {
  if (!['pending', 'retrying'].includes(n.status) || n.nextAttemptAt > now) return;
  const base = { correlationId: n.correlationId, applicationId: n.applicationId, noticeId: n.id, kind: n.kind };

  n.attempts += 1;
  try {
    sendNotice(n);
    n.status = 'sent';
    n.lastError = null;
    log('notice_sent', { ...base, attempt: n.attempts });
    outbox.publish(n); // no-op unless SECURE_RECEIVER_URL is set
  } catch (err) {
    n.lastError = err.message;
    if (err.kind === 'PERMANENT' || n.attempts >= cfg.MAX_ATTEMPTS) {
      n.status = 'needs_review';
      log('routed_to_manual_handling', { ...base, attempt: n.attempts, errorKind: err.kind, error: err.message });
      notifyRole('staff', n, err.kind === 'PERMANENT' ? 'permanent delivery failure' : 'retries exhausted');
    } else {
      n.status = 'retrying';
      n.nextAttemptAt = now + cfg.BACKOFF_MS[n.attempts - 1];
      log('delivery_failed_will_retry', { ...base, attempt: n.attempts, errorKind: err.kind, error: err.message, retryAt: new Date(n.nextAttemptAt).toISOString() });
    }
  }
  store.saveNotice(n); // keep the retry state in the database, so a restart does not lose it
}

let timer = null;
let lastTickAt = null;

function tick(now = Date.now()) {
  try {
    store.activeApps().forEach((a) => scanApplication(a, now));   // only applications that can still need automation
    store.dueNotices().forEach((n) => processNotice(n, now));      // only notices still waiting to be delivered
    lastTickAt = Date.now(); // used by /health to notice a stuck scheduler
  } catch (err) {
    log('scheduler_error', { error: err.message }); // one bad run must not stop the timer; /health turns degraded
  }
}
function start() { timer = setInterval(() => tick(), cfg.TICK_MS); return timer; }
function status() { return { running: timer !== null, lastTickAt }; }
module.exports = { tick, start, status };
