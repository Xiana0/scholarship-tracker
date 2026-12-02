// MOCK delivery service (no real email/SMS, so no credentials are needed).
// notice.failMode simulates problems:
//   none      -> always succeeds
//   transient -> fails on the first attempt only (network timeout)
//   permanent -> always fails (invalid contact), retrying cannot help
class DeliveryError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'TRANSIENT' or 'PERMANENT'
  }
}

// Notification text is generic on purpose: it never contains a scholarship decision
// or a document's review result. The student must sign in to see details.
const MESSAGES = {
  missing_items: 'You still have items to submit for your scholarship application. Please sign in to view them.',
  deadline_alert: 'Your scholarship application deadline is near. Please sign in to check your application.',
  status_update: 'There is an update on your scholarship application. Please sign in to view it.',
};

function sendNotice(notice) {
  if (notice.failMode === 'permanent') throw new DeliveryError('PERMANENT', 'Invalid contact: address rejected');
  if (notice.failMode === 'transient' && notice.attempts === 1) throw new DeliveryError('TRANSIENT', 'Network timeout');
  return { delivered: true, text: MESSAGES[notice.kind] };
}
module.exports = { sendNotice, DeliveryError, MESSAGES };
