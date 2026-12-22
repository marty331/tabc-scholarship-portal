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
4. Optional: open `SampleData` and run `loadSampleData` to add invented counselors and coaches.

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

## When something goes wrong

| What you see | What to do |
|---|---|
| Google's error page on the staff site, with more than one account signed in | Open a private window, sign in with only the club account, and paste the address |
| "Applications are not open" in TEST | Check that every row in the Settings tab has a value, and that today is between the open and close dates |
| "The staff site is not working right now" | Open **Executions** in the staff project to read the error |
| "Anyone" is not offered as an access choice for the public site | The club's Google Workspace administrator needs to allow sharing outside the club |
