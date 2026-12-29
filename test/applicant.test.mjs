import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, publicWith, readyStaff } from './fakes.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const words = (n) => Array(n).fill('word').join(' ');

const COMPLETE = {
  fullName: 'Fakename Student', studentId: '00123', phone: '(512) 555-0100',
  parent1Name: 'Fakename Parent', parent1Email: 'Parent@Example.com', parent2Name: '', parent2Email: '',
  athleticsGrades: ['12', '9'],
  participation: [{ role: 'Manager', sport: 'Football' }, { role: 'Athlete', sport: 'Track' }],
  coachId: 'SAMPLE-COACH-1-FOOTBALL', counselorId: 'SAMPLE-COUNSELOR-1',
  collegePlan: '=1+1', collegeAccepted: 'Yes', major: 'Biology', fullScholarship: 'No', otherScholarships: 'None',
  honors: 'None', activities: '<b>hi</b>', proudest: 'Two\nlines', memory: 'A game', essay: words(500),
};
const SIGNOFF = { noAi: true, accuracy: true, terms: true, signatureName: ' Fakename Student ', termsVersion: 'DRAFT-1' };

function site() {
  const s = readyStaff();
  s.app.loadSampleData();
  // Keep the sample coaches and counselors only, so each test starts without applications.
  for (const tab of ['Applications', 'References', 'History']) s.sheet(tab).cells.length = 1;
  const p = publicWith(s);
  return {
    ...p,
    staff: s,
    rows: (tab) => plain(s.app.readRows_(tab)),
    set: (key, value) => s.app.updateRow_('Settings', key, { value }),
    // Starts an application and returns the key from the emailed link, as a student would get it.
    start(email = 'student@example.com') {
      assert.deepEqual(plain(p.app.startOrResume(email, true)), { ok: true });
      return p.state.mail.at(-1).body.match(/\?p=apply&t=(\S+)/)[1];
    },
  };
}

test('2.1 a saved page is there when the student comes back by email link', () => {
  const w = site();
  const token = w.start();
  const first = plain(w.app.loadApplication(token)).view;
  assert.equal(first.applicantId, 'TABC-2027-0001');
  assert.deepEqual(plain(w.app.saveDraft(token, first.rev, { fullName: 'Fakename Student', studentId: '00123' })),
    { ok: true, rev: 2 });
  assert.equal(w.app.doGet({ parameter: { p: 'apply', t: token } }).title, 'TABC scholarship application');
  const again = plain(w.app.loadApplication(token)).view;
  assert.equal(again.fields.studentId, '00123');
  assert.equal(again.rev, 2);
});

test('2.2 starting twice gives one application, one ID and one email in 10 minutes', () => {
  const w = site();
  const token = w.start();
  w.app.startOrResume(' Student@Example.com ', true);
  assert.equal(w.rows('Applications').length, 1);
  assert.equal(w.state.mail.length, 1);
  const sent = w.rows('History').find((row) => row.field === 'RESUME_LINK');
  w.staff.app.updateRow_('History', sent.eventId, { at: new Date(Date.now() - 11 * 60e3) });
  assert.equal(w.start(), token);
  assert.equal(w.state.mail.length, 2);
  assert.equal(w.rows('Applications').length, 1);
});

test('starting: checkbox and email are checked, the daily limit holds, and a failed email can be retried', () => {
  const w = site();
  assert.match(w.app.startOrResume('student@example.com', false).message, /full scholarship/);
  for (const bad of ['', 'nope', 'a@b.com, c@d.com', null, { a: 1 }]) assert.equal(w.app.startOrResume(bad, true).ok, false);
  assert.equal(w.rows('Applications').length, 0);
  w.state.mailError = 'Quota';
  assert.equal(w.app.startOrResume('student@example.com', true).ok, true);
  w.state.mailError = null;
  w.start();
  assert.equal(w.rows('Applications').length, 1);
  w.set('MAX_START_EMAILS_PER_DAY', 1);
  assert.deepEqual(plain(w.app.startOrResume('second@example.com', true)), { ok: true });
  assert.equal(w.rows('Applications').length, 1);
  assert.equal(w.state.mail.length, 1);
});

test('an applicant ID is never reused, even if the row is removed', () => {
  const w = site();
  w.start();
  w.sheet = w.staff.sheet('Applications');
  w.sheet.deleteRow(2);
  w.start('second@example.com');
  assert.equal(w.rows('Applications')[0].applicantId, 'TABC-2027-0002');
});

test('2.3 a changed link is refused with the plain message, everywhere', () => {
  const w = site();
  const token = w.start();
  const changed = (token[0] === 'a' ? 'b' : 'a') + token.slice(1);
  for (const bad of [changed, '', undefined, token.toUpperCase() + 'x', token.slice(1)]) {
    assert.equal(w.app.doGet({ parameter: { p: 'apply', t: bad } }).title, 'This link does not work');
    for (const reply of [w.app.loadApplication(bad), w.app.saveDraft(bad, 1, {}), w.app.submitApplication(bad, 1, SIGNOFF)]) {
      assert.match(reply.message, /^This link does not work/);
    }
  }
  assert.equal(w.app.doGet({ parameter: { p: 'ref', t: token } }).title, 'This link does not work');
});

test('2.4 the second tab is asked to reload and does not overwrite the first', () => {
  const w = site();
  const token = w.start();
  assert.equal(w.app.saveDraft(token, 1, { fullName: 'First tab' }).ok, true);
  const second = w.app.saveDraft(token, 1, { fullName: 'Second tab' });
  assert.equal(second.ok, false);
  assert.equal(second.reload, true);
  assert.equal(w.rows('Applications')[0].fullName, 'First tab');
  assert.equal(w.app.submitApplication(token, 1, SIGNOFF).reload, true);
});

test('2.5 every problem is listed at once and nothing is submitted', () => {
  const w = site();
  const token = w.start();
  assert.equal(w.app.saveDraft(token, 1, { essay: words(501) }).ok, true);
  const reply = plain(w.app.submitApplication(token, 2, {}));
  const fields = reply.problems.map((p) => p.field);
  const required = ['fullName', 'studentId', 'phone', 'parent1Name', 'parent1Email', 'athleticsGrades', 'participation',
    'coachId', 'counselorId', 'collegePlan', 'collegeAccepted', 'major', 'fullScholarship', 'otherScholarships',
    'honors', 'activities', 'proudest', 'memory', 'essay', 'noAi', 'accuracy', 'terms', 'signatureName'];
  for (const name of required) assert.ok(fields.includes(name), name);
  assert.match(reply.problems.find((p) => p.field === 'essay').message, /501/);
  assert.equal(w.rows('Applications')[0].status, 'DRAFT');
  assert.equal(w.rows('Applications')[0].signedAt, '');
  assert.equal(w.state.mail.length, 1);
});

test('2.6 a full scholarship can be saved but blocks Submit with the reason', () => {
  const w = site();
  const token = w.start();
  assert.equal(w.app.saveDraft(token, 1, { ...COMPLETE, fullScholarship: 'Yes' }).ok, true);
  const reply = plain(w.app.submitApplication(token, 2, SIGNOFF));
  assert.deepEqual(reply.problems.map((p) => p.field), ['fullScholarship']);
  assert.match(reply.problems[0].message, /cannot apply/);
});

test('2.7 two roles and sports are saved', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, { participation: COMPLETE.participation });
  assert.equal(w.rows('Applications')[0].participation,
    '[{"role":"Manager","sport":"Football"},{"role":"Athlete","sport":"Track"}]');
  assert.deepEqual(plain(w.app.loadApplication(token)).view.fields.participation, COMPLETE.participation);
});

test('2.8 submitting twice gives the same confirmation and one email', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, COMPLETE);
  const first = plain(w.app.submitApplication(token, 2, SIGNOFF));
  const second = plain(w.app.submitApplication(token, 2, SIGNOFF));
  assert.equal(first.ok, true);
  assert.deepEqual(second, first);
  assert.equal(w.state.mail.length, 2);
  assert.match(w.state.mail[1].body, /TABC-2027-0001[\s\S]*Head coach: Fakename Coach-One \(Football\)/);

  const [row] = w.rows('Applications');
  assert.equal(row.status, 'SUBMITTED');
  assert.equal(row.rev, 3);
  assert.equal(row.signatureName, 'Fakename Student');
  assert.equal(row.termsVersion, 'DRAFT-1');
  assert.equal(row.athleticsGrades, '9,12');
  assert.equal(row.phone, '5125550100');
  assert.equal(row.parent1Email, 'parent@example.com');
  assert.equal(row.collegePlan, '=1+1');
  for (const at of ['noAiAt', 'accuracyAt', 'termsAt', 'signedAt', 'submittedAt']) assert.match(row[at], /^\d{4}-.*Z$/);
  assert.equal(w.rows('History').filter((h) => h.newValue === 'SUBMITTED').length, 1);
  assert.match(w.app.saveDraft(token, 3, { fullName: 'x' }).message, /already submitted/);
  assert.equal(w.state.locked, false);
});

test('a failed confirmation email does not undo the submission', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, COMPLETE);
  w.state.mailError = 'Quota';
  assert.equal(w.app.submitApplication(token, 2, SIGNOFF).ok, true);
  assert.equal(w.rows('Applications')[0].status, 'SUBMITTED');
  assert.equal(w.rows('History').at(-1).action, 'EMAIL_FAILED');
});

test('2.9 two students get two records and two IDs', () => {
  const w = site();
  const tokens = ['one@example.com', 'two@example.com'].map((email) => w.start(email));
  for (const token of tokens) {
    w.app.saveDraft(token, 1, COMPLETE);
    assert.equal(w.app.submitApplication(token, 2, SIGNOFF).ok, true);
  }
  assert.deepEqual(w.rows('Applications').map((r) => [r.applicantId, r.status]),
    [['TABC-2027-0001', 'SUBMITTED'], ['TABC-2027-0002', 'SUBMITTED']]);
  assert.notEqual(tokens[0], tokens[1]);
});

test('2.10 after closing, saving and submitting are refused, and no one new can start', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, COMPLETE);
  const before = JSON.stringify(w.rows('Applications'));
  w.set('APPLICATIONS_CLOSE', '2026-01-02 00:00');
  assert.match(w.app.saveDraft(token, 2, { fullName: 'Late' }).message, /closed/);
  assert.match(w.app.submitApplication(token, 2, SIGNOFF).message, /closed/);
  assert.deepEqual(plain(w.app.startOrResume('new@example.com', true)), { ok: true });
  assert.equal(JSON.stringify(w.rows('Applications')), before);
  assert.equal(w.state.mail.length, 1);
  assert.equal(plain(w.app.loadApplication(token)).view.open, false);
});

test('2.11 the public project exposes only its own functions', () => {
  const found = [];
  for (const folder of ['public', 'shared']) {
    for (const file of readdirSync(join(ROOT, folder)).filter((f) => f.endsWith('.js'))) {
      for (const [, name] of readFileSync(join(ROOT, folder, file), 'utf8').matchAll(/^function (\w+)/gm)) {
        if (!name.endsWith('_')) found.push(name);
      }
    }
  }
  assert.deepEqual(found.sort(), ['doGet', 'loadApplication', 'loadReference', 'saveDraft', 'startOrResume',
    'submitApplication', 'submitReference']);
});

test('drafts refuse fields that are not on the form, and bad formats', () => {
  const w = site();
  const token = w.start();
  for (const fields of [{ status: 'SUBMITTED' }, { email: 'x@example.com' }, { award: 'x' }, null, 'x']) {
    assert.equal(w.app.saveDraft(token, 1, fields).ok, false);
  }
  const bad = {
    fullName: 'x'.repeat(101), phone: '555', parent1Email: 'mom@', athleticsGrades: ['8'], coachId: 'SAMPLE-COUNSELOR-1',
    participation: [{ role: 'Fan', sport: 'Football' }], collegeAccepted: 'Maybe', honors: 'x'.repeat(1501), major: 7,
  };
  const reply = plain(w.app.saveDraft(token, 1, { ...bad, memory: 'fine' }));
  assert.deepEqual(reply.problems.map((p) => p.field).sort(), Object.keys(bad).sort());
  assert.equal(w.rows('Applications')[0].memory, '');
  assert.equal(w.app.saveDraft(token, 1, { participation: [{ role: 'Athlete', sport: '' }] }).ok, true);
  assert.ok(w.app.submitApplication(token, 2, SIGNOFF).problems.some((p) => p.field === 'participation'));
});

test('parent #2 needs both or neither, and changed terms must be read again', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, { ...COMPLETE, parent2Name: 'Only a name' });
  w.set('TERMS_VERSION', 'V2');
  assert.deepEqual(plain(w.app.submitApplication(token, 2, SIGNOFF)).problems.map((p) => p.field), ['parent2Email', 'terms']);
});

test('what the page receives has no key, no staff emails and no later status', () => {
  const w = site();
  const token = w.start();
  w.app.saveDraft(token, 1, COMPLETE);
  w.app.submitApplication(token, 2, SIGNOFF);
  w.staff.app.moveForward_('TABC-2027-0001', 'NOT_ELIGIBLE', { notEligibleReason: 'private reason' }, 'admin');
  w.staff.app.updateRow_('People', COMPLETE.coachId, { active: false });
  const sent = JSON.stringify(w.app.loadApplication(token));
  for (const secret of [token, 'coach.one@example.com', 'NOT_ELIGIBLE', 'private reason']) assert.ok(!sent.includes(secret));
  assert.match(sent, /Fakename Coach-One \(Football\)/);
  assert.ok(!JSON.stringify(w.rows('History')).includes(token));
});

test('only Status.js sets a status, moves follow the table, and pages never use innerHTML', () => {
  const w = site();
  w.start();
  assert.throws(() => w.app.moveForward_('TABC-2027-0001', 'AWARDED_OTHS', {}, 'x'), /cannot move/);
  for (const folder of ['shared', 'public', 'staff']) {
    for (const file of readdirSync(join(ROOT, folder))) {
      const code = readFileSync(join(ROOT, folder, file), 'utf8');
      assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(code), file);
      // Sample data is the one exception: it fills TEST with applicants in every status.
      if (file.endsWith('.js') && !['Status.js', 'SampleData.js'].includes(file)) assert.ok(!/\bstatus: /.test(code), file);
    }
  }
});

test('the word count trims, and splits on spaces and line breaks', () => {
  const { app } = site();
  assert.deepEqual(['', '  \n ', 'one', ' one  two\nthree\r\n\nfour '].map((t) => app.countWords_(t)), [0, 0, 1, 4]);
});
