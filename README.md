# Scholarship Requirement Tracker (PFEBSIT 002, Project 9)

Backend: Node.js 18+, no packages to install. Frontend: Flutter Web (`flutter_web/`).

Workflow: application setup -> document submission -> staff validation -> reviewer assignment -> review decision,
with automation for missing-item reminders, deadline alerts, review assignment and safe status notices.

## Run
```
copy .env.example .env             # Windows   (cp on Mac/Linux)
node scripts/gen-cert.js           # local TEST certificate -> certs/ (git-ignored)
node server/server.js              # HTTPS API + scheduler on https://localhost:3000
node server/demo.js                # evidence: reminders, retry, permanent failure, deadline closure, review assignment
node server/api-test.js            # evidence: 32 API checks
node server/secure/secure-test.js  # evidence: 14 secure-exchange checks (10 adverse), self-contained
node server/load-test.js           # Week 16: two workload models (office use, deadline peak)
node server/failure-drill.js       # Week 16: safe-failure drill (secure receiver unreachable)
curl -k https://localhost:3000/health   # Week 16: health check
```
Flutter: `cd flutter_web && flutter pub get && flutter test && flutter run -d chrome`

## Secure hand-off (optional, live)
```
node scripts/gen-secrets.js        # prints MSG_KEY and RECEIVER_TOKEN: paste into .env
```
Set `SECURE_RECEIVER_URL=https://localhost:3443/messages` in `.env`, run `node server/secure/receiver-main.js`
in one terminal and `node server/server.js` in another. Only `noticeKind` and `applicationId` are sent (encrypted).

## Roles (demo header `x-role`)
| Role | Can do |
|---|---|
| student | create an application, submit / resubmit documents |
| staff | validate documents, handle the manual queue |
| reviewer | see applications under review, record the decision |

## Notes
- `.env.example` has no secrets; `.env`, `certs/` and `*.pem` are git-ignored. Do not zip or upload them.
- Roles are a demo `x-role` header, not real authentication. Delivery is mocked; storage is in memory. Not production-ready.
- Docs: `docs/WEEK13_NOTES.md` to `docs/WEEK18_NOTES.md`, `docs/DEPLOYMENT.md` (runbook), `docs/USER_MANUAL.md`, `docs/openapi.yaml` (API reference).
- AI assistance: acknowledge how you used it here, as your course policy requires.
