# Week 18 - Final Demonstration, Defense and Viva (E3)

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

## 1. Evidence map (course outcome -> artifact)
| Course outcome | Artifact | Where |
|---|---|---|
| Integration and automation design | workflow boundary, trigger decision, status flows | `docs/WEEK13_NOTES.md`, `server/scheduler.js` |
| Secure implementation | controls table, data minimization, encrypted hand-off | `docs/WEEK14_NOTES.md`, `server/secure/` |
| Testing and hardening | traceability, defects, regression | `docs/WEEK15_NOTES.md`, `server/api-test.js`, `flutter_web/test/` |
| Performance, reliability, deployment | workload models, health, drill, rollback | `docs/WEEK16_NOTES.md`, `docs/DEPLOYMENT.md`, `server/load-test.js`, `server/failure-drill.js` |
| UAT, evaluation, architecture | UAT log, alternatives, handover | `docs/WEEK17_NOTES.md`, `docs/openapi.yaml` |
| Working web solution | Flutter Web app | `flutter_web/lib/`, `docs/USER_MANUAL.md` |

## 2. Demonstration script (about 8 minutes, controlled data)
Prepare: API and web app running, receiver running (optional), browser at desktop width, `evidence/` cleared of old logs. Rehearse twice.
| Min | Action | Show / say | Expected |
|---|---|---|---|
| 0-1 | Open `/health` and the app as Student | the system is up, roles exist | `status: ok` |
| 1-2 | Student creates an application | form validation (try an empty name first) | clear message, then created |
| 2-3 | Student submits documents | status chips change | status `submitted` |
| 3-4 | Staff rejects one document with a note, student resubmits | correction loop | status `needs_correction`, then `submitted` |
| 4-5 | Staff accepts all | automation assigns a reviewer within a few seconds | `under_review` |
| 5-6 | Reviewer decides; switch to Student | decision visible only after `decided`; reviewer hidden | student sees result only |
| 6-7 | New application with "Permanent failure"; staff Manual queue -> Resolve | failure path and human recovery | item appears, then clears |
| 7-8 | Show `evidence/app.log` for one correlation id; run `node server/secure/secure-test.js` | audit trail with no personal data; 14 / 14 | clean log, all PASS |
**Backup path if something fails live:** recorded screen capture of the same flow, `evidence/demo-output.txt`, and screenshots in `docs/screenshots/`. Say plainly what failed, then continue with the backup.

## 3. Architecture and security defense: questions to be ready for
Know the answer in your own words and the file to open.
| Question | Open | Key points |
|---|---|---|
| Why a scheduler loop and not a timer per application? | `scheduler.js` | timers are lost on restart; a deadline passing is not an event; easy to test with a simulated clock |
| What happens when delivery fails? | `scheduler.js` `processNotice`, `sender.js` | transient: retry with backoff (max 3); permanent: straight to manual queue; workflow never blocked |
| Why is the decision never in a notification or a log? | `sender.js` `MESSAGES`, `server.js` | confidentiality; the student must sign in to see it |
| What does the receiver get and why only that? | `secure/sender.js` `minimize` | data minimization: only `noticeKind` and `applicationId` |
| Why AES-GCM and what is the header (AAD) for? | `secure/crypto.js` | encryption + tamper detection; header changes break the tag |
| How do you stop replay and old messages? | `secure/receiver.js` | message-id cache and 60-second timestamp window |
| What is your biggest security weakness? | `server/auth.js`, `docs/LOGIN_AND_DATABASE.md` | (After the login update.) Login, hashed passwords, expiring signed tokens and ownership checks are in. Remaining: no password reset, the lock-out counter is in memory, CORS is open for local testing, token is kept only in browser memory. Say how you would fix each |
| Why 401 vs 403 vs 409 vs 422? | `server.js` | not identified / not allowed / wrong state / bad data |
| How do you know the system works after a change? | `api-test.js`, `secure-test.js`, `flutter test`, smoke test | repeatable regression set |
| Is it production ready? | Week 16 section 11 | No. Name the five blockers |
| Why this architecture and what would change it? | Week 17 section 5 | A for scope, B for a pilot; volume or 24/7 need would change it |

## 4. Individual viva: show you can change it
Be able to do each of these live, then rerun the affected test.
| Change an examiner might ask | Files to touch | Test to rerun |
|---|---|---|
| Add a new scholarship with its documents | `server/config.js`, `flutter_web/lib/api.dart` (dropdown list) | `api-test.js`, `flutter test` |
| Change the reminder to 5 days before the deadline | `.env` (`MISSING_ITEM_LEAD_MS`) | `demo.js` |
| Allow only 2 delivery attempts | `.env` (`MAX_ATTEMPTS`) | `demo.js` case 2 |
| Add a new notification kind | `sender.js` (`MESSAGES`), `scheduler.js` | `api-test.js`, `demo.js` |
| Explain one failing test and how you'd debug it | `api-test.js`, `evidence/*.log` | the test itself |

Fill in your contribution so it matches what you can truly explain:
| Part | I wrote / changed | I can explain and modify it? (yes / partly / no) |
|---|---|---|
| Scheduler and retry | | |
| API routes and validation | | |
| Secure hand-off | | |
| Flutter screens | | |
| Tests and evidence | | |
| Documentation | | |
Study any "partly" or "no" row before the viva.

## 5. AI assistance and sources (edit so it is true)
Write a short, honest statement as your course policy requires: which tools helped with what (for example, converting the Appointment project to Project 9, drafting notes), what you changed or verified yourself, and which libraries and references you used. Keep it in the README.

## 6. Final reflection (write this yourself, in your own words)
- Which decision had the greatest effect on reliability or security, and what evidence changed or confirmed your view?
- Which failure or limitation was hardest to reproduce, and how would you improve the test?
- Which part can you explain and modify independently? Name the file.
- What must an authorized maintainer verify before broader use, and why is it outside the current evidence?
- One professional or ethical point from this work (for example, protecting student data, honest limits, acknowledging help).

## 7. Final submission checklist
- [ ] `git ls-files` shows no `.env`, `.pem`, key, `build/` or `.dart_tool/`
- [ ] Fresh clone runs from the README: `flutter pub get`, `flutter test`, `node server/api-test.js`
- [ ] All evidence files regenerated from your own runs, with failures kept
- [ ] Screenshots show the Scholarship app (no Appointment screens), at desktop and narrow width
- [ ] `docs/USER_MANUAL.md` screenshots added
- [ ] Notes for Weeks 13-18 have the blank "Your result" and "Actual" cells filled in
- [ ] UAT log filled in with real testers and findings
- [ ] Reflection and AI statement written by you
- [ ] Demo rehearsed twice, backup recording ready
