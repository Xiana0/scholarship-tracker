# Week 17 - UAT, Final Evaluation and Handover (SA9 and AS3)

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

## 1. UAT plan
**Objective:** confirm that representative users can complete the scholarship workflow and that errors and permissions are understandable.
**Environment:** test API (`https://localhost:3000`) and Flutter Web in Chrome, fictional data, `DEMO_MODE=true`. Record the build (`git rev-parse --short HEAD`) and date.
**Testers (real people, not you alone):** ask classmates or family to play each role. Record only first names or labels.
| Tester | Role played | Date |
|---|---|---|
| T1 | Student | |
| T2 | Staff | |
| T3 | Reviewer | |

**Entry criteria:** `api-test.js` 32 / 32, `secure-test.js` 14 / 14 and `flutter test` all pass; `/health` is `ok`.
**Exit criteria:** every scenario run; every High finding fixed and retested, or accepted in writing by the authorized role (the instructor / course reviewer, standing in for the scholarship office head); all other findings have a disposition.

## 2. Scenarios and acceptance criteria
| ID | Role | Steps | Acceptance criterion | Result | Notes |
|---|---|---|---|---|---|
| UAT-01 | Student | New -> fill form -> Create application | Application appears with all required documents marked `missing` | | |
| UAT-02 | Student | Submit every document | Status becomes `submitted` | | |
| UAT-03 | Staff, then Student | Reject one document with a note; student resubmits | Student sees the note; status goes `needs_correction` then back to `submitted` | | |
| UAT-04 | Staff, Reviewer | Accept every document; wait a few seconds | Reviewer is assigned automatically; Reviewer sees the application | | |
| UAT-05 | Reviewer, Student | Record Approve or Decline | Student sees the result only when status is `decided`; student never sees the reviewer | | |
| UAT-06 | Student | Submit the form with an empty name, then a name over 80 characters, then no scholarship | Each case shows a clear message and nothing is created | | |
| UAT-07 | Reviewer / Student | Look for screens or buttons outside the role | Reviewer has no New or Manual queue; student has no Accept / Reject | | |
| UAT-08 | Staff | Create an application with "Permanent failure", wait for the scheduler, open Manual queue, Resolve | Item appears with the error, and Resolve removes it | | |
| UAT-09 | Any | Narrow the browser to phone width | Navigation, forms and buttons stay usable | | |
| UAT-10 | Any | Stop the API and press Refresh | A clear error with **Try again**, no blank screen | | |

## 3. Findings log (add every issue, including ones you decide not to fix)
| # | Scenario | Finding | Severity (High / Med / Low) | Disposition (fix / defer / accept risk / not a defect) | Retest result |
|---|---|---|---|---|---|
| F1 | | | | | |

Rule: do not delete rows. If a fix is made, reference the commit and re-run the affected scenario plus `api-test.js`.

## 4. Final technical evaluation
| Attribute | Evidence in this project | Limitation |
|---|---|---|
| Interoperability | REST + JSON contract in `docs/openapi.yaml`; consistent error shape; tested by `api-test.js` and by the Flutter client | one client, no versioning policy |
| Security | HTTPS, server-side validation, role checks (401 / 403), minimized and encrypted hand-off, safe logs; 14 secure tests | roles are a header, not real login; shared key and token; self-signed certificate |
| Reliability | bounded retries, manual queue, deadline closure, `demo.js` cases, failure drill | in-memory data lost on restart; mock delivery |
| Performance | `load-test.js` models A and B (Week 16) | optimistic in-process results; no pagination |
| Usability | role-specific screens, validation messages, loading / error / empty states, UAT results | tested with few users; accessibility not formally checked |
| Maintainability | small single-purpose files, config in `.env`, OpenAPI, runbook | no database layer yet; in-process scheduler |

Add your own rating or comment per attribute after your UAT and test runs.

## 5. Architecture alternatives
| | A: current (REST API + in-process scheduler + in-memory store) | B: database + separate worker | C: managed workflow / serverless functions |
|---|---|---|---|
| Idea | one Node process does API and timed jobs | API writes to a database; a worker process reads due jobs | cloud queue and functions run each step on events |
| Security | simple; secrets in `.env` | can add DB access control and a secret store | provider-managed identity and secrets; more setup to get right |
| Reliability | restart loses everything | data survives restarts; jobs can be re-run | provider retries and durability built in |
| Simplicity / maintainability | highest for a small team | moderate: more parts to run | lower code, but more configuration and vendor knowledge |
| Cost / effort | none | low to moderate | moderate, may need paid services |
| Testability | easy (simulated clock) | good with test database | harder to test locally |
| Fit to this scope | **best for a bounded course prototype** | best next step for a pilot | possible later, if the office already uses a cloud platform |

**Recommendation (reasoned, from the evidence):** keep A for the course submission; for any pilot move to B, and do real authentication and persistence **before** anything else. Do not choose C unless the owner already runs on a cloud platform and has someone to operate it.
Be ready to say what would change this recommendation (for example, much higher volume or a requirement for 24/7 availability).

## 6. Handover package
| Item | Where |
|---|---|
| API documentation | `docs/openapi.yaml` (open at editor.swagger.io, no data is uploaded if you paste only the file text) |
| Setup, run, test commands | `README.md`, `docs/DEPLOYMENT.md` |
| Example configuration (no secrets) | `.env.example` |
| Test evidence | `evidence/` and Weeks 13-16 notes |
| User guide | `docs/USER_MANUAL.md` |
| Limitations and recovery | Week 15 section 5, Week 16 sections 9 and 11, `docs/DEPLOYMENT.md` |

## 7. Maintenance plan
| Task | Who | When |
|---|---|---|
| Update Node, Flutter and packages; rerun all tests | maintainer | each term or on a security notice |
| Rotate `MSG_KEY` and `RECEIVER_TOKEN`; regenerate certificates | maintainer | each term, and immediately if exposed |
| Review logs and `/health`, clear the Manual queue | scholarship staff | daily during an application period |
| Review scholarship list and required documents in `config.js` | scholarship office | before each intake |
| Re-run the smoke test after every change | whoever changes it | every change |

## 8. Conditional handover statement
This prototype demonstrates the full scholarship-tracking workflow with automation, secure notification hand-off, role-based screens and repeatable tests, using fictional data in a test environment. It is **not** approved for real student data. Before real use an authorized maintainer must add real authentication, persistent storage, real notification delivery, a trusted certificate, pagination and alerting, then repeat UAT.
