# Week 13 - Automation Foundation (SA7)

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

## 1. Workflow boundary
**Actors:** student (applicant), scholarship staff, reviewer.
**In scope:** application setup, document submission, staff validation (accept / reject with correction note), automatic reviewer assignment, review decision, missing-item reminders, deadline alerts, safe status notices, bounded retries, manual queue for permanent delivery failures, structured logs.
**Out of scope:** real email/SMS (delivery is mocked), real file uploads (a "document" is a named requirement marked submitted), real login (demo `x-role` header until the security week), real student data (fictional only).

## 2. Trigger decision
A **time-based scheduler** (`server/scheduler.js`) runs every `TICK_MS` (5 s) and does two jobs:
1. **Scan applications:** close applications whose deadline passed with items still missing, queue a missing-item reminder 3 days before the deadline, queue a deadline alert 1 day before, assign a reviewer to applications that are `ready_for_review`.
2. **Deliver queued notices** with bounded retries.

*Why:* reminders, deadlines and retries are all time-driven, and a scan survives a server restart. 
*Alternative considered:* one timer per application (or an event only when a document changes). Rejected because timers are lost on restart and an event cannot fire when nothing happens (a deadline passing). The tick approach is also easy to test with a simulated clock (`server/demo.js`).

User actions (submit, validate, decide) are **event-driven** inside the API; the scheduler only handles what depends on time.

## 3. Status flows
```
Application:
open -> submitted -> ready_for_review -> under_review -> decided
open / submitted -> needs_correction  (staff rejected a document)  -> open / submitted (student resubmits)
open / needs_correction -> closed_incomplete  (deadline passed with items still missing)

Notice (notification):
pending -> sent
pending -> retrying -> sent
pending / retrying -> needs_review (permanent error OR retries used up) -> resolved (staff)
```

## 4. Retry and recovery policy
| Error kind | Example | Action |
|---|---|---|
| TRANSIENT | network timeout | retry, max 3 attempts total, wait 30 s then 2 min |
| PERMANENT | invalid contact | no retry, go straight to `needs_review` |
| Retries exhausted | 3rd attempt fails | `needs_review` |

Staff clear the manual queue with `POST /notices/:id/resolve` plus a note. Values live in `server/config.js` / `.env`.
A failed notification never blocks the application workflow.

## 5. API contract
Base URL `https://localhost:3000`. Errors use `{ "error": { "code", "message" } }`. Role is sent in the `x-role` header.

| Method and path | Role | Purpose | Success | Errors |
|---|---|---|---|---|
| `POST /applications` | student, staff | set up an application | 201 | 400 INVALID_JSON, 401, 403, 422 VALIDATION |
| `GET /applications` | any | list (reviewers see only review-stage items) | 200 | 401 |
| `POST /applications/:id/documents` | student | submit or resubmit a document | 200 | 401, 403, 404, 409 INVALID_STATE, 422 |
| `POST /applications/:id/validate` | staff | accept or reject a submitted document | 200 | 401, 403, 404, 409, 422 |
| `POST /applications/:id/decide` | reviewer | record the decision | 200 | 401, 403, 404, 409, 422 |
| `GET /manual-queue` | staff | notices that need human handling | 200 | 401, 403 |
| `POST /notices/:id/resolve` | staff | close a manual item | 200 | 401, 403, 404, 409 |

Create request: `{ "studentName": "Ana Sample", "scholarship": "Academic Excellence Grant", "deadline": "2026-12-20T09:00:00Z" }`
(`failMode`: `none` / `transient` / `permanent` is for demo only and is ignored unless `DEMO_MODE=true`.)

## 6. Safe notification of status
Notice text is generic (see `MESSAGES` in `server/sender.js`): it says there is an update and asks the student to sign in. It never contains a decision or a document's review result. Students only see the decision after the application is `decided`, and never see the reviewer. The decision is also never written to the logs.

## 7. Structured logs
One JSON object per line in `evidence/app.log`: `ts`, `event`, `correlationId`, `applicationId`, `noticeId`, `attempt`, `errorKind`.
Events: `application_created`, `document_submitted`, `document_accepted`, `document_rejected`, `status_changed` (from, to, actor), `notice_queued`, `notice_sent`, `delivery_failed_will_retry`, `routed_to_manual_handling`, `role_notified`, `review_assigned`, `decision_recorded`, `manual_handling_resolved`. Only IDs and states are logged, never names, documents or decisions.

## 8. Flutter Web screen flow
1. **Applications** - cards with status chip, deadline and a row per required document; buttons depend on the role (student: Submit; staff: Accept / Reject; reviewer: Approve / Decline). Has loading, error (with retry) and empty states.
2. **New** (student, staff) - validated form; shows server errors.
3. **Manual queue** (staff) - undeliverable notices with a Resolve button.

## 9. Acceptance criteria
| # | Criterion | Check |
|---|---|---|
| 1 | Valid application returns 201 | `api-test.js` HAPPY cases |
| 2 | Invalid input returns 400 / 422 and nothing is created | ADVERSE 1-4, 8, 12, 17 |
| 3 | Unauthenticated returns 401, wrong role returns 403 | ADVERSE 5, 6, 9, 11, 16 |
| 4 | Illegal state change returns 409 | ADVERSE 10, 13, 14, 18 |
| 5 | Missing-item reminder and deadline alert are queued once, inside their windows | `demo.js` case 1 |
| 6 | Transient failure recovers on retry 2 | `demo.js` case 2 |
| 7 | Permanent failure goes to the manual queue after 1 attempt | `demo.js` case 3, `api-test.js` |
| 8 | Deadline passed with items missing closes the application | `demo.js` case 4 |
| 9 | Fully accepted application is assigned a reviewer | `demo.js` case 5, `api-test.js` |

## 10. Evidence (run, then read the files)
`node server/demo.js > evidence/demo-output.txt` and `node server/api-test.js > evidence/api-test-output.txt`.
Record expected and actual for each case from your own run, including any failures.

| Case | Expected | Actual |
|---|---|---|
| 1 Reminder then deadline alert | `missing_items` sent (1 attempt), later `deadline_alert` sent | see `evidence/demo-output.txt` |
| 2 Transient failure | first attempt fails, `sent` on attempt 2 | see `evidence/demo-output.txt` |
| 3 Permanent failure | `needs_review` after 1 attempt, staff notified | see `evidence/demo-output.txt` |
| 4 Deadline passed | `closed_incomplete` | see `evidence/demo-output.txt` |
| 5 Review assignment | `under_review` with a reviewer | see `evidence/demo-output.txt` |
| API checks | 32 / 32 PASS | see `evidence/api-test-output.txt` |

## 11. Maintainability note
Each concern has its own file: `store.js` (data), `scheduler.js` (time-driven rules), `sender.js` (delivery), `notifier.js` (staff alerts), `server.js` (HTTP, validation, roles), `config.js` (settings). The in-memory store can be swapped for a database without touching the scheduler. Known limits: in-memory data is lost on restart; delivery is mocked; roles are a header, not real authentication.
