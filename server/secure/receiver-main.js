// Start the receiver:  node server/secure/receiver-main.js   (needs the settings in .env, see .env.example)
const fs = require('fs');
const cfg = require('../config');
const { parseKey } = require('./crypto');
const { createReceiver } = require('./receiver');
const { log } = require('../logger');

const key = parseKey(cfg.MSG_KEY);
if (!cfg.RECEIVER_TOKEN) throw new Error('RECEIVER_TOKEN is not set');
const tls = { key: fs.readFileSync(cfg.TLS_KEY_FILE), cert: fs.readFileSync(cfg.TLS_CERT_FILE) };
const { server } = createReceiver({ key, token: cfg.RECEIVER_TOKEN, tls });
server.listen(cfg.RECEIVER_PORT, () => log('receiver_started', { port: cfg.RECEIVER_PORT, https: true }));
