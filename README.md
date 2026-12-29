# TABC scholarship portal

Senior athletes, trainers and managers apply, a counselor and a head coach respond, and club admins run the process. It uses Google Apps Script, one Google Sheet and email.

- [docs/SPEC.md](docs/SPEC.md) is the source of truth for the build.
- [docs/DECISIONS.md](docs/DECISIONS.md) records what was decided, by whom, and what TABC still needs to supply.

**Real applicant data never goes in TEST, GitHub, a screenshot or an AI chat.**

## Where things are

| Folder | What it holds |
|---|---|
| `shared/` | Code both projects use. The build copies it into each one |
| `public/` | The site for applicants, counselors and coaches |
| `staff/` | The site for club admins, plus the setup functions |
| `clasp/` | The TEST script IDs |
| `scripts/`, `test/` | The build script and local tests |
| `dist/` | Built files. Never edit these; they are replaced on every build |

| Command | What it does |
|---|---|
| `npm test` | Runs the local tests |
| `npm run build` | Builds both projects into `dist/` |
| `npm run build:live` | Builds both without sample data |
| `npm run push:public` | Builds, then sends the public project to TEST |
| `npm run push:staff` | Builds, then sends the staff project to TEST |

## Set up TEST

Use one club Google Workspace account for every step. A personal Gmail account will not work, because the staff site is limited to the club's domain.

### 1. Create the Sheet and two projects

1. Create a blank Google Sheet named `TABC Portal TEST`. Its ID is the part of the address between `/d/` and `/edit`.
2. At [script.google.com](https://script.google.com), create two projects: `TABC Public TEST` and `TABC Staff TEST`.
3. In each project, open **Project Settings** and copy the **Script ID**. Paste them into `clasp/public.test.json` and `clasp/staff.test.json`.

### 2. Set Script Properties

In **each** project, open **Project Settings > Script Properties** and add:

| Property | Value |
|---|---|
| `ENV` | `TEST` |
| `SHEET_ID` | The Sheet ID from step 1 |
| `EMAIL_MODE` | `REDIRECT` |
| `TEST_INBOX` | One address that should receive every test email |

### 3. Send the code

1. Turn on the Apps Script API at [script.google.com/home/usersettings](https://script.google.com/home/usersettings).
2. Run these in the project folder. Sign in with the same club account.

```
npm install
npx clasp login
npm run push:public
npm run push:staff
```

### 4. Prepare the Sheet

1. Open the staff project in the script editor and refresh the page.
2. Open `Setup`, choose `setupSheet` and press **Run**. Google asks for permission the first time.
3. In the Sheet's **People** tab, add a row for yourself: `personId` is `ADMIN-1`, `role` is `ADMIN`, then your name and club email, and `active` is `TRUE`. Leave `sport` blank.
4. Optional: open `SampleData` and run `loadSampleData` to add invented counselors, coaches and applicants.

### 5. Publish both sites to TEST

1. In each project, choose **Deploy > New deployment > Web app**. Leave the settings as they are, because they come from the code, and press **Deploy**.
2. Copy both web app addresses. In **both** projects, add them as Script Properties `PUBLIC_URL` and `STAFF_URL`.

**After later code changes:** push, then choose **Deploy > Manage deployments > Edit > New version > Deploy**. This keeps the same address. A new deployment would create a different one.

## Milestone 1 checklist

The milestone is finished when every test passes in TEST. `npm test` checks the logic with stand-ins for Google, so it does not replace this list.

- [ ] **1.1** Run `setupSheet` a second time. There are still seven tabs, with no duplicates and nothing lost.
- [ ] **1.2** Open the public address on a phone, signed out. The Start page opens.
- [ ] **1.3** Open the staff address as an admin. The page greets you by email.
- [ ] **1.4** Open it as a club user who is not an admin, then with a personal account. Both are refused. The personal account sees Google's own message.
- [ ] **1.5** Open it while signed in to a personal and a club account. It works, or the page explains how to switch. If Google shows its own error, see below.
- [ ] **1.6** Run `testEmail` in `SampleData`. The email arrives in `TEST_INBOX` with `student@example.com` in the subject.
- [ ] **1.7** Run `testRoundTrip` in `SampleData`. The log says PASS.
- [ ] **1.8** Make a copy of the staff project, set `ENV` to `LIVE` in the copy, and run `loadSampleData`. It refuses. Delete the copy afterwards.

## Milestone 2 checklist

Before you start:

1. Run `npm run push:public` and `npm run push:staff`.
2. In **both** projects, choose **Deploy > Manage deployments > Edit > New version > Deploy**. Until you do, the web address keeps showing the old version.
3. Check that the public project has the `PUBLIC_URL` Script Property. The emailed links are built from it.
4. In the staff project, run `loadSampleData` if the People tab has no sample coaches and counselors.

Use only invented information. Emails go to `TEST_INBOX`. Each address gets at most one link every 10 minutes, so use a new one, such as `student2@example.com`, for each fresh start.

- [ ] **2.1** Start with `student1@example.com`. Open the emailed link, fill in page 1 and press **Save and continue**. Close the browser and open the link again. Everything is there.
- [ ] **2.2** Start again with `student1@example.com`. The Applications tab still has one row for it, with the same ID. Wait 10 minutes first if you want to see a second email.
- [ ] **2.3** Change one character near the end of the link. The page says "This link does not work".
- [ ] **2.4** Open the link in two tabs. Change the name in both and press **Save** in both. The second asks you to reload.
- [ ] **2.5** Leave some answers blank and paste a 501-word essay. Go to the review page and press **Submit**. Every problem is listed, and the status in the Sheet is still `DRAFT`.
- [ ] **2.6** Answer Yes to the full scholarship question and press **Submit** on the review page. It is blocked, with the reason.
- [ ] **2.7** On page 2, add Manager for one sport and Athlete for another, then save. Both are in the `participation` column.
- [ ] **2.8** Fix every problem, then double-click **Submit**. There is one confirmation and one confirmation email. Opening the link again shows the same confirmation.
- [ ] **2.9** Fill in applications for two new addresses on two devices, and press **Submit** on both at the same moment. There are two records with two IDs.
- [ ] **2.10** Open one draft in two tabs: page 1 in the first, the review page in the second. In the Settings tab, set `APPLICATIONS_CLOSE` to yesterday, such as `2026-12-25 23:59`. Press **Save** in the first tab and **Submit** in the second. Both are refused. Set the date back afterwards.
- [ ] **2.11** On the public page, open the browser console. In the menu that says **top**, choose `userHtmlFrame`. Run `google.script.run.setupSheet()`. It says `setupSheet` is not a function.

For 2.10, open both tabs **before** you change the date. A page opened after closing shows no Save or Submit button at all.

## Milestone 3 checklist

Before you start:

1. Run `npm run push:public` and `npm run push:staff`.
2. In **both** projects, choose **Deploy > Manage deployments > Edit > New version > Deploy**.
3. Check that the staff project has both the `PUBLIC_URL` and `STAFF_URL` Script Properties. The menu and the emailed links are built from them.

Use the sample applicants. Their IDs look like `TABC-SAMPLE-0003`, and their emails go to `TEST_INBOX`.

- [ ] **3.1** In the staff project, run `loadSampleData`. Open the staff address. Each count matches the number of rows with that status in the Applications tab. Applications you made while testing Milestone 2 are counted too.
- [ ] **3.2** Search for `Submitted-One`, then for `TABC-SAMPLE-0009`. The right applicant appears each time.
- [ ] **3.3** Open `TABC-SAMPLE-0004`, leave the reason blank and press **Mark Not eligible**. It is refused. Type a reason and press it again. It works.
- [ ] **3.4** Open `TABC-SAMPLE-0003`. Choose **Draft**, type a reason and press **Move**. In the Applications tab, the signature, terms version and checkbox times are blank. Open the link in the email that arrives: the form can be filled in again.
- [ ] **3.5** Open `TABC-SAMPLE-0009`, press **Edit student details**, change the phone number, give a reason and save. History shows the old number, the new number, your email and the time.
- [ ] **3.6** On the same record, add a note, edit it, then delete it. History shows the old text for both the edit and the delete.
- [ ] **3.7** On the dashboard, open the browser's developer tools and choose **Network**. Press **Search**, then open the newest `callback` request and read its **Response**. There are no essays and no private link keys.

To start over, run `clearSampleData`, then `loadSampleData`. Clearing removes sample applicants with their references, notes and history. It leaves everything else alone.

## Milestone 4 checklist

Before you start:

1. In **both** projects, check that `PUBLIC_URL` and `STAFF_URL` are in Script Properties. The public project needs `STAFF_URL` for the hold email.
2. Run `npm run push:public` and `npm run push:staff`.
3. In the staff project's script editor, refresh the page, open `Reminders` and run `installTriggers`. Google asks for one new permission, so the code can create a daily timer. Do this **before** you deploy.
4. Run `clearSampleData`, then `loadSampleData`. This resets the sample applicants, and gives one of them a reminder that is due. It also erases their notes and history.
5. In **both** projects, choose **Deploy > Manage deployments > Edit > New version > Deploy**.

Every email goes to `TEST_INBOX`. The subject shows who it was meant for. Follow the list in this order: 4.7 comes before 4.6 because it sends the link that 4.6 uses.

- [ ] **4.1** Open `TABC-SAMPLE-0003` and press **Verify eligibility**. Two emails arrive, one for the counselor and one for the coach, with different links.
- [ ] **4.2** Open the counselor link. It shows the student's name, applicant ID, graduation year and sport, and nothing from the application.
- [ ] **4.3** Submit the counselor form with Yes to both questions, then submit the coach form. The record moves to Ready for Review.
- [ ] **4.4** Verify `TABC-SAMPLE-0004`. Submit the counselor form with one No. The record stays In KISD References and shows the hold. An alert arrives for each active admin, with the applicant ID but no reason.
- [ ] **4.5** On `TABC-SAMPLE-0004`, pick a different coach, type a reason and press **Change head coach**. The old coach link says "This link does not work". The new link opens.
- [ ] **4.7** In the staff project's script editor, open `Reminders` and run `sendReminders` twice. The first run sends one reminder, for `TABC-SAMPLE-0007`. The second sends none.
- [ ] **4.6** Open the link in that reminder and submit the counselor form with Yes to both questions. Then open `TABC-SAMPLE-0007` on the staff site, type a reason and press **Waive head coach form**. The record moves to Ready for Review, with the reason in History.
- [ ] **4.8** Open a link you already submitted. It shows the answers, and nothing can be changed.

## Milestone 5 checklist

Before you start:

1. Run `npm run push:public` and `npm run push:staff`.
2. In the staff project's script editor, refresh the page, then run `clearSampleData` and `loadSampleData`. Each sample essay now contains the student's own name. This erases the sample applicants' notes and history.
3. In **both** projects, choose **Deploy > Manage deployments > Edit > New version > Deploy**.

Follow the list in this order. 5.7 comes before 5.6.

- [ ] **5.1** On the dashboard, press **Ready for Review**, then the link **Print all in Ready for Review, full**. Press **Print**. In the preview, each applicant starts on a new page.
- [ ] **5.2** Open `TABC-SAMPLE-0009` and press **Print this applicant, redacted**. In the essay, the name shows as `[removed]`.
- [ ] **5.3** In the Applications tab, add a column named `testColumn` after the last one, and type `SECRET` in it for `TABC-SAMPLE-0009`. Reload the redacted page. `SECRET` does not appear. Delete that column afterwards.
- [ ] **5.4** On the dashboard, press **Ready for Review**, then **Print all in Ready for Review, redacted**. Press **Print** and save a PDF. Search it for `Ready-One`, `Ready-Two`, `sample0009@example.com`, `sample0010@example.com`, `000009` and `000010`. There are no matches. Applicant IDs are meant to show.
- [ ] **5.5** `TABC-SAMPLE-0011` already holds the first Memorial award. Open `TABC-SAMPLE-0009`, choose that same award and press **Give this award**. It is refused.
- [ ] **5.7** Open `TABC-SAMPLE-0011`, type a reason and press **Undo, back to Ready for Review**. The award is gone, and the reason is in History.
- [ ] **5.6** Open `TABC-SAMPLE-0010` in two tabs. In the second, press **Edit student details**, change the full scholarship answer to Yes, and save with a reason. The award list disappears there. In the first tab, choose the first Memorial award and press **Give this award**. It is refused because of the full scholarship.

Two more things to try, which have no test number:

- On the dashboard, press **Ready for Review**, then **Open the committee round**. Everyone moves except `TABC-SAMPLE-0010`, which is skipped because of its full scholarship answer.
- Open `TABC-SAMPLE-0014`, press **Not selected**, then undo it with a reason.

## When something goes wrong

| What you see | What to do |
|---|---|
| "Check your email" appears but no email comes | Look at the last rows of the History tab. `EMAIL_FAILED` gives the reason. No new row means the 10-minute wait or the daily limit applied |
| "Something went wrong" on the public site | Open **Executions** in the public project. The usual cause is a missing `PUBLIC_URL` |
| Google's error page on the staff site, with more than one account signed in | Open a private window, sign in with only the club account, and paste the address |
| "Applications are not open" in TEST | Check that every row in the Settings tab has a value, and that today is between the open and close dates |
| "The staff site is not working right now" | Open **Executions** in the staff project to read the error. The usual cause is a missing `STAFF_URL` |
| No hold email arrives | Check History for `EMAIL_FAILED`. The usual cause is a missing `STAFF_URL` in the **public** project |
| "Applications are not open" after changing the coach questions | `COACH_QUESTIONS` in the Settings tab has a mistake. Each question needs a different `key`, a `label`, and a `type` of `RATING_1_TO_5` or `TEXT` |
| "That did not work" on a staff page | Reload the page. If it happens again, check that your ADMIN row is still active, then look at **Executions** in the staff project |
| "Anyone" is not offered as an access choice for the public site | The club's Google Workspace administrator needs to allow sharing outside the club |
