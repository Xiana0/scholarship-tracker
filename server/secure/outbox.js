// Called by the scheduler after a notice is sent. Does nothing unless SECURE_RECEIVER_URL is set.
const fs = require('fs');
const path = require('path');
const cfg = require('../config');
const { parseKey } = require('./crypto');
const { sendSecure } = require('./sender');
const { log } = require('../logger');

const root = path.join(__dirname, '..', '..');

function publish(notice) {
  if (!cfg.SECURE_RECEIVER_URL) return;
  let key, ca;
  try {
    key = parseKey(cfg.MSG_KEY);
    // Trust the local root CA if you made one, otherwise the self-signed test certificate.
    const rootCA = path.join(root, 'certs', 'rootCA.pem');
    ca = fs.readFileSync(fs.existsSync(rootCA) ? rootCA : path.resolve(root, cfg.TLS_CERT_FILE || 'certs/cert.pem'));
  } catch (e) {
    return log('secure_publish_failed', { correlationId: notice.correlationId, error: 'secure channel not configured' });
  }
  sendSecure({ url: cfg.SECURE_RECEIVER_URL, ca, token: cfg.RECEIVER_TOKEN, key, notice })
    .then((r) => log(r.status === 200 ? 'secure_publish_ok' : 'secure_publish_failed', { correlationId: notice.correlationId, status: r.status }))
    .catch((e) => log('secure_publish_failed', { correlationId: notice.correlationId, error: e.code || 'network error' }));
}
module.exports = { publish };
