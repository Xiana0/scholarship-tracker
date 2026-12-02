# Login and database (added after Week 18)

Test system, fictional data only. This note covers what was added, why, how it was checked, and what is still missing.

## What changed
| Before | Now |
|---|---|
| Role was a plain `x-role` header: anyone could claim any role | Users sign in with a username and password. The server issues a **signed session token** that expires after 1 hour. The role is read from the user's account in the database, never from the request |
| Data lived in memory and vanished on restart | Data lives in a **SQLite** file (`data/scholarship.db`): accounts, applications, documents, notices and retry state |
| Any student saw every application | **Ownership rules:** a student sees only their own applications, a reviewer only those assigned to them, staff see all |
| Reviewers were two names in a config list | Reviewers are real accounts. The scheduler assigns the one with the fewest active reviews |

## How to use it
- Demo mode creates 5 fictional accounts on first start (password `Demo-Pass-2026`): `student1`, `student2`, `staff1`, `reviewer1`, `reviewer2`.
- Your own accounts: `node scripts/create-user.js <username> <student|staff|reviewer> "<Display Name>"` (a random password is shown once).
- Put `AUTH_SECRET` in `.env` (`node scripts/gen-secrets.js` prints one). Without it, sessions end on every restart.
- Needs **Node 22.13 or newer** because the database is Node's built-in `node:sqlite` (nothing to install).

## Database design
Four tables, created automatically (`server/db.js`):
- `users` (username, display name, role, password hash, token version)
- `applications` (owner, scholarship, deadline, status, assigned reviewer, decision, reminder flags)
- `requirements` (one row per required document, with status and staff note)
- `notices` (type, status, attempts, next attempt time, last error)

Rules the database itself enforces: unique usernames (any capitalisation), roles limited to student / staff / reviewer, and foreign keys (a document cannot belong to a missing application). The reminder flags are stored, so a restart does not send the same reminder twice. Retry state is stored, so a notice that was waiting to retry continues after a restart.

## Login design (`server/auth.js`)
| Decision | Why |
|---|---|
| Passwords hashed with **scrypt** and a random salt per user; the password is never stored or logged | Slow on purpose, so stolen hashes are hard to crack. Built into Node, so no custom cryptography |
| Same message for unknown user and wrong password, and the "unknown user" path does the same amount of work | Stops people discovering which usernames exist |
| After 5 wrong passwords the username is locked for 1 minute (HTTP 429) | Slows password guessing |
| Token = payload + HMAC-SHA256 signature, checked in constant time, 1-hour expiry | A changed token fails the signature check. An old one fails the expiry check |
| Sign out raises the user's "token version", so every token issued earlier stops working | Tokens are normally impossible to cancel; this makes sign out real |
| Someone else's application answers **404**, the same as one that does not exist | The server does not reveal that it exists |
| Logs record user id and role, never the username tried, password or token | A log file must not become a source of secrets |
| Request bodies over 16 KB are refused (413) | Basic protection against oversized requests |

*Alternative considered:* server-side session table instead of signed tokens. Equally valid; signed tokens need no lookup table and keep the API simple. The token-version column gives the one thing tokens normally lack (cancelling them).

## Checks (all repeatable, all use throwaway databases)
| Command | Result | Covers |
|---|---|---|
| `node server/api-test.js` | 55 / 55 | login (valid, wrong password, unknown user, empty, oversized, injection-style input, lockout), sessions (none, tampered, garbage, expired, forged role, sign out), the full workflow, ownership (student A cannot see or change student B's application, reviewer cannot touch an unassigned one), what each role is allowed to see, logs free of secrets |
| `node server/db-test.js` | 8 / 8 | data, retry state and reminder flags survive a restart; the database refuses duplicate usernames and unknown roles |
| `node server/secure/secure-test.js` | 14 / 14 | unchanged |
| `node server/demo.js`, `failure-drill.js`, `load-test.js` | run | updated to use the database and sign in |

One test changed on purpose: "decide before review starts" used to give 409. A reviewer cannot open an unassigned application at all now, so it gives 404 (the 409 "already decided" case is still tested).

The Flutter tests (`cd flutter_web && flutter test`) were rewritten for the new screens. They have not been run in the environment where this was written, so run them yourself and read any error before relying on them.

## What is still not done (be honest about these)
| Limit | Impact | Next step |
|---|---|---|
| Session token is kept in browser memory only | Refreshing the page signs you out | Store it for the tab's lifetime, with care for theft risks |
| No change-password or forgot-password | A forgotten password needs an admin-style fix | Add both, with email verification |
| The login lock is in memory and per username | Resets on restart; someone could lock another person's account for a minute | Per-IP limits and a stored counter |
| `Access-Control-Allow-Origin: *` | Fine for local testing (tokens are in a header, not a cookie), too open for deployment | Allow only the web app's address |
| SQLite = one file, one process | No clustering; back up by copying `data/` | A server database (PostgreSQL) if it ever needs several servers |
| Real files are still not uploaded; delivery is still mocked | Same as before | Out of scope for this prototype |
| The list endpoint has no paging | Large lists get slow | Add `limit` and `cursor` |

## Files
New: `server/db.js`, `server/auth.js`, `server/seed.js`, `server/db-test.js`, `scripts/create-user.js`, this note.
Changed: `server/store.js` (SQLite), `server/server.js` (login, roles, ownership), `server/scheduler.js` (saves state, reviewer accounts), `server/config.js`, `server/api-test.js`, `demo.js`, `load-test.js`, `failure-drill.js`, `scripts/gen-secrets.js`, `.env.example`, `.gitignore`, `docs/openapi.yaml`, README, runbook and user manual, and the whole Flutter app (`flutter_web/lib/*`: sign-in page, redesigned screens).
