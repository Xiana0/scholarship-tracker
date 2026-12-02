# User Manual - Scholarship Requirement Tracker

Test system with fictional data only. Take each screenshot from your own running app and save it in `docs/screenshots/` (the screenshots of the earlier design are out of date, so retake them).

## Start and sign in
1. Start the API (`node server/server.js`) and the web app (`flutter run -d chrome`).
2. Sign in with the username and password your scholarship office gave you. In the demo, tap one of the **Demo accounts** buttons to fill the form (password `Demo-Pass-2026`), then press **Sign in**.
   ![Sign in](screenshots/01-sign-in.png)
3. Your name and role are at the top right. Open that menu and choose **Sign out** when you are done. You are also signed out automatically after an hour.

## Student
**Create an application**
1. Open **New application**.
2. Choose a scholarship and press the **Deadline** field to choose a date and time. Your name comes from your account.
3. Press **Create application**. A message says it was created and the list opens.
   ![New application](screenshots/02-new-application.png)

**Submit documents**
1. On **My applications**, find your application. The progress bar shows where it is (Documents, Staff check, Review, Decision) and each required document shows its state. Applications that need something from you are listed first under **Needs your action**.
2. Press **Submit** next to a document marked **Not submitted**, or **Submit again** next to one marked **Needs fixing**. If staff rejected a document, read their note under it first.
   ![Submit document](screenshots/03-submit-document.png)
3. When every document is submitted, the status changes to **With staff**.

**See the result**: when the status is **Decided**, the application shows whether it was approved or declined. You never see who reviewed it or their notes.

You only ever see your own applications.

## Staff
1. Sign in as staff. On **All applications**, documents marked **Submitted, waiting for staff** have **Accept** and **Reject** buttons. Applications with documents to check are listed first.
2. **Reject** asks for a correction note (required). **Accept** needs no note.
   ![Staff validation](screenshots/04-staff-validate.png)
3. When every document is accepted, the system assigns a reviewer automatically within a few seconds.
4. **New application** lets staff create an application for a walk-in student (type their name).
5. **Manual queue** lists notifications the system could not deliver. Contact the student another way, then press **Mark as handled** and write what you did.
   ![Manual queue](screenshots/05-manual-queue.png)

## Reviewer
1. Sign in as a reviewer. **Assigned to you** lists only the applications the system assigned to you.
2. Press **Approve** or **Decline**, add an optional note, and confirm.
   ![Reviewer decision](screenshots/06-reviewer-decision.png)

## Messages you may see
| Message | What to do |
|---|---|
| Wrong username or password. | check both and try again; the same message is shown for an unknown username on purpose |
| Too many wrong passwords. Try again in N seconds. | wait, then try again |
| Your session has expired / ended. Please sign in again. | sign in again |
| Name is required. / Use 80 characters or fewer. | (staff form) fix the name |
| Please choose a scholarship. | pick one from the list |
| Choose a future deadline. / Deadline must be in the future. | pick a later date |
| You do not have permission for this action. | sign in with an account that has the right role |
| Cannot reach the server... | check the API is running, then **Try again** |

## Demo option (for testing only)
On the New application form, open **Demo options** to choose a simulated notification delivery. It can simulate a temporary or permanent delivery failure. The permanent failure appears in the staff Manual queue.
