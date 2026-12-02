# Week 16 - Performance, Reliability and Deployment Evaluation

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

Environment for this evaluation: **development / test only** (your own computer, fictional data, mock delivery).
Record before you start: date, OS, `node -v`, `flutter --version`, git commit (`git rev-parse --short HEAD`).
Fill the blank cells from your own runs. Keep failed runs in the record.

## 1. Scope and non-goals
Evaluate whether the integrated workflow can be configured, monitored, recovered and maintained safely in a controlled test environment.
Non-goals: real users, real documents, real email/SMS, internet exposure, production claims.

## 2. Workload models
| | Model A: ordinary office use | Model B: deadline peak |
|---|---|---|
| Virtual users | 5 at the same time | 50 at the same time |
| Journeys per user | 10 | 10 |
| One journey | create application -> submit 2 documents -> list applications (every 10th journey adds one invalid request) | same |
| Total requests | about 205 | about 2050 |
| Can prove | normal use stays fast and error-free; the API handles the expected workflow | how latency and errors change under 10x concurrency; whether anything breaks first |
| Cannot prove | real-world capacity, network or TLS cost, browser rendering time, long-run stability, behaviour with a real database | the same, plus real peak size and real user behaviour |

Run: `node server/load-test.js > evidence/load-test-output.txt`
The test runs the API in the same process over plain HTTP, so results are **optimistic**. Use them to compare A with B and to spot gross problems, not to claim capacity.

## 3. Hypotheses (written before you run it)
- H1: Model B p95 latency is higher than Model A, because 50 users share one Node process.
- H2: There are no unexpected responses in either model (every request returns the status the test expects).
- H3: Latency rises as stored applications grow, because `GET /applications` returns every application and has no pagination.
Add your own hypothesis before running if you have one.

## 4. Results (from your run)
| Metric | Model A | Model B |
|---|---|---|
| Requests | | |
| Unexpected responses | | |
| p50 / p95 / p99 / max (ms) | | |
| Requests per second | | |
| `/health` status after the run | | |

## 5. Interpretation (keep these three apart)
- **Observed facts** (numbers only, no opinions):
- **Reasoned conclusions** (what the numbers suggest, and whether H1-H3 held):
- **Recommendations** (what to change or test next):

## 6. Health and monitoring
`GET /health` needs no login and returns no personal data:
`status` (`ok` or `degraded`), `env`, `uptimeSeconds`, `scheduler.lastTickAt`, `queue.waiting`, `queue.manualHandling`.
It answers **503 `degraded`** if the scheduler is running but has not completed a run in three tick intervals.

| Signal | Where | Meaning | Action |
|---|---|---|---|
| `status` is `degraded` | `/health` | scheduler stuck or stopped | restart the server, check `evidence/app.log` |
| `queue.manualHandling` > 0 | `/health`, Manual queue screen | a notice could not be delivered | staff handle it, then Resolve |
| `queue.waiting` keeps growing | `/health` | delivery slower than arrivals | check delivery and retry settings |
| `delivery_failed_will_retry`, `routed_to_manual_handling` | log | delivery trouble | see above |
| `secure_publish_failed` | log | secure receiver unreachable | check receiver, certificate, key |

Check it: `curl -k https://localhost:3000/health` (the `-k` is only because of the self-signed test certificate).

## 7. Safe failure drill
Run: `node server/failure-drill.js > evidence/failure-drill-output.txt`

| | |
|---|---|
| Failure introduced | the secure receiver is unreachable (nothing listens on the target port) |
| Prediction (made before running) | each hand-off fails and logs `secure_publish_failed`; notices still become `sent`; the application is unchanged; nothing crashes; the log has no key, token or student name |
| Actual result | |
| Safe? | |
| Improvement and re-test (if the actual differs) | |

## 8. Configuration and environment separation
| Setting | development | test | staging | Rule |
|---|---|---|---|---|
| `APP_ENV` | development | test | staging | never `production` for this prototype |
| `DEMO_MODE` | true | true | false | the server refuses to start if `APP_ENV=production` and `DEMO_MODE=true` |
| `SECURE_RECEIVER_URL` | empty or local | local | test receiver | HTTPS only |
| `MSG_KEY`, `RECEIVER_TOKEN` | local test values | separate values | separate values | different per environment, never committed |
| Flutter `API_BASE` | default `https://localhost:3000` | `--dart-define` | `--dart-define` | not a secret, but never a production address here |

Only `.env.example` (no secrets) is in the repository. `.env`, `certs/` and `*.pem` are git-ignored.
Check yourself: `git ls-files` must not list `.env`, any `.pem` or any key.

## 9. Rollback and recovery rehearsal
Full steps are in `docs/DEPLOYMENT.md`. Rehearse and record:
| Step | Done (date) | Result |
|---|---|---|
| Tag the known-good version (`git tag week16-good`) | | |
| Introduce a harmless bad change (for example a wrong port in `.env`) and confirm `/health` or start-up fails | | |
| Roll back (`git checkout week16-good` or restore `.env`) and restart | | |
| Confirm `/health` is `ok` and `node server/api-test.js` passes | | |
| Recovery after a restart: confirm in-memory data is gone and explain the impact | | |

## 10. Decision record
| Question | Choice | Alternative | Why not the alternative |
|---|---|---|---|
| How are timed jobs run? | scheduler loop inside the API process | separate worker or operating-system cron | more moving parts and deployment steps than a bounded prototype needs; the loop is easy to test with a simulated clock |
| Where is data kept? | in memory | database | no setup or secrets to manage, but data is lost on restart (see section 11) |
| How is health shown? | one `/health` endpoint | external monitoring tool | enough for a controlled test; alerting would need an external tool |

## 11. Readiness statement
Role authorized to accept: the instructor / course reviewer, standing in for the scholarship office head.

**Conditionally ready for controlled test use with fictional data. Not production ready.**
Blockers before any real use:
1. Real authentication (roles are still a plain header).
2. Persistent storage (data is lost on restart).
3. Real notification delivery and a trusted TLS certificate.
4. Pagination for `GET /applications`.
5. Alerting on `/health` and log review.
Add anything your own evidence shows.

## 12. Evidence index
| File | What it shows |
|---|---|
| `evidence/load-test-output.txt` | both workload models |
| `evidence/failure-drill-output.txt` | prediction vs actual for the failure |
| `evidence/api-test-output.txt` | regression: 32 / 32 PASS expected |
| `evidence/app.log`, `evidence/load-test.log` | structured logs |
| `docs/screenshots/` | Flutter states at desktop and narrow width |
