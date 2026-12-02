// Notifies the responsible role (scholarship staff). Here it is logged; a real system would send a message.
const { log } = require('./logger');
function notifyRole(role, notice, reason) {
  log('role_notified', { correlationId: notice.correlationId, noticeId: notice.id, applicationId: notice.applicationId, role, reason });
}
module.exports = { notifyRole };
