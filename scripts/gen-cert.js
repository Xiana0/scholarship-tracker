// Makes a local, self-signed TEST certificate for https://localhost (valid 30 days, fictional).
//   node scripts/gen-cert.js            -> writes certs/key.pem and certs/cert.pem
// Needs OpenSSL. On Windows it is included with Git:  C:\Program Files\Git\usr\bin\openssl.exe
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function genCert(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const key = path.join(outDir, 'key.pem'), cert = path.join(outDir, 'cert.pem');
  const args = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '30',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'];
  for (const bin of ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe']) {
    try { execFileSync(bin, args, { stdio: 'ignore' }); return { key, cert }; } catch { /* try next */ }
  }
  throw new Error('OpenSSL not found. Install Git for Windows (it includes OpenSSL) and try again.');
}
module.exports = { genCert };
if (require.main === module) {
  const out = genCert(path.join(__dirname, '..', 'certs'));
  console.log('Created', out.key, 'and', out.cert, '(private key: never commit it)');
}
