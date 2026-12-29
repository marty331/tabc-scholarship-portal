# Decisions

Record each answer here with who decided it. The spec is in [SPEC.md](SPEC.md).

## Decided

| Date | Decision | Decided by |
|---|---|---|
| 2026-12-22 | TEST is owned by a club Google Workspace account | Project builder |
| 2026-12-22 | Functions run from the script editor (`setupSheet`, `loadSampleData`, `clearSampleData` and the test helpers) are limited to the script owner instead of using `requireAdmin_()`. `setupSheet` has to run before any admin is listed | Project builder |
| 2026-12-22 | Milestone 1 sample data is invented counselors and coaches only. Fake applicants come in Milestone 3 | Project builder |

## Build choices to confirm

The spec does not settle these. Each can be changed.

| Choice | Why |
|---|---|
| Email is sent with `MailApp`, not `GmailApp` | It needs permission only to send. `GmailApp` needs full access to the mailbox |
| `setupSheet` renames the empty first tab of a new Sheet | Otherwise there would be eight tabs. Nothing is deleted |
| `setupSheet` fills placeholders in TEST and leaves values blank in LIVE | LIVE cannot open until TABC fills in every setting |
| Every setting in the spec's table counts as required | The spec closes the public pages when "a required setting" is blank, without listing which ones |
| Dates in Settings need a time, such as `2027-02-15 23:59` | Google Sheets treats a date alone as midnight, so the site would close a day early |
| `active` in People accepts `TRUE` or `Yes`. Blank means not active | The spec does not name the values |
| `EMAIL_MODE` must match `ENV`, or email stops | Prevents TEST from emailing real people |
| Extra files: `shared/Page.js`, `shared/Styles.html`, `public/ApplyScript.html`, `test/` and `clasp/` | Page helpers, shared styling, local tests and the TEST script IDs |
| TEST values not given in the spec: cycle `2027`, 50 resume emails a day, contact `scholarships@example.com` | Placeholders only |

### Milestone 2

| Choice | Why |
|---|---|
| Answers save only when the student presses Save, Next or Back | The spec says changes happen only when a person presses a button |
| A draft can hold an essay over 500 words. Submit refuses it | Test 2.5 submits a 501-word essay, so it has to be saved first |
| `startOrResume` takes the scholarship checkbox as a second value | The server must check every required field |
| After closing, the Start page still sends links to existing applicants. New addresses get the same reply but no application | The page never reveals who has applied |
| At the daily email limit, new applications are not created | The student could not receive the link |
| Students see "submitted" whatever the later status is | A decision such as Not eligible should come from TABC, not from an old link |
| The signature does not have to match the Name field | The spec says only "typed full name" |
| `{{summary}}` holds the date, planned school, coach, counselor and private link | Keeps full answers out of email |
| Limits: student ID 20 characters, college and major 200, essay 10,000 characters. Other scholarships uses `LONG_TEXT_MAX` | The spec gives none |
| Phone numbers are stored as 10 digits, without punctuation | The spec asks for 10 digits |
| Starting an application adds a History row. Saving a draft does not | The spec lists status changes, admin edits, emails and awards |

### Milestone 3

| Choice | Why |
|---|---|
| Admins cannot edit, move or mark a draft Not eligible. They can add notes and resend its link | The spec gives each row one writer, and a draft belongs to the student |
| `moveStatus` does not start references, give awards or undo awards and results yet | Starting references sends emails (Milestone 4). Awards and results are Milestone 5 |
| From Not eligible, an application can go back to the status it had before, or an earlier one | The spec says only that an admin can move it back |
| While the full scholarship answer is Yes, an application can only go to Draft, Submitted or Not eligible | Status rule 1 applies to every move |
| While on hold, an application cannot move past In KISD References | Status rule 3 says an admin clears the hold or marks the student Not eligible |
| Moving to Draft also clears `submittedAt`. The cleared signature is kept in History | A draft has not been submitted. Nothing disappears silently |
| Moving to Draft is allowed after the close date, with a warning that the student cannot save until the dates change | The spec does not say. **Confirm with TABC** |
| Admins can correct pages 1 to 3 and the email address, with a required reason. Page 4 counts as essays | The spec allows "student details, not essays or the signature" |
| Coach and counselor can be edited only while Submitted | Later changes need a new link, which is `changeReference` in Milestone 4 |
| Any admin can edit or delete any note. A deleted note is hidden and its row stays | The Notes tab has a `deletedAt` column. The spec does not limit who |
| Added `getProgramNotes()`, which is not in the spec's function list | The Program notes page needs a way to load its notes |
| Sample applicants use IDs like `TABC-SAMPLE-0001`. `clearSampleData` also removes their History | They never use up real applicant IDs, and can be reloaded cleanly |
| `SampleData.js` writes statuses directly | It is TEST only, and fills every status at once |
| Resend on a record covers the application link and the confirmation | Reference requests arrive in Milestone 4 |

### Milestone 4

| Choice | Why |
|---|---|
| Changing or waiving a reference works only while In KISD References | The spec does not say. An admin can move the application back first |
| A submitted form can be replaced, but not waived. Its answers stay in the Sheet | The spec waives only "a missing reference" |
| Verifying again keeps submitted and waived forms, even if the coach or counselor was edited in between. Use Change to ask someone new | Status rule 6: "References already submitted are kept" |
| Verifying again sends the same link to the same person, and a new link if the person or their email changed | Moving back to Submitted only pauses a link |
| After `REFERENCES_CLOSE`, an unanswered link shows the plain "does not work" message. A submitted form can still be read | The spec says an expired link shows one plain message |
| A paused or waived link says the form is not accepting answers right now | The spec's `loadReference` refuses only unknown and replaced links |
| Every coach question is required. The final comment is optional. Written answers can be 1,500 characters | The spec marks only the comment as optional, and gives no limit |
| The coach form says 1 is lowest and 5 is highest | The spec does not say which end is better. **Confirm with TABC** |
| A hold stays until an admin clears it, even if a new counselor answers Yes | Status rule 3 |
| While the full scholarship answer is Yes, finished references do not move the application on | Status rule 1 |
| Reminders count calendar days in Central time, go out at about 8 a.m., and always leave at least one day between them | The spec does not give an hour |
| A reminder that fails to send is not counted, and is tried on the next run | The person never received it |
| The form does not save until Submit | The spec gives references no draft |
| A mistake in `COACH_QUESTIONS`, such as a repeated key, counts as an unfilled setting | The coach form could not be shown. It also closes the public site, like any other blank setting |
| The staff project asks for permission to manage timers | `installTriggers` needs it |

### Milestone 5

| Choice | Why |
|---|---|
| Full print shows the whole record, with notes and history | The spec lists notes and history as hidden only in redacted print. **Confirm with TABC** |
| Role and sport, planned college and other scholarships are hidden in redacted print | The spec's placeholder until TABC decides |
| Redacted print also hides the student's email, student ID and phone, and the parents' emails, when they appear in an answer | Test 5.4 expects no matches anywhere in the PDF |
| Every part of a coach's or counselor's name is hidden, including people who were replaced | A last name alone still identifies them |
| Titles such as Coach and Mr, and single initials, are not hidden by themselves | Hiding "coach" or "a" would damage most essays |
| Matching ignores capitals and accents, and also catches a plural s | "The Smiths" and "Jose" for "José" still identify a student |
| A single packet's page title is its applicant ID. A group's is "TABC packets" | The browser uses the title as the PDF name |
| An address that does not say `mode=full` prints redacted | The safer choice if a link is damaged |
| Extra words to hide are separated by commas or new lines, and cannot be set on a draft | The spec gives no format. A draft belongs to the student |
| Memorial awards are given only from Ready for Review, and results only from In Committee Scoring | The status table |
| Opening the committee round skips anyone with a full scholarship or a hold, and says how many | Status rules 1 and 3 |
| Undo uses `moveStatus`, needs a reason, and returns only to the status just before. It also works for Not selected | Status rule 7. The spec lists no separate undo function |
| An award can be undone even if the full scholarship answer is Yes | That is the usual reason to undo one |
| The spec has no award email, so none is sent | Announcing winners is out of scope |

## Open items

None of these stop the build. TEST uses the placeholder. Replace each one before LIVE opens.

| TABC still needs to supply | Placeholder in TEST | Answer | Decided by |
|---|---|---|---|
| Eligibility rules and permitted uses of the award | "[Eligibility wording from TABC]" | | |
| Student statement, accuracy statement, terms and conditions | "[Statement from TABC]", version `DRAFT-1` | | |
| Coach questions | Three 1-to-5 ratings and one short comment | | |
| Counselor list, head coach list by sport, admin list | Invented people at `@example.com` | | |
| Open, close and reference dates | Wide-open dates in the TEST Settings tab | | |
| Reminder timing | Every 5 days, 3 at most | | |
| Applicant ID format | `TABC-<cycle>-0001` | | |
| Length of the four answers before the essay | 1,500 characters each | | |
| Whether redacted print shows role and sport, planned college and other scholarships | Hidden | | |
| Who may waive a missing reference | Any admin | | |
| Email wording | Plain drafts, to be reviewed by the student | | |
| Whether the student ID is needed | Collected, as in TABC's notes | | |
| Whether the GitHub repository is private and owned by the club, as the spec requires | It is currently under `marty331` | | |
