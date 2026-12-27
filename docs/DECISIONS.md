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
