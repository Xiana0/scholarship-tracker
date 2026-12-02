# User Manual - Scholarship Requirement Tracker

Test system with fictional data only. Take each screenshot from your own running app and save it in `docs/screenshots/`.

## Start
1. Start the API (`node server/server.js`) and the web app (`flutter run -d chrome`).
2. Open the app. Use the role menu at the top right: **Student**, **Staff** or **Reviewer**.
   ![Role menu](screenshots/01-role-menu.png)

## Student
**Create an application**
1. Open **New**.
2. Type the student name, choose a scholarship, and press **Pick deadline** to choose a date and time.
3. Press **Create application**. A message says it was created and the list opens.
   ![New application](screenshots/02-new-application.png)

**Submit documents**
1. On **Applications**, find your application. Each required document has a status chip.
2. Press **Submit** next to a document marked `missing` or `rejected`. If staff rejected a document, read the correction note beside it first.
   ![Submit document](screenshots/03-submit-document.png)
3. When every document is submitted, the status changes to `submitted`.

**See the result**: when the status is `decided`, the application shows the decision.

## Staff
1. Choose **Staff**. On **Applications**, documents marked `submitted` have **Accept** and **Reject** buttons.
2. **Reject** asks for a correction note (required). **Accept** needs no note.
   ![Staff validation](screenshots/04-staff-validate.png)
3. When every document is accepted, the system assigns a reviewer automatically within a few seconds.
4. **Manual queue** lists notifications the system could not deliver. Contact the student another way, then press **Resolve** and write what you did.
   ![Manual queue](screenshots/05-manual-queue.png)

## Reviewer
1. Choose **Reviewer**. Only applications under review (or already decided) appear.
2. Press **Approve** or **Decline**, add an optional note, and press **OK**.
   ![Reviewer decision](screenshots/06-reviewer-decision.png)

## Messages you may see
| Message | What to do |
|---|---|
| Name is required. / Use 80 characters or fewer. | fix the name |
| Please choose a scholarship. | pick one from the list |
| Choose a future deadline. / Deadline must be in the future. | pick a later date |
| You do not have permission for this action. | switch to the right role |
| Cannot reach the server... | check the API is running, then **Try again** |

## Demo option (for testing only)
On the New form, "Demo: simulated notification delivery" can simulate a temporary or permanent delivery failure. The permanent failure appears in the staff Manual queue.
