# Scholarship Requirement Tracker (PFEBSIT 002, Project 9)

Backend: Node.js **22.13+** (built-in SQLite database and password hashing, nothing to `npm install`). Frontend: Flutter Web (`flutter_web/`).

Workflow: application setup -> document submission -> staff validation -> reviewer assignment -> review decision,
with automation for missing-item reminders, deadline alerts, review assignment and safe status notices.

## Run
```
copy .env.example .env             # Windows   (cp on Mac/Linux)
node scripts/gen-cert.js           # local TEST certificate -> certs/ (git-ignored)
node server/server.js              # HTTPS API + scheduler on https://localhost:3000 (creates data/scholarship.db)
node server/demo.js                # evidence: reminders, retry, permanent failure, deadline closure, review assignment
node server/api-test.js            # evidence: 55 API checks (login, roles, ownership, workflow)
node server/db-test.js             # evidence: data survives a restart
node server/secure/secure-test.js  # evidence: 14 secure-exchange checks (10 adverse), self-contained
node server/load-test.js           # Week 16: two workload models (office use, deadline peak)
node server/failure-drill.js       # Week 16: safe-failure drill (secure receiver unreachable)
curl -k https://localhost:3000/health   # Week 16: health check
```
Flutter: `cd flutter_web && flutter pub get && flutter test && flutter run -d chrome`

## Secure hand-off (optional, live)
```
node scripts/gen-secrets.js        # prints MSG_KEY, RECEIVER_TOKEN and AUTH_SECRET: paste into .env
```
Set `SECURE_RECEIVER_URL=https://localhost:3443/messages` in `.env`, run `node server/secure/receiver-main.js`
in one terminal and `node server/server.js` in another. Only `noticeKind` and `applicationId` are sent (encrypted).

## Sign in
With `DEMO_MODE=true` (the default in `.env.example`) the first start creates five fictional demo accounts, all with the password `Demo-Pass-2026`:
`student1` (Ana Reyes), `student2` (Ben Cruz), `staff1` (Maria Santos), `reviewer1` (Dr. Lim), `reviewer2` (Prof. Tan).
Add your own accounts with `node scripts/create-user.js <username> <student|staff|reviewer> "<Display Name>"`.

| Role | Can do |
|---|---|
| student | create their own application, submit / resubmit their own documents, see only their own applications |
| staff | create an application for a walk-in student, validate documents, handle the manual queue, see everything |
| reviewer | see and decide only the applications assigned to them |

Details, design choices and limits: `docs/LOGIN_AND_DATABASE.md`.

## Notes
- `.env.example` has no secrets; `.env`, `certs/` and `*.pem` are git-ignored. Do not zip or upload them.
- Login uses signed, expiring session tokens and scrypt-hashed passwords; data is stored in a SQLite file (`data/`, git-ignored, contains accounts and applications: do not zip or upload it). Delivery is mocked. Not production-ready.
- Docs: `docs/LOGIN_AND_DATABASE.md` (login and database), `docs/WEEK13_NOTES.md` to `docs/WEEK18_NOTES.md` (written before login and the database were added, see the note at the top of each), `docs/DEPLOYMENT.md` (runbook), `docs/USER_MANUAL.md`, `docs/openapi.yaml` (API reference).
- AI assistance: acknowledge how you used it here, as your course policy requires.
