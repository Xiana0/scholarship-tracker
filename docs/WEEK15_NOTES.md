# Week 15 - Integration Testing and Hardening (IA6)

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

Fill the **Your result** column from your own runs. Keep failures in the record; do not delete them.
Environment: record date, OS, Node version (`node -v`), Flutter version (`flutter --version`).

## 1. Test inventory
| Area | Command | Expected | Your result |
|---|---|---|---|
| Backend API (functional, invalid input, authorization, state) | `node server/api-test.js > evidence/api-test-output.txt` | 32 / 32 PASS | |
| Secure exchange (10 adverse) | `node server/secure/secure-test.js > evidence/secure-test-output.txt` | 14 / 14 PASS | |
| Scheduler scenarios (reliability) | `node server/demo.js > evidence/demo-output.txt` | 5 cases as in Week 13 notes | |
| Flutter widget (state) tests | `cd flutter_web && flutter test > week15-flutter-test-output.txt` | 6 / 6 PASS | |
| End-to-end secure delivery (live) | see README, "Secure hand-off" | `notice_sent` -> `secure_publish_ok` -> `secure_message_accepted`, same correlation id | |

## 2. Traceability (requirement -> test)
| Requirement | Test |
|---|---|
| Application setup validates input | API: missing name, past deadline, unknown scholarship, malformed JSON; Flutter: required fields, 80-char limit |
| Document submit / validate / decide follow the state flow | API: HAPPY chain, submit twice (409), decide before review (409), decide twice (409) |
| Role-based authorization | API: no role (401), student opens manual queue (403), staff submits (403), student validates (403), staff decides (403); Flutter: nav per role |
| Confidential data is hidden | API: student cannot see reviewer or decision before `decided`, no `failMode`/`flags`; Secure test: no name or decision stored or logged |
| Missing-item reminder and deadline alert | `demo.js` case 1 |
| Retry and recovery | `demo.js` case 2 (recovers on attempt 2), case 3 (permanent, manual queue) |
| Deadline closure | `demo.js` case 4 |
| Review assignment | `demo.js` case 5, API: automation assigns reviewer |
| Manual handling | API: permanent failure reaches the queue, staff resolves it |
| Secure exchange | Secure test, all 14 checks |
| UI states | Flutter: empty state; loading and error states are in `AsyncList` (add a test if you have time) |

## 3. Defects found, fixes and regression
Record what **you** find when you run the tests. These two were found while converting the project from Week 13-14:

| ID | Defect | Severity | Fix | Re-test |
|---|---|---|---|---|
| D1 | The reviewer role has a single menu item, but `NavigationRail` and `NavigationBar` need at least two destinations, so the screen would crash | High | Navigation is hidden when a role has fewer than two destinations (`showNav` in `main.dart`) | Flutter test "Reviewer sees only the Applications screen" |
| D2 | The secure sender only trusted `certs/rootCA.pem`, so it failed on a machine that only had `certs/cert.pem` | Medium | `outbox.js` falls back to the configured test certificate | Live end-to-end run |

Regression: after each fix, rerun every command in section 1 and keep the new output next to the old one.

## 4. Hardening already in place
Server-side validation on every route; 401 / 403 / 409 / 422 error codes; no stack traces or internals in responses (`SERVER_ERROR`); bounded retries; manual-handling path; HTTPS; encrypted, authenticated, expiring, replay-protected messages; size limit; logs without secrets or personal data.

## 5. Known limitations (carry into Week 16-17)
- Roles are an `x-role` header, not real authentication (highest priority to fix).
- In-memory data and in-memory receiver state are lost on restart.
- Delivery is mocked; documents are names, not uploaded files.
- No concurrency or load testing yet (Week 16).

## 6. Evidence files
`evidence/api-test-output.txt`, `evidence/secure-test-output.txt`, `evidence/demo-output.txt`, `evidence/app.log`, `flutter_web/week15-flutter-test-output.txt`, plus screenshots of the Flutter flows in `docs/screenshots/`.
