/** Reads the Settings tab. Admins change it in the Sheet, without touching code. */

const SETTING_KEYS = [
  'CYCLE', 'APPLICATIONS_OPEN', 'APPLICATIONS_CLOSE', 'REFERENCES_CLOSE',
  'REMINDER_AFTER_DAYS', 'REMINDER_MAX', 'MAX_START_EMAILS_PER_DAY', 'CONTACT_EMAIL',
  'ELIGIBILITY_TEXT', 'PERMITTED_USES_TEXT',
  'STATEMENT_TEXT', 'ACCURACY_TEXT', 'TERMS_TEXT', 'TERMS_VERSION',
  'COACH_QUESTIONS', 'LONG_TEXT_MAX', 'MEMORIAL_AWARDS',
];
const DATE_SETTINGS = ['APPLICATIONS_OPEN', 'APPLICATIONS_CLOSE', 'REFERENCES_CLOSE'];
const NUMBER_SETTINGS = ['REMINDER_AFTER_DAYS', 'REMINDER_MAX', 'MAX_START_EMAILS_PER_DAY', 'LONG_TEXT_MAX'];
const JSON_LIST_SETTINGS = ['MEMORIAL_AWARDS'];

/** All settings as {key: value}, exactly as the Sheet returns them. */
function readSettings_() {
  const settings = {};
  readRows_('Settings').forEach(function (row) {
    const key = String(row.key).trim();
    if (!key) return;
    if (Object.prototype.hasOwnProperty.call(settings, key)) {
      throw new Error('The Settings tab lists ' + key + ' twice.');
    }
    settings[key] = row.value;
  });
  return settings;
}

/**
 * A date setting as a Date, or null if it is blank or unreadable. Sheets may hold a real
 * date (the Sheet itself is set to Central time) or text such as 2027-02-15 23:59.
 */
function settingDate_(value) {
  if (isDate_(value)) return isNaN(value.getTime()) ? null : value;
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]) ([01]\d|2[0-3]):[0-5]\d$/.test(text)) return null;
  const date = Utilities.parseDate(text, TIME_ZONE, 'yyyy-MM-dd HH:mm');
  // Rejects dates that do not exist, such as February 30.
  return Utilities.formatDate(date, TIME_ZONE, 'yyyy-MM-dd HH:mm') === text ? date : null;
}

/** Required settings that are blank, or that hold a date, number or list the code cannot read. */
function settingProblems_(settings) {
  return SETTING_KEYS.filter(function (key) {
    const value = settings[key];
    if (value === undefined || value === null || String(value).trim() === '') return true;
    if (DATE_SETTINGS.indexOf(key) >= 0) return settingDate_(value) === null;
    if (NUMBER_SETTINGS.indexOf(key) >= 0) return !(Number(value) >= 0);
    if (key === 'COACH_QUESTIONS') return coachQuestions_(settings) === null;
    if (JSON_LIST_SETTINGS.indexOf(key) >= 0) {
      try {
        const list = JSON.parse(value);
        return !Array.isArray(list) || list.length === 0;
      } catch (err) {
        return true;
      }
    }
    return false;
  });
}

function applicationsOpen_(settings, now) {
  if (settingProblems_(settings).length > 0) return false;
  const time = now.getTime();
  return settingDate_(settings.APPLICATIONS_OPEN).getTime() <= time &&
    time <= settingDate_(settings.APPLICATIONS_CLOSE).getTime();
}

function formatDeadline_(date) {
  return Utilities.formatDate(date, TIME_ZONE, "EEEE, MMMM d, yyyy 'at' h:mm a") + ' Central time';
}

function referencesOpen_(settings, now) {
  const close = settingDate_(settings.REFERENCES_CLOSE);
  return close !== null && now.getTime() <= close.getTime();
}
