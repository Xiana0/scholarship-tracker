// Prints fresh random secrets to paste into your .env file (never commit .env).
const crypto = require('crypto');
console.log('MSG_KEY=' + crypto.randomBytes(32).toString('base64'));
console.log('RECEIVER_TOKEN=' + crypto.randomBytes(24).toString('hex'));
console.log('AUTH_SECRET=' + crypto.randomBytes(32).toString('hex'));
