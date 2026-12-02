# Week 14 - Secure Integration (SA8 and IA5)

> **Update:** after this week the project gained real login and a SQLite database (see `docs/LOGIN_AND_DATABASE.md`). Statements below about the `x-role` header and in-memory storage describe the project as it was at this point; they are kept as the record of that week.
**Project 9 - Scholarship Requirement Tracker**

## 1. Scope (bounded secure exchange)
| Item | Decision |
|---|---|
| Actors | Scheduler / sender, notification receiver, scholarship staff (reads protected logs) |
| Trigger | A notice (missing-item reminder, deadline alert, status update) is delivered by the Week 13 scheduler |
| Trusted inputs | The scheduler's notice record (application data was validated by the API) |
| Validation | Receiver checks size, API token, JSON shape, authenticity, freshness, replay, payload shape |
| Steps | minimize -> encrypt -> send over HTTPS -> verify -> store minimized record -> log |
| Outputs | Receiver `inbox` record; structured log lines |
| Dependencies | Node `crypto` (AES-256-GCM), Node `https`, OpenSSL (test certificate only) |
| Non-goals | Real SMS/email, key rotation, real user login, production certificates |

## 2. Data classification and minimization
| Field | Sensitivity | Sent to receiver? | Why |
|---|---|---|---|
| studentName | personal | **No** | receiver does not need it |
| scholarship, document names, correction notes | personal / internal | **No** | not needed |
| decision (approved / declined) and reviewer | confidential | **No** | never leaves the API; students see it only after `decided` |
| noticeKind, applicationId | internal | Yes (encrypted) | needed to identify the notice |
| MSG_KEY, RECEIVER_TOKEN, TLS private key | secret | never | live only in `.env` / `certs/` (git-ignored) |

## 3. Controls and why each one exists
| Control | Where | Protects against |
|---|---|---|
| HTTPS for the API and the receiver | `server.js`, `receiver.js` | eavesdropping and tampering on the network |
| Protected configuration | `config.js`, `.env`, `.env.example` (no secrets), `.gitignore` | secrets in source control |
| Server-side input validation | `server.js` | bad or hostile input (the form check is only a convenience) |
| Role-based authorization (401 / 403) | `roleOf()` in `server.js` | a student validating documents or recording decisions |
| State checks (409) | `server.js` | illegal transitions, e.g. deciding before review |
| Data minimization and role-based views | `minimize()`, `view()` | leaking names, reviewer or decision |
| Safe logging | `logger.js` | secrets or personal data in logs (IDs and states only) |
| AES-256-GCM message encryption | `crypto.js` | confidentiality **and** tamper detection (header bound as AAD) |
| API token compared in constant time | `safeEqual()` | unauthorized senders, timing attacks |
| Timestamp window and message-id cache | `receiver.js` | expired and replayed messages |
| Size limit (4 KB) | `receiver.js` | oversized-body abuse |

Cryptography is used only where there is a protection objective: encryption + authentication for the notice (confidentiality, integrity), a shared token for sender identity, and no custom algorithms.

## 4. Sequence diagram (trust boundary = the network)
```mermaid
sequenceDiagram
  participant S as Scheduler / Sender
  participant N as Network (untrusted)
  participant R as Receiver
  S->>S: minimize notice (drop name, scholarship, decision)
  S->>S: encrypt with MSG_KEY (AES-256-GCM, header as AAD)
  S->>N: HTTPS POST /messages + x-api-token
  N->>R: (encrypted twice: TLS + payload)
  R->>R: check size, token, shape
  R->>R: decrypt + verify tag (reject if altered / wrong key)
  R->>R: check timestamp window, then replay cache
  R-->>S: 200 OK or safe error code
  R->>R: log ids only (never payload, key, token)
```

## 5. Acceptance criteria and adverse tests (`node server/secure/secure-test.js`)
| # | Criterion | Test |
|---|---|---|
| 1 | Valid message returns 200; receiver stores only `applicationId` and `noticeKind` | HAPPY 1-2 |
| 2 | Missing or wrong token returns 401 | ADVERSE 1-2 |
| 3 | Any changed ciphertext or header field returns 400 | ADVERSE 3-4 |
| 4 | Same message id twice: second returns 409 | ADVERSE 5 |
| 5 | Message older than 60 s returns 400 | ADVERSE 6 |
| 6 | Wrong key returns 400 | ADVERSE 7 |
| 7 | Body over 4 KB returns 413 | ADVERSE 8 |
| 8 | Malformed JSON returns 400 | ADVERSE 9 |
| 9 | Client that does not trust the certificate refuses to connect | ADVERSE 10 |
| 10 | Logs contain no key, token, name or decision | LOG CHECK |

Expected: 14 / 14 PASS. Record your own run in `evidence/secure-test-output.txt` (`node server/secure/secure-test.js > evidence/secure-test-output.txt`).
Live demo: set `SECURE_RECEIVER_URL`, run `receiver-main.js` and `server.js`, create an application, then compare `notice_sent`, `secure_publish_ok` and `secure_message_accepted` by correlation id.

## 6. Residual risk
| Risk | Status |
|---|---|
| Roles come from a plain `x-role` header, so anyone can claim any role | **Open.** This is not real authentication. Next step: login with signed, expiring tokens |
| One shared key and token, no rotation | Accepted for the prototype |
| Receiver replay cache and inbox are in memory | Accepted; lost on restart |
| Self-signed test certificate | Test only; production needs a trusted certificate |
| CORS allows any origin | Local testing only; restrict in deployment |
| Mocked delivery, in-memory data | Accepted prototype limitations |
