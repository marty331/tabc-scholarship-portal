# TABC scholarship portal: build spec

Dec 21, 2026 · Marty Ballard

*Transcribed from the PDF. If the two differ, the PDF is right.*

## What to build

Build a scholarship portal where senior athletes, trainers and managers apply, two school staff members respond, and club admins run the process. It uses Google Apps Script, one Google Sheet and Gmail.

This spec is the source of truth for the build. Where it differs from the TABC High-Level Design, follow this spec. Where it is silent, ask before inventing a rule.

**In scope:** the application, the admin dashboard and record, the eligibility check, counselor and coach forms, reminders, print views and recording awards.

**Not in scope:** online committee scoring, score averages, file uploads, payments, and announcing winners. Committee scoring is on paper.

### Rules that never bend

1. **Real applicant data stays in LIVE.** It never goes into TEST, GitHub, a screenshot or an AI chat.
2. **The server decides.** Every date, permission, word limit and required field is checked in server code, even if the page also checks it.
3. **Every staff function starts with `requireAdmin_()`.** Every public function starts by checking a private link token, except starting an application.
4. **Helper functions end in an underscore.** Apps Script does not let a web page call those directly.
5. **Opening a link never changes anything.** Email scanners open links too. Changes happen only when a person presses a button.
6. **Typed text is always shown as text.** Use `<?= ?>` in templates and `textContent` in page scripts. Never use `innerHTML` with anything a person typed.
7. **Nothing disappears silently.** Every status change, admin edit, email and award adds a History row.

## Architecture

The public and staff projects are separate, so the public site never contains admin code.

| | Public project | Staff project |
|---|---|---|
| Used by | Students, counselors, coaches | TABC admins |
| Access | Private emailed link, no sign-in | Club Google sign-in, on the admin list |
| Does | Application and reference forms; resume, confirmation and hold emails | Dashboard, records, print, awards; reference emails and daily reminders |
| Safeguard | Contains no admin code | Every function checks for an admin |

Both use one Google Sheet per environment, with the tabs Applications, References, Notes, History, Settings, People and Templates. Live data sits in a Shared Drive that only admins can open.

In LIVE, both projects run as the club role account, which is why each one must check who is asking.

## Repository and environments

One private GitHub repository, owned by the club, holds both projects. Shared code lives once and is copied into each project by a build script.

```
tabc-scholarship-portal/
  README.md
  package.json
  docs/       SPEC.md, DECISIONS.md
  shared/     Config.js, Sheet.js, Settings.js, Status.js,
              Validate.js, History.js, Email.js
  public/     appsscript.json, Main.js, Applicant.js,
              Reference.js, and one .html file per page
  staff/      appsscript.json, Main.js, Auth.js, Admin.js,
              Print.js, Reminders.js, Setup.js, SampleData.js,
              and one .html file per page
  scripts/    build.mjs
  dist/       built files (not committed)
```

`build.mjs` copies `shared/` plus `public/` into `dist/public`, and `shared/` plus `staff/` into `dist/staff`. A live build leaves out `SampleData.js`.

| Command | What it does |
|---|---|
| `npm run build` | Builds both projects into `dist/` |
| `npm run push:public` | Builds, then sends the public project to TEST |
| `npm run push:staff` | Builds, then sends the staff project to TEST |

**Not in GitHub:** `.clasprc.json`, `node_modules/`, `dist/`, the LIVE `clasp` settings, staff lists, and any Sheet export.

### Deployment settings

| Setting in `appsscript.json` | Public project | Staff project |
|---|---|---|
| `executeAs` | `USER_DEPLOYING` | `USER_DEPLOYING` |
| `access` | `ANYONE_ANONYMOUS` | `DOMAIN` |
| `timeZone` | `America/Chicago` | `America/Chicago` |

These values are listed in Google's manifest reference.

### TEST and LIVE

Each environment has its own Sheet, public project and staff project. The code is identical. Only Script Properties differ.

| Script Property | TEST | LIVE |
|---|---|---|
| `ENV` | `TEST` | `LIVE` |
| `SHEET_ID` | The TEST Sheet | The LIVE Sheet |
| `PUBLIC_URL`, `STAFF_URL` | TEST web app addresses | LIVE web app addresses |
| `EMAIL_MODE` | `REDIRECT` | `SEND` |
| `TEST_INBOX` | One shared test address | Not set |

In `REDIRECT` mode every email goes to `TEST_INBOX`, with the intended recipient in the subject line. If `ENV` is missing, the code stops with an error.

The student works in TEST. A TABC adult publishes to LIVE from the club role account.

## Data

The Sheet has seven tabs. Column names below are exact, and row 1 of each tab holds them. Code finds columns by name, never by position.

### Applications: one row per applicant

| Columns | Notes |
|---|---|
| `applicantId` | `TABC-<cycle>-<4 digits>`, assigned at start, never reused |
| `cycle`, `status`, `rev` | `rev` goes up by 1 on every save |
| `createdAt`, `updatedAt`, `submittedAt` | ISO date and time |
| `resumeToken` | Private link key |
| `fullName`, `studentId`, `email`, `phone` | `email` is trimmed and lowercase |
| `parent1Name`, `parent1Email`, `parent2Name`, `parent2Email` | Contact only, not consent |
| `athleticsGrades` | For example `9,10,11,12` |
| `participation` | JSON list, for example `[{"role":"Manager","sport":"Football"}]` |
| `coachId`, `counselorId` | A `personId` from People |
| `collegePlan`, `collegeAccepted`, `major` | `collegeAccepted` is `Yes` or `No` |
| `fullScholarship`, `otherScholarships` | `fullScholarship` is `Yes` or `No` |
| `honors`, `activities`, `proudest`, `memory`, `essay` | Long text |
| `noAiAt`, `accuracyAt`, `termsAt` | Time each box was checked at submission |
| `termsVersion`, `signatureName`, `signedAt` | Which wording was signed, by whom, when |
| `holdReason` | Filled when a reference answers "no" |
| `notEligibleReason` | Filled by an admin |
| `maskWords` | Extra words to hide in redacted print |
| `award`, `awardedAt` | Award name and time |

### References: one row per request

| Columns | Notes |
|---|---|
| `referenceId`, `applicantId`, `role` | `role` is `COUNSELOR` or `COACH` |
| `personId`, `personName`, `personEmail` | Copied from People when sent |
| `token`, `status` | `SENT`, `SUBMITTED`, `REPLACED` or `WAIVED` |
| `sentAt`, `lastReminderAt`, `reminderCount` | Used by the reminder job |
| `academicEligible`, `weightedGpa`, `behaviorEligible` | Counselor only |
| `coachAnswers` | Coach only, JSON by question key |
| `comment`, `attestedAt`, `submittedAt` | Both roles |

### Other tabs

| Tab | Columns |
|---|---|
| Notes | `noteId`, `scope` (an applicant ID or `PROGRAM`), `author`, `createdAt`, `text`, `editedAt`, `deletedAt` |
| History | `eventId`, `at`, `actor`, `applicantId`, `action`, `field`, `oldValue`, `newValue`, `reason` |
| Settings | `key`, `value`, `description` |
| People | `personId`, `role` (`COUNSELOR`, `COACH` or `ADMIN`), `name`, `email`, `sport`, `active` |
| Templates | `key`, `subject`, `body` |

People has one coach row per coach per sport. The sport list on the form comes from the active coach rows.

### Reading and writing safely

- **Write only the cells that changed.** Never write a whole application row back.
- **Lock every write** with `LockService.getScriptLock()`. This lock is scoped to one script, so do not rely on it to coordinate the public and staff projects.
- **Give each row one writer.** The public project writes applications only while they are `DRAFT`, and references only while they are `SENT`. The one exception is a submitted reference, which may fill `holdReason` or move the application to `READY_FOR_REVIEW`.
- **Look up the row by ID immediately before writing.** Never remember a row number between requests.
- **Check `rev` on draft saves.** If it does not match, refuse and ask the student to reload. This protects work open in two tabs.
- **Store typed text as text.** Add a leading apostrophe when writing, so `=1+1` is not run as a formula and `00123` keeps its zeros. Reading the value back must return exactly what was typed.
- **Nobody sorts, deletes or inserts rows** in the LIVE Sheet while the program is open. Use filter views instead.

## Statuses and moves

An application always has exactly one of nine statuses. `Status.js` holds this table, and no other code may set a status directly.

| Status | Shown as | Can move forward to | Moved by |
|---|---|---|---|
| `DRAFT` | Draft | `SUBMITTED` | Student submits |
| `SUBMITTED` | Submitted | `IN_REFERENCES`, `NOT_ELIGIBLE` | Admin decides eligibility |
| `NOT_ELIGIBLE` | Not eligible | None | Admin can move it back |
| `IN_REFERENCES` | In KISD References | `READY_FOR_REVIEW`, `NOT_ELIGIBLE` | System or admin |
| `READY_FOR_REVIEW` | Ready for Review | `AWARDED_MEMORIAL`, `IN_COMMITTEE`, `NOT_ELIGIBLE` | Admin |
| `AWARDED_MEMORIAL` | Awarded: Memorial | None | Admin can undo |
| `IN_COMMITTEE` | In Committee Scoring | `AWARDED_OTHS`, `NOT_SELECTED`, `NOT_ELIGIBLE` | Admin records paper results |
| `AWARDED_OTHS` | Awarded: OTHS ABC | None | Admin can undo |
| `NOT_SELECTED` | Not selected | None | Admin can undo |

### Rules

1. **Full scholarship blocks an application.** Answering "Yes" stops submission. If it comes up later, an admin sets `fullScholarship` to `Yes` and marks the student Not eligible. The award functions refuse anyone whose value is `Yes`.
2. **References move the application automatically** to `READY_FOR_REVIEW` when each role is `SUBMITTED` or `WAIVED` and `holdReason` is empty.
3. **A "no" from the counselor holds the application.** It stays `IN_REFERENCES` with `holdReason` filled, and admins are emailed. An admin clears the hold with a reason, or marks the student Not eligible.
4. **Admins can move an application back** to any earlier status, or forward past a step, with a required reason. Rule 1 still applies.
5. **Moving back to `DRAFT`** reopens the form, clears the signature and checkboxes, and emails the student a resume link. The student must sign again.
6. **Moving back to `SUBMITTED`** pauses unanswered reference links. References already submitted are kept. Verifying again sends only what is missing.
7. **Undoing an award** clears `award` and `awardedAt`, and returns the application to the status before the award.

## Public project

Applicants, counselors and coaches use this project without signing in. Their private link is their key.

### Pages

| Page | Address | What it does |
|---|---|---|
| Start or resume | no parameters | Shows the deadline, scholarship rules and permitted uses; takes an email |
| Application | `?p=apply&t=<token>` | Five form pages, a review page, then Submit |
| Confirmation | same link, after submitting | Applicant ID, print button, read-only answers |
| Reference | `?p=ref&t=<token>` | Counselor or coach form, based on the token |

A bad or expired link shows one plain message and the club's contact address. It never says why the link failed.

### Application fields

| Page | Column | Label | Input and rule |
|---|---|---|---|
| Start | not stored | I am not receiving a full academic or athletic scholarship | Checkbox; required to continue |
| Start | `email` | Email | Valid email |
| 1 | `fullName` | Name | Required, up to 100 characters |
| 1 | `studentId` | Student ID | Required; keep leading zeros |
| 1 | `phone` | Phone | Required, 10 digits |
| 1 | `parent1Name`, `parent1Email` | Parent #1 name and email | Required |
| 1 | `parent2Name`, `parent2Email` | Parent #2 name and email | Optional; both or neither |
| 2 | `athleticsGrades` | Years participated in athletics at OTHS | Checkboxes 9, 10, 11, 12; at least one |
| 2 | `participation` | How did you take part? | Pick Athlete, Trainer or Manager, then a sport; "Add another" for more |
| 2 | `coachId` | Head coach | Pick one. Note: "If you took part in more than one sport, select just one head coach" |
| 2 | `counselorId` | OTHS counselor | Pick one |
| 3 | `collegePlan` | What school are you planning to attend in the fall? | Required |
| 3 | `collegeAccepted` | Have you been accepted? | Yes or No |
| 3 | `major` | Major or career field of interest | Required |
| 3 | `fullScholarship` | Are you receiving a full academic or athletic scholarship? | Yes or No; Yes blocks Submit |
| 3 | `otherScholarships` | List any academic and/or athletic scholarships you are receiving | Required; "None" is fine |
| 4 | `honors` | List academic and/or athletic honors/awards received in HS | Required; "None" is fine |
| 4 | `activities` | List extracurricular activities you participated in during HS (including work experience and/or community service) | Required; "None" is fine |
| 4 | `proudest` | From the list above, what accomplishments are you most proud of and why? | Required |
| 4 | `memory` | What is your favorite OTHS memory and why? | Required |
| 4 | `essay` | Elaborate on how participating in OTHS Athletic program(s) have shaped your character and how those experiences will contribute to your success in future endeavors. | Required, 500 words or less, live count |
| 5 | `noAiAt` | I did not use AI to write my application | Checkbox, required |
| 5 | `accuracyAt` | Accuracy statement | Checkbox, required |
| 5 | `termsAt` | I agree to the terms and conditions of the scholarship program | Checkbox, required |
| 5 | `signatureName` | Signature of applicant | Typed full name |
| 5 | `signedAt` | Date of application | Set by the server |

Page 4 tells students not to include their own name or their coach's name. Page 5 shows the student statement and the terms above the checkboxes.

**Saving a draft** checks only length and format, so a student can save half-finished work. **Submitting** checks everything and lists every problem at once.

**Counting words:** trim the text, split on spaces and line breaks, and count the pieces. The page and the server use the same rule.

### Reference fields

Both forms show the student's name, applicant ID, graduation year and sport. Graduation year comes from the CYCLE setting. The forms never show the application.

| Form | Column | Question |
|---|---|---|
| Counselor | `academicEligible` | Academic eligibility met? Yes or No |
| Counselor | `weightedGpa` | Weighted GPA, a number from 0 to 6 |
| Counselor | `behaviorEligible` | Behavior eligibility met? Yes or No |
| Coach | `coachAnswers` | TABC's character and work-habits questions |
| Both | `comment` | Optional comment. Ask them not to use the student's name |
| Both | `attestedAt` | The information I entered is accurate to the best of my knowledge |

### Functions a page may call

| Function | Does | Refuses when |
|---|---|---|
| `startOrResume(email)` | Creates or finds the application, then emails the link | Applications are closed, for a new applicant |
| `loadApplication(token)` | Returns that student's own data | Token is unknown |
| `saveDraft(token, rev, fields)` | Saves the listed fields and returns the new `rev` | Not `DRAFT`, `rev` differs, a field is not on the form, or closed |
| `submitApplication(token, rev, signoff)` | Validates, signs, changes status, sends the confirmation | Anything is missing, `fullScholarship` is Yes, or closed |
| `loadReference(token)` | Returns the form and the student's main identifiers | Token is unknown or `REPLACED` |
| `submitReference(token, answers)` | Saves the form, then applies status rules 2 and 3 | Not `SENT`, past the deadline, or the application is not `IN_REFERENCES` |

- `startOrResume` always shows "Check your email", whether or not the address is known. It sends one email per address every 10 minutes at most, and stops at the daily limit in Settings.
- Submitting twice returns the same confirmation. It never creates a second record or email.
- Tokens come from two `Utilities.getUuid()` values joined together. They never appear in History or in the browser console.

## Staff project

Only club admins use this project. They sign in with their club Google account.

`requireAdmin_()` reads `Session.getActiveUser().getEmail()` and looks for an active `ADMIN` row in People. A blank or unknown email is refused.

### Pages

| Page | Shows | Actions |
|---|---|---|
| Dashboard | Count per status; a list with ID, name, sport, counselor, coach, status, hold flag and last update | Filter by status, search by name or ID, open a record |
| Applicant record | Every answer, both references, notes, history | All actions in the next table |
| Print | Full or redacted, one applicant or all in a status | Print or save as PDF from the browser |
| Program notes | Notes for the whole cycle | Add, edit, delete |
| Settings check | Whether each required setting, person and template is filled in | Link to the Sheet, where admins make the changes |

### Functions a page may call

| Function | Does |
|---|---|
| `getDashboard(filter)` | Returns the list and counts, without essays or tokens |
| `getApplication(applicantId)` | Returns one full record, without tokens |
| `verifyEligibility(applicantId)` | Moves to `IN_REFERENCES` and sends both reference emails |
| `markNotEligible(applicantId, reason)` | Moves to `NOT_ELIGIBLE` |
| `editApplication(applicantId, changes, reason)` | Corrects student details, not essays or the signature; not available on drafts |
| `changeReference(applicantId, role, personId, reason)` | Replaces the request and sends a new link; the old link stops working |
| `waiveReference(applicantId, role, reason)` | Marks a missing reference `WAIVED`, then applies status rule 2 |
| `clearHold(applicantId, reason)` | Clears `holdReason`, then applies status rule 2 |
| `moveStatus(applicantId, toStatus, reason)` | Moves back or forward under the status rules |
| `resendEmail(applicantId, kind)` | Resends the resume link, confirmation or a reference request |
| `addNote`, `editNote`, `deleteNote` | Changes notes; the old text stays in History |
| `getPrintView(mode, applicantIds)` | Returns full or redacted print pages |
| `setMaskWords(applicantId, words)` | Saves extra words to hide in redacted print |
| `awardMemorial(applicantId, awardName)` | Moves to `AWARDED_MEMORIAL`; each Memorial award can be held by one person |
| `openCommitteeRound()` | Moves everyone in `READY_FOR_REVIEW` to `IN_COMMITTEE`, after a confirmation |
| `recordResult(applicantId, result)` | Moves to `AWARDED_OTHS` or `NOT_SELECTED` |

### Functions run from the script editor or a timer

| Function | Does |
|---|---|
| `setupSheet()` | Creates missing tabs and columns; never deletes anything |
| `installTriggers()` | Creates the daily reminder timer, once |
| `sendReminders()` | Emails references that are due. A timer has no signed-in admin, so this skips `requireAdmin_()`. It takes no input, returns nothing, and sends only reminders that are due |
| `loadSampleData()`, `clearSampleData()` | TEST only; stop with an error if `ENV` is not `TEST` |

`loadSampleData()` creates at least two fake applicants in every status. Names are clearly invented, and emails end in `@example.com`.

### Redacted print

`Print.js` holds a list of fields to **show**. A field missing from the list stays hidden, so a new field can never leak by accident.

| Shown | Hidden | Hidden until TABC decides |
|---|---|---|
| Applicant ID, grades in athletics, accepted or not, major, honors, activities, proudest, memory, essay, counselor answers, coach answers, comments | Name, student ID, email, phone, parents, coach, counselor, signature, notes, history | Role and sport, planned college, other scholarships |

In the shown text, the system replaces these words with `[removed]`:

- each part of the student's and parents' names
- the coach's and counselor's names
- anything in `maskWords`

The original answers do not change. An admin still reads every packet, because no list catches everything. The page title and PDF name use the applicant ID only.

## Emails and settings

Admins change wording and dates in the Sheet, without touching code.

### Email templates

| Template key | Sent to | When | Words filled in |
|---|---|---|---|
| `RESUME_LINK` | Student | Starts or asks to resume | `{{applicantId}}`, `{{link}}`, `{{deadline}}` |
| `SUBMITTED` | Student | Submits | `{{name}}`, `{{applicantId}}`, `{{summary}}` |
| `REOPENED` | Student | Admin moves back to Draft | `{{name}}`, `{{link}}`, `{{reason}}` |
| `COUNSELOR_REQUEST` | Counselor | Eligibility verified | `{{personName}}`, `{{name}}`, `{{link}}`, `{{deadline}}` |
| `COACH_REQUEST` | Head coach | Eligibility verified | `{{personName}}`, `{{name}}`, `{{link}}`, `{{deadline}}` |
| `REFERENCE_REMINDER` | Counselor or coach | Reminder is due | `{{personName}}`, `{{name}}`, `{{link}}`, `{{deadline}}` |
| `HOLD_ALERT` | Active admins | A counselor answers "no" | `{{applicantId}}`, `{{staffLink}}` |

`HOLD_ALERT` carries only the applicant ID. An admin opens the record to see the reason.

If an email fails, the saved data stays saved. The code adds an `EMAIL_FAILED` row to History, and the record shows a Resend button.

### Settings

| Key | Meaning |
|---|---|
| `CYCLE` | Year used in applicant IDs |
| `APPLICATIONS_OPEN`, `APPLICATIONS_CLOSE` | When students can start, save and submit |
| `REFERENCES_CLOSE` | When reference links stop working |
| `REMINDER_AFTER_DAYS`, `REMINDER_MAX` | Days between reminders, and how many to send |
| `MAX_START_EMAILS_PER_DAY` | Safety limit on resume emails |
| `CONTACT_EMAIL` | Shown on error pages and used for replies |
| `ELIGIBILITY_TEXT`, `PERMITTED_USES_TEXT` | Start page wording |
| `STATEMENT_TEXT`, `ACCURACY_TEXT`, `TERMS_TEXT`, `TERMS_VERSION` | Page 5 wording and its version |
| `COACH_QUESTIONS` | JSON list of key, label and type (`RATING_1_TO_5` or `TEXT`) |
| `LONG_TEXT_MAX` | Character limit for the four answers before the essay |
| `MEMORIAL_AWARDS` | JSON list of the two award names |

Open and close times use Central time. If a required setting is blank, the public pages show "Applications are not open".

## Acceptance tests

A milestone is finished when every test in its table passes in TEST. Use the test number in pull requests.

### Milestone 1: Foundation

| Test | Do this | Expect |
|---|---|---|
| 1.1 | Run `setupSheet()` twice | Seven tabs, no duplicates, nothing lost |
| 1.2 | Open the public link on a phone, signed out | The Start page opens |
| 1.3 | Open the staff link as an admin | The dashboard greets you by email |
| 1.4 | Open it as a club user who is not an admin, then with a personal account | Both are refused |
| 1.5 | Open it while signed in to a personal and a club account | It works, or the page explains how to switch |
| 1.6 | Send a test email to an `@example.com` address | It arrives in `TEST_INBOX`, showing the intended recipient |
| 1.7 | Save `=1+1`, `00123` and `<b>hi</b>`, then read them back | Exactly what was typed |
| 1.8 | Set `ENV` to `LIVE` in a scratch copy and run `loadSampleData()` | It refuses |

### Milestone 2: Applicant

| Test | Do this | Expect |
|---|---|---|
| 2.1 | Start, fill in page 1, close the browser, return by email link | Everything is there |
| 2.2 | Start twice with the same email | One application, same ID |
| 2.3 | Change one character in the link | Refused with the plain message |
| 2.4 | Open one draft in two tabs, save in both | The second save asks for a reload |
| 2.5 | Submit with blanks and a 501-word essay | Every problem is listed; nothing is submitted |
| 2.6 | Answer Yes to a full scholarship | Submit is blocked, with the reason |
| 2.7 | Add Manager for one sport and Athlete for another | Both are saved |
| 2.8 | Submit, then press Submit again | One confirmation, one email |
| 2.9 | Submit from two devices at the same moment, as two students | Two records, two IDs |
| 2.10 | Set the close date to yesterday, then save and submit | Both are refused by the server |
| 2.11 | From the public page console, call a staff function by name | It does not exist |

### Milestone 3: Admin core

| Test | Do this | Expect |
|---|---|---|
| 3.1 | Load sample data | Counts match the rows in the Sheet |
| 3.2 | Search by name and by ID | The right applicant appears |
| 3.3 | Mark one applicant Not eligible without a reason | Refused until a reason is given |
| 3.4 | Move a submitted application back to Draft | Form reopens; signature and checkboxes are cleared |
| 3.5 | Edit a phone number | History shows old value, new value, who and when |
| 3.6 | Edit and delete a note | The old text is in History |
| 3.7 | Inspect what the dashboard sends to the browser | No tokens and no essays |

### Milestone 4: References

| Test | Do this | Expect |
|---|---|---|
| 4.1 | Verify eligibility | Two emails, two different links |
| 4.2 | Open a reference link | Main identifiers only, no answers from the application |
| 4.3 | Submit both, all Yes | Moves to Ready for Review |
| 4.4 | Submit a counselor form with one No | Stays put, shows a hold, admins are emailed |
| 4.5 | Change the coach | Old link refused, new link works |
| 4.6 | Waive a missing coach form | Moves on, with the reason in History |
| 4.7 | Run `sendReminders()` twice | Only due reminders go out, once each |
| 4.8 | Open a submitted reference link | Read-only |

### Milestone 5: Print and awards

| Test | Do this | Expect |
|---|---|---|
| 5.1 | Print all in Ready for Review, full | Each applicant starts on a new page |
| 5.2 | Print redacted for a student whose essay contains their own name | The name shows as `[removed]` |
| 5.3 | Add a new column to Applications and print redacted | The new field does not appear |
| 5.4 | Search the redacted PDF for each sample student's name, email and student ID | No matches |
| 5.5 | Award a Memorial to two people | The second is refused |
| 5.6 | Award someone with `fullScholarship` set to Yes | Refused |
| 5.7 | Undo an award | Returns to the earlier status, with a reason in History |

### Milestone 6: Handoff

| Test | Do this | Expect |
|---|---|---|
| 6.1 | An admin who has never seen the portal follows the runbook | They finish a sample cycle without help |
| 6.2 | Set up the next cycle with a new Sheet | It starts empty; the old Sheet is unchanged |
| 6.3 | Republish the previous version | The site works again |

## Open items

None of these stop the build. Use the placeholder in TEST, and replace it before LIVE opens. The list, with space for answers, is in [DECISIONS.md](DECISIONS.md). Record each answer there with who decided it.
