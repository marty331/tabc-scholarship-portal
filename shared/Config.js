/** Names of tabs and columns, and the settings that differ between TEST and LIVE. */

const TIME_ZONE = 'America/Chicago';

/** Column names are exact. Code finds columns by name, never by position. */
const TABS = {
  Applications: [
    'applicantId', 'cycle', 'status', 'rev',
    'createdAt', 'updatedAt', 'submittedAt',
    'resumeToken',
    'fullName', 'studentId', 'email', 'phone',
    'parent1Name', 'parent1Email', 'parent2Name', 'parent2Email',
    'athleticsGrades', 'participation', 'coachId', 'counselorId',
    'collegePlan', 'collegeAccepted', 'major',
    'fullScholarship', 'otherScholarships',
    'honors', 'activities', 'proudest', 'memory', 'essay',
    'noAiAt', 'accuracyAt', 'termsAt',
    'termsVersion', 'signatureName', 'signedAt',
    'holdReason', 'notEligibleReason', 'maskWords',
    'award', 'awardedAt',
  ],
  References: [
    'referenceId', 'applicantId', 'role',
    'personId', 'personName', 'personEmail',
    'token', 'status',
    'sentAt', 'lastReminderAt', 'reminderCount',
    'academicEligible', 'weightedGpa', 'behaviorEligible',
    'coachAnswers',
    'comment', 'attestedAt', 'submittedAt',
  ],
  Notes: ['noteId', 'scope', 'author', 'createdAt', 'text', 'editedAt', 'deletedAt'],
  History: ['eventId', 'at', 'actor', 'applicantId', 'action', 'field', 'oldValue', 'newValue', 'reason'],
  Settings: ['key', 'value', 'description'],
  People: ['personId', 'role', 'name', 'email', 'sport', 'active'],
  Templates: ['key', 'subject', 'body'],
};

/** The column that identifies a row in each tab. */
const ID_COLUMNS = {
  Applications: 'applicantId',
  References: 'referenceId',
  Notes: 'noteId',
  History: 'eventId',
  Settings: 'key',
  People: 'personId',
  Templates: 'key',
};

/** Private link keys. These never go in History. */
const TOKEN_COLUMNS = ['resumeToken', 'token'];

function requiredProperty_(name) {
  const value = String(PropertiesService.getScriptProperties().getProperty(name) || '').trim();
  if (!value) throw new Error('Script Property ' + name + ' is missing. See the README.');
  return value;
}

function env_() {
  const env = requiredProperty_('ENV');
  if (env !== 'TEST' && env !== 'LIVE') throw new Error('Script Property ENV must be TEST or LIVE.');
  return env;
}

/** TEST must redirect email and LIVE must send it. Any other pairing stops the code. */
function emailMode_() {
  const env = env_();
  const mode = requiredProperty_('EMAIL_MODE');
  const expected = env === 'LIVE' ? 'SEND' : 'REDIRECT';
  if (mode !== expected) {
    throw new Error('Script Property EMAIL_MODE must be ' + expected + ' when ENV is ' + env + '.');
  }
  return mode;
}
