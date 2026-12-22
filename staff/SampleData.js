/** TEST only. The live build leaves this file out, and every function also checks ENV. */

const SAMPLE_PREFIX = 'SAMPLE-';

function requireTest_() {
  if (env_() !== 'TEST') throw new Error('This only runs in TEST. Nothing was changed.');
}

/** Adds invented counselors and coaches. Fake applicants arrive in Milestone 3. */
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
  });
  console.log('Sample people are in the People tab.');
}

/** Removes only rows whose ID starts with SAMPLE-. */
function clearSampleData() {
  requireOwner_();
  requireTest_();
  withLock_(function () {
    ['People', 'Notes'].forEach(function (tabName) {
      const sheet = tab_(tabName);
      const column = columnNumber_(headers_(sheet), tabName, ID_COLUMNS[tabName]);
      for (let row = sheet.getLastRow(); row >= 2; row--) {
        const id = String(sheet.getRange(row, column).getValue());
        if (id.indexOf(SAMPLE_PREFIX) === 0) sheet.deleteRow(row);
      }
    });
  });
  console.log('Sample rows are gone. History rows are kept.');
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
