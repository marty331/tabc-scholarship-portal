/** Prepares a Sheet. Run setupSheet() from the script editor. It is safe to run again. */

/** Creates missing tabs, columns, settings and templates. Never overwrites or deletes anything. */
function setupSheet() {
  requireOwner_();
  const isTest = env_() === 'TEST';
  withLock_(function () {
    const book = spreadsheet_();
    // Dates that admins type in the Settings tab are read in this time zone.
    if (book.getSpreadsheetTimeZone() !== TIME_ZONE) book.setSpreadsheetTimeZone(TIME_ZONE);

    Object.keys(TABS).forEach(function (tabName) {
      ensureColumns_(ensureTab_(book, tabName), TABS[tabName]);
    });
    addMissingRows_('Settings', settingRows_(isTest));
    addMissingRows_('Templates', templateRows_(isTest));
  });
  console.log('The Sheet is ready. Next, add yourself to the People tab as an ADMIN.');
}

function ensureTab_(book, tabName) {
  const existing = book.getSheetByName(tabName);
  if (existing) return existing;
  // A new Google Sheet has one empty tab. Use it, so there are seven tabs and nothing is deleted.
  const sheets = book.getSheets();
  if (sheets.length === 1 && sheets[0].getLastRow() === 0) return sheets[0].setName(tabName);
  return book.insertSheet(tabName, sheets.length);
}

function ensureColumns_(sheet, columns) {
  const headers = headers_(sheet);
  const missing = columns.filter(function (column) { return headers.indexOf(column) < 0; });
  if (missing.length > 0) {
    const needed = headers.length + missing.length;
    const width = sheet.getMaxColumns();
    if (needed > width) sheet.insertColumnsAfter(width, needed - width);
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
  }
  if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);
}

function addMissingRows_(tabName, rows) {
  const idColumn = ID_COLUMNS[tabName];
  const existing = readRows_(tabName).map(function (row) { return String(row[idColumn]).trim(); });
  rows.forEach(function (row) {
    if (existing.indexOf(row[idColumn]) < 0) addRow_(tabName, row);
  });
}

/** TEST gets placeholders. LIVE gets blank values, so the site stays closed until TABC fills them in. */
function settingRows_(isTest) {
  const dateHelp = ' Central time, for example 2027-02-15 23:59. Always include the time.';
  const rows = [
    ['CYCLE', '2027', 'Year used in applicant IDs, and the graduation year.'],
    ['APPLICATIONS_OPEN', '2026-01-01 00:00', 'When students can start.' + dateHelp],
    ['APPLICATIONS_CLOSE', '2027-12-31 23:59', 'When students can no longer start, save or submit.' + dateHelp],
    ['REFERENCES_CLOSE', '2027-12-31 23:59', 'When reference links stop working.' + dateHelp],
    ['REMINDER_AFTER_DAYS', 5, 'Days between reminders.'],
    ['REMINDER_MAX', 3, 'How many reminders to send at most.'],
    ['MAX_START_EMAILS_PER_DAY', 50, 'Safety limit on resume emails.'],
    ['CONTACT_EMAIL', 'scholarships@example.com', 'Shown on error pages and used for replies.'],
    ['ELIGIBILITY_TEXT', '[Eligibility wording from TABC]', 'Start page wording.'],
    ['PERMITTED_USES_TEXT', '[Permitted uses wording from TABC]', 'Start page wording.'],
    ['STATEMENT_TEXT', '[Statement from TABC]', 'Student statement on page 5.'],
    ['ACCURACY_TEXT', '[Accuracy statement from TABC]', 'Accuracy statement on page 5.'],
    ['TERMS_TEXT', '[Terms and conditions from TABC]', 'Terms on page 5.'],
    ['TERMS_VERSION', 'DRAFT-1', 'Change this whenever the page 5 wording changes.'],
    ['COACH_QUESTIONS', JSON.stringify([
      { key: 'character', label: '[Character question from TABC]', type: 'RATING_1_TO_5' },
      { key: 'workHabits', label: '[Work habits question from TABC]', type: 'RATING_1_TO_5' },
      { key: 'teamwork', label: '[Teamwork question from TABC]', type: 'RATING_1_TO_5' },
      { key: 'shortComment', label: '[Short comment question from TABC]', type: 'TEXT' },
    ]), 'JSON list of key, label and type (RATING_1_TO_5 or TEXT).'],
    ['LONG_TEXT_MAX', 1500, 'Character limit for the four answers before the essay.'],
    ['MEMORIAL_AWARDS', JSON.stringify(['[Memorial award 1 from TABC]', '[Memorial award 2 from TABC]']),
      'JSON list of the two award names.'],
  ];
  return rows.map(function (row) {
    return { key: row[0], value: isTest ? row[1] : '', description: row[2] };
  });
}

function templateRows_(isTest) {
  const rows = [
    ['RESUME_LINK', 'Your TABC scholarship application',
      'Your applicant ID is {{applicantId}}.\n\nUse this private link to open your application:\n{{link}}\n\n' +
      'Submit it by {{deadline}}. Do not share the link: anyone who has it can open your application.'],
    ['SUBMITTED', 'We received your TABC scholarship application',
      'Hello {{name}},\n\nWe received your application. Your applicant ID is {{applicantId}}.\n\n{{summary}}'],
    ['REOPENED', 'Your TABC scholarship application needs a change',
      'Hello {{name}},\n\nWe reopened your application so you can change it.\n\nReason: {{reason}}\n\n' +
      'Open it here:\n{{link}}\n\nPlease sign and submit it again when you finish.'],
    ['COUNSELOR_REQUEST', 'TABC scholarship: counselor form for {{name}}',
      'Hello {{personName}},\n\n{{name}} applied for a TABC scholarship and listed you as their counselor.\n\n' +
      'Please complete this short form by {{deadline}}:\n{{link}}'],
    ['COACH_REQUEST', 'TABC scholarship: coach form for {{name}}',
      'Hello {{personName}},\n\n{{name}} applied for a TABC scholarship and listed you as their head coach.\n\n' +
      'Please complete this short form by {{deadline}}:\n{{link}}'],
    ['REFERENCE_REMINDER', 'Reminder: TABC scholarship form for {{name}}',
      'Hello {{personName}},\n\nWe still need your form for {{name}}. Please complete it by {{deadline}}:\n{{link}}'],
    ['HOLD_ALERT', 'TABC scholarship hold: {{applicantId}}',
      'Application {{applicantId}} is on hold and needs an admin to review it.\n\nOpen the record:\n{{staffLink}}'],
  ];
  return rows.map(function (row) {
    return { key: row[0], subject: isTest ? row[1] : '', body: isTest ? row[2] : '' };
  });
}
