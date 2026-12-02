# Deployment and Operations Runbook (test environment only)

## Prerequisites
Node.js 22.13+ (the database is Node's built-in SQLite), OpenSSL (for the test certificate), Flutter SDK with web enabled. No Node packages to install.

## Configure
1. `copy .env.example .env` (Windows) or `cp .env.example .env`.
2. `node scripts/gen-cert.js` creates a local test certificate in `certs/`.
3. `node scripts/gen-secrets.js`, then paste `AUTH_SECRET` into `.env` (without it, sessions are signed with a random secret and everyone is signed out on every restart). For the optional secure hand-off also paste `MSG_KEY` and `RECEIVER_TOKEN` and set `SECURE_RECEIVER_URL=https://localhost:3443/messages`.
4. Accounts: with `DEMO_MODE=true` the first start creates the demo accounts. Otherwise create each one with `node scripts/create-user.js <username> <role> "<Display Name>"` (a random password is printed once).
5. Never commit `.env`, `certs/`, `data/` or `*.pem`.

## Start
- Receiver (optional): `node server/secure/receiver-main.js`
- API and scheduler: `node server/server.js`  -> `https://localhost:3000`
- Web: `cd flutter_web && flutter run -d chrome` (or add `--dart-define=API_BASE=https://host:3000`)

## Smoke test (after every start or rollback)
1. `curl -k https://localhost:3000/health` -> `"status":"ok"`.
2. `node server/api-test.js` -> 55 / 55 PASS, and `node server/db-test.js` -> 8 / 8 PASS (both use throwaway databases).
3. `node server/secure/secure-test.js` -> 14 / 14 PASS.
4. Open the web app, sign in as a student, create an application, and see it listed.

## Roll back
1. Before any change: `git tag known-good`.
2. If the new version misbehaves: stop the server, `git checkout known-good`, restore the previous `.env` if you changed it, start again.
3. Run the smoke test. Record the time, the version and the result.

## Recover
- **Server restarted or crashed:** applications, notices and accounts are kept in `data/scholarship.db`; just start the server again. Reminders already queued are not repeated, and notices that were waiting to be retried continue. People are signed out only if `AUTH_SECRET` is not set.
- **Back up:** stop the server and copy the `data/` folder (the `.db`, `-wal` and `-shm` files together). To start from nothing, stop the server and delete `data/`.
- **Locked out (too many wrong passwords):** the lock lifts by itself after one minute. A forgotten password: create the account again under a new username, or delete `data/` in a test setup.
- **Notices stuck in the Manual queue:** staff open the Manual queue screen, contact the student another way, and press Resolve with a note.
- **Secure receiver down:** hand-offs log `secure_publish_failed`; the workflow continues. Restart the receiver; new notices will deliver.
- **Certificate or key problem:** regenerate with the scripts and update `.env`. Never reuse a test key outside testing.

## Operational limits
Delivery is mocked. SQLite is a single file used by a single process (no clustering). The login lock is kept in memory, so it resets on restart. Passwords cannot be changed from the app yet. Do not expose this server to the internet.
