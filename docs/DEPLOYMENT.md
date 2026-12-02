# Deployment and Operations Runbook (test environment only)

## Prerequisites
Node.js 18+, OpenSSL (for the test certificate), Flutter SDK with web enabled. No Node packages to install.

## Configure
1. `copy .env.example .env` (Windows) or `cp .env.example .env`.
2. `node scripts/gen-cert.js` creates a local test certificate in `certs/`.
3. Optional secure hand-off: `node scripts/gen-secrets.js`, paste `MSG_KEY` and `RECEIVER_TOKEN` into `.env`, set `SECURE_RECEIVER_URL=https://localhost:3443/messages`.
4. Never commit `.env`, `certs/` or `*.pem`.

## Start
- Receiver (optional): `node server/secure/receiver-main.js`
- API and scheduler: `node server/server.js`  -> `https://localhost:3000`
- Web: `cd flutter_web && flutter run -d chrome` (or add `--dart-define=API_BASE=https://host:3000`)

## Smoke test (after every start or rollback)
1. `curl -k https://localhost:3000/health` -> `"status":"ok"`.
2. `node server/api-test.js` -> 32 / 32 PASS.
3. `node server/secure/secure-test.js` -> 14 / 14 PASS.
4. Open the web app, create an application as Student, and see it listed.

## Roll back
1. Before any change: `git tag known-good`.
2. If the new version misbehaves: stop the server, `git checkout known-good`, restore the previous `.env` if you changed it, start again.
3. Run the smoke test. Record the time, the version and the result.

## Recover
- **Server restarted or crashed:** all applications and notices are lost (in-memory store). Recreate test data. This is a known limitation, not a bug.
- **Notices stuck in the Manual queue:** staff open the Manual queue screen, contact the student another way, and press Resolve with a note.
- **Secure receiver down:** hand-offs log `secure_publish_failed`; the workflow continues. Restart the receiver; new notices will deliver.
- **Certificate or key problem:** regenerate with the scripts and update `.env`. Never reuse a test key outside testing.

## Operational limits
Roles are a header, not real login. Delivery is mocked. Storage is in memory. One process, no clustering. Do not expose this server to the internet.
