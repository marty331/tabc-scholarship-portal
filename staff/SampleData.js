/** TEST only. The live build leaves this file out, and every function also checks ENV. */

const SAMPLE_PREFIX = 'SAMPLE-';
/** Fits the TABC-<cycle>-<4 digits> format without using up any real applicant ID. */
const SAMPLE_APPLICANT_PREFIX = 'TABC-SAMPLE-';

/** The statuses each sample applicant passed through, ending with the one it has now. */
const SAMPLE_PATHS = [
  ['Draft', ['DRAFT']],
  ['Submitted', ['DRAFT', 'SUBMITTED']],
  ['Noteligible', ['DRAFT', 'SUBMITTED', 'NOT_ELIGIBLE']],
  ['References', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES']],
  ['Ready', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW']],
  ['Memorial', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'AWARDED_MEMORIAL']],
  ['Committee', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'IN_COMMITTEE']],
  ['Winner', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'IN_COMMITTEE', 'AWARDED_OTHS']],
  ['Notselected', ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW', 'IN_COMMITTEE', 'NOT_SELECTED']],
];

function requireTest_() {
  if (env_() !== 'TEST') throw new Error('This only runs in TEST. Nothing was changed.');
}

/** Adds invented counselors and coaches, and two invented applicants in every status. Adds nothing twice. */
function loadSampleData() {
  requireOwner_();
  requireTest_();
  const people = [
    ['COUNSELOR-1', 'COUNSELOR', 'Fakename Counselor-One', 'counselor.one@example.com', ''],
    ['COUNSELOR-2', 'COUNSELOR', 'Fakename Counselor-Two', 'counselor.two@example.com', ''],
    // One row per coach per sport, so this coach appears twice.
    ['COACH-1-FOOTBALL', 'COACH', 'Fakename Coach-One', 'coach.one@example.com', 'Football'],
    ['COACH-1-TRACK', 'COACH', 'Fakename Coach-One', 'coach.one@example.com', 'Track'],
    ['COACH-2-VOLLEYBALL', 'COACH', 'Fakename Coach-Two', 'coach.two@example.com', 'Volleyball'],
    ['COACH-3-SOCCER', 'COACH', 'Fakename Coach-Three', 'coach.three@example.com', 'Soccer'],
  ].map(function (p) {
    return { personId: SAMPLE_PREFIX + p[0], role: p[1], name: p[2], email: p[3], sport: p[4], active: true };
  });
  withLock_(function () {
    addMissingRows_('People', people);
    const existing = readRows_('Applications').map(function (row) { return row.applicantId; });
    const samples = sampleApplicants_(people, readSettings_()).filter(function (sample) {
      return existing.indexOf(sample.applications[0].applicantId) < 0;
    });
    const all = function (part) {
      return samples.reduce(function (rows, sample) { return rows.concat(sample[part]); }, []);
    };
    addSampleRows_('References', all('references'));
    addSampleRows_('History', all('history'));
    addSampleRows_('Applications', all('applications'));
  });
  console.log('Sample people and applicants are in the Sheet. To start over, run clearSampleData first.');
}

/** Builds every sample applicant with matching references and history. */
function sampleApplicants_(people, settings) {
  const awards = JSON.parse(settings.MEMORIAL_AWARDS);
  const samples = [];
  SAMPLE_PATHS.forEach(function (entry) {
    ['One', 'Two'].forEach(function (which, second) {
      const number = samples.length + 1;
      samples.push(sampleApplicant_({
        applicantId: SAMPLE_APPLICANT_PREFIX + String(number).padStart(4, '0'),
        number: number,
        name: 'Fakename ' + entry[0] + '-' + which,
        path: entry[1],
        second: second === 1,
        coach: people[2 + number % 4],
        counselor: people[number % 2],
        memorialAward: awards[second] || awards[0],
        settings: settings,
      }));
    });
  });
  return samples;
}

/** Builds one sample applicant. It moved one status a day, and reached the last one today. */
function sampleApplicant_(plan) {
  const now = new Date();
  const at = function (step) { return new Date(now.getTime() - (plan.path.length - 1 - step) * 24 * 60 * 60 * 1000); };
  const reached = function (key) { return plan.path.indexOf(key); };
  const last = plan.path[plan.path.length - 1];
  const digits = String(plan.number).padStart(4, '0');
  const application = {
    applicantId: plan.applicantId, cycle: 'SAMPLE', status: last, rev: plan.path.length,
    createdAt: at(0), updatedAt: now,
    resumeToken: Utilities.getUuid() + Utilities.getUuid(),
    fullName: plan.name, studentId: '00' + digits, email: 'sample' + digits + '@example.com',
    phone: '512555' + digits, parent1Name: 'Fakename Parent-' + plan.number,
    parent1Email: 'parent' + digits + '@example.com',
    athleticsGrades: '9,10,11,12',
    participation: JSON.stringify([{ role: plan.second ? 'Manager' : 'Athlete', sport: plan.coach.sport }]),
    coachId: plan.coach.personId, counselorId: plan.counselor.personId,
  };
  // The second draft is only half finished.
  if (last !== 'DRAFT' || !plan.second) {
    Object.assign(application, {
      collegePlan: 'Invented University', collegeAccepted: 'Yes', major: 'Biology',
      fullScholarship: 'No', otherScholarships: 'None', honors: 'Invented honor roll',
      activities: 'Invented food drive', proudest: 'Finishing a long season.', memory: 'The last home game.',
      // The name is here on purpose, so redacted print has something to hide.
      essay: 'This is an invented essay for testing. My name is ' + plan.name + ', and being on a team taught me to ' +
        'keep showing up.',
    });
  }
  if (last !== 'DRAFT') {
    const signed = at(1);
    Object.assign(application, {
      submittedAt: signed, noAiAt: signed, accuracyAt: signed, termsAt: signed, signedAt: signed,
      termsVersion: String(plan.settings.TERMS_VERSION), signatureName: plan.name,
    });
  }
  if (last === 'NOT_ELIGIBLE') application.notEligibleReason = 'Invented reason';
  if (last === 'IN_REFERENCES' && plan.second) application.holdReason = 'Counselor answered No: Academic eligibility';
  if (last === 'AWARDED_MEMORIAL') Object.assign(application, { award: plan.memorialAward, awardedAt: now });
  if (last === 'AWARDED_OTHS') Object.assign(application, { award: 'OTHS ABC', awardedAt: now });

  const history = plan.path.map(function (key, step) {
    return { eventId: Utilities.getUuid(), at: at(step), actor: 'sample data', applicantId: plan.applicantId,
      action: 'STATUS_CHANGED', field: 'status', oldValue: step ? plan.path[step - 1] : '', newValue: key,
      reason: key === 'NOT_ELIGIBLE' ? 'Invented reason' : '' };
  });

  const references = reached('IN_REFERENCES') < 0 ? [] : [plan.counselor, plan.coach].map(function (person) {
    // Past references, both have answered. On hold, only the counselor has.
    const answered = last !== 'IN_REFERENCES' || (plan.second && person.role === 'COUNSELOR');
    const sentAt = at(reached('IN_REFERENCES'));
    // One counselor was asked a week ago, so exactly one reminder is due.
    if (last === 'IN_REFERENCES' && !plan.second && person.role === 'COUNSELOR') sentAt.setDate(sentAt.getDate() - 7);
    return sampleReference_(plan, person, sentAt, answered);
  });
  return { applications: [application], references: references, history: history };
}

/** Builds one sample counselor or coach request, answered or still waiting. */
function sampleReference_(plan, person, sentAt, answered) {
  const reference = {
    referenceId: SAMPLE_PREFIX + Utilities.getUuid(), applicantId: plan.applicantId, role: person.role,
    personId: person.personId, personName: person.name, personEmail: person.email,
    token: Utilities.getUuid() + Utilities.getUuid(), status: answered ? 'SUBMITTED' : 'SENT',
    sentAt: sentAt, reminderCount: 0,
  };
  if (!answered) return reference;
  Object.assign(reference, { attestedAt: sentAt, submittedAt: sentAt, comment: 'Invented comment.' });
  if (person.role === 'COUNSELOR') {
    const onHold = plan.path[plan.path.length - 1] === 'IN_REFERENCES';
    return Object.assign(reference, { academicEligible: onHold ? 'No' : 'Yes', weightedGpa: 4.5, behaviorEligible: 'Yes' });
  }
  const answers = {};
  JSON.parse(plan.settings.COACH_QUESTIONS).forEach(function (question) {
    answers[question.key] = question.type === 'TEXT' ? 'Invented answer.' : 4;
  });
  return Object.assign(reference, { coachAnswers: JSON.stringify(answers) });
}

/** Writes many rows at once, so loading takes seconds. TEST only: addRow_ is the safe way to add a real row. */
function addSampleRows_(tabName, rows) {
  if (!rows.length) return;
  const sheet = tab_(tabName);
  const headers = headers_(sheet);
  rows.forEach(function (row) {
    Object.keys(row).forEach(function (column) { columnNumber_(headers, tabName, column); });
  });
  const start = sheet.getLastRow() + 1;
  const needed = start + rows.length - 1 - sheet.getMaxRows();
  if (needed > 0) sheet.insertRowsAfter(sheet.getMaxRows(), needed);
  sheet.getRange(start, 1, rows.length, headers.length).setValues(rows.map(function (row) {
    return headers.map(function (name) { return name ? toCell_(row[name]) : ''; });
  }));
}

/** Removes sample people and applicants, with the references, notes and history of those applicants. */
function clearSampleData() {
  requireOwner_();
  requireTest_();
  const columns = {
    People: ['personId'], Applications: ['applicantId'], References: ['applicantId'],
    Notes: ['noteId', 'scope'], History: ['applicantId'],
  };
  withLock_(function () {
    Object.keys(columns).forEach(function (tabName) {
      const sheet = tab_(tabName);
      const headers = headers_(sheet);
      const count = sheet.getLastRow() - 1;
      if (count < 1) return;
      const indexes = columns[tabName].map(function (name) { return columnNumber_(headers, tabName, name) - 1; });
      const isSample = sheet.getRange(2, 1, count, headers.length).getValues().map(function (cells) {
        return indexes.some(function (i) {
          const id = String(cells[i]);
          return id.indexOf(SAMPLE_PREFIX) === 0 || id.indexOf(SAMPLE_APPLICANT_PREFIX) === 0;
        });
      });
      // From the bottom up, one block of neighboring rows at a time.
      for (let end = count - 1; end >= 0; end--) {
        if (!isSample[end]) continue;
        let first = end;
        while (first > 0 && isSample[first - 1]) first--;
        sheet.deleteRows(first + 2, end - first + 1);
        end = first;
      }
    });
  });
  console.log('Sample rows are gone. Everything else was left alone.');
}

/** Acceptance test 1.6: the email should arrive in TEST_INBOX, naming student@example.com. */
function testEmail() {
  const owner = requireOwner_();
  requireTest_();
  const sent = sendEmail_('RESUME_LINK', 'student@example.com', {
    applicantId: 'TABC-TEST-0000',
    link: 'https://example.com/not-a-real-link',
    deadline: 'the TEST deadline',
  }, { actor: owner });
  if (!sent) throw new Error('The email failed. The last History row says why.');
  console.log('Sent. Check TEST_INBOX.');
}

/** Acceptance test 1.7: saves awkward text as a new row and as an edit, then reads it back. */
function testRoundTrip() {
  const owner = requireOwner_();
  requireTest_();
  ['=1+1', '00123', '<b>hi</b>', "'quoted'", '1/2', 'two\nlines'].forEach(function (typed) {
    const noteId = SAMPLE_PREFIX + Utilities.getUuid();
    const readBack = function () {
      return readRows_('Notes').filter(function (note) { return note.noteId === noteId; })[0].text;
    };
    addRow_('Notes', { noteId: noteId, scope: 'PROGRAM', author: owner, createdAt: new Date(), text: typed });
    checkSame_('new row', typed, readBack());
    updateRow_('Notes', noteId, { text: 'something else' });
    updateRow_('Notes', noteId, { text: typed });
    checkSame_('edited row', typed, readBack());
  });
  console.log('PASS: everything read back exactly as typed. clearSampleData() removes the test notes.');
}

function checkSame_(step, typed, readBack) {
  if (readBack !== typed) {
    throw new Error('FAIL (' + step + '): typed ' + JSON.stringify(typed) + ', read ' + JSON.stringify(readBack));
  }
}
