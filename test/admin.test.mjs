import assert from 'node:assert/strict';
import test from 'node:test';
import { publicWith, readyStaff } from './fakes.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const ADMIN = 'admin@club.example';
const IDS = {
  draft: 'TABC-SAMPLE-0001', submitted: 'TABC-SAMPLE-0003', notEligible: 'TABC-SAMPLE-0005', references: 'TABC-SAMPLE-0007',
  held: 'TABC-SAMPLE-0008', ready: 'TABC-SAMPLE-0009', memorial: 'TABC-SAMPLE-0011', committee: 'TABC-SAMPLE-0013',
};

function office() {
  const s = readyStaff();
  s.app.loadSampleData();
  s.state.active = ADMIN;
  const rows = (tab) => plain(s.app.readRows_(tab));
  return {
    ...s,
    rows,
    row: (id) => rows('Applications').find((r) => r.applicantId === id),
    history: (id) => rows('History').filter((r) => r.applicantId === id),
    call: (name, ...args) => plain(s.app[name](...args)),
  };
}

test('3.1 sample data has two applicants in every status, and the counts match the Sheet', () => {
  const w = office();
  const reply = w.call('getDashboard', {});
  const rows = w.rows('Applications');
  assert.equal(rows.length, 18);
  assert.equal(reply.total, 18);
  assert.equal(reply.applicants.length, 18);
  assert.equal(reply.counts.length, 9);
  for (const item of reply.counts) {
    assert.equal(item.count, 2, item.key);
    assert.equal(item.count, rows.filter((r) => r.status === item.key).length);
  }
  assert.ok(rows.every((r) => r.email.endsWith('@example.com') && r.fullName.startsWith('Fakename')));
  assert.equal(new Set(rows.map((r) => r.resumeToken)).size, 18);
});

test('sample applicants load once and do not use up real applicant IDs', () => {
  const w = office();
  const p = publicWith(w);
  p.app.startOrResume('student@example.com', true);
  assert.equal(w.rows('Applications').at(-1).applicantId, 'TABC-2027-0001');
  w.state.active = 'owner@club.example';
  w.app.loadSampleData();
  assert.equal(w.rows('Applications').length, 19);
});

test('clearing sample data removes only sample rows', () => {
  const w = office();
  publicWith(w).app.startOrResume('student@example.com', true);
  w.app.addNote(IDS.ready, 'sample note');
  w.app.addNote('PROGRAM', 'keep me');
  w.state.active = 'owner@club.example';
  w.app.clearSampleData();
  assert.deepEqual(w.rows('Applications').map((r) => r.applicantId), ['TABC-2027-0001']);
  assert.deepEqual(w.rows('Notes').map((r) => r.text), ['keep me']);
  assert.deepEqual(w.rows('References'), []);
  assert.deepEqual(w.rows('People').map((r) => r.personId), ['A1']);
  assert.ok(w.rows('History').length > 0);
  assert.ok(w.rows('History').every((r) => !r.applicantId.startsWith('TABC-SAMPLE')));
});

test('3.2 search finds by name and by ID, and filters combine', () => {
  const w = office();
  const found = (filter) => w.call('getDashboard', filter).applicants.map((a) => a.applicantId);
  assert.deepEqual(found({ search: ' submitted-ONE ' }), [IDS.submitted]);
  assert.deepEqual(found({ search: 'sample-0009' }), [IDS.ready]);
  assert.equal(found({ status: 'DRAFT' }).length, 2);
  assert.deepEqual(found({ status: 'DRAFT', search: 'submitted' }), []);
  assert.equal(w.call('getDashboard', { search: 'submitted' }).total, 18);
  assert.deepEqual(w.call('getDashboard', {}).applicants.filter((a) => a.onHold).map((a) => a.applicantId), [IDS.held]);
});

test('3.3 Not eligible needs a reason, and follows the status table', () => {
  const w = office();
  for (const reason of ['', '   ', undefined, 7]) {
    assert.match(w.call('markNotEligible', IDS.submitted, reason).message, /Give a reason/);
  }
  assert.equal(w.row(IDS.submitted).status, 'SUBMITTED');
  const reply = w.call('markNotEligible', IDS.submitted, ' Full scholarship ');
  assert.equal(reply.record.statusLabel, 'Not eligible');
  assert.equal(w.row(IDS.submitted).notEligibleReason, 'Full scholarship');
  const last = w.history(IDS.submitted).at(-1);
  assert.deepEqual([last.actor, last.oldValue, last.newValue, last.reason], [ADMIN, 'SUBMITTED', 'NOT_ELIGIBLE', 'Full scholarship']);
  for (const id of [IDS.draft, IDS.notEligible, IDS.memorial]) {
    assert.match(w.call('markNotEligible', id, 'x').message, /cannot be marked/);
  }
  assert.equal(w.call('markNotEligible', 'TABC-SAMPLE-9999', 'x').message, 'No application has that ID.');
});

test('3.4 back to Draft clears the signature and boxes, emails a link, and the student can sign again', () => {
  const w = office();
  const p = publicWith(w);
  const token = w.row(IDS.submitted).resumeToken;
  const staleRev = w.row(IDS.submitted).rev;
  assert.match(w.call('moveStatus', IDS.submitted, 'DRAFT', '').message, /Give a reason/);
  const reply = w.call('moveStatus', IDS.submitted, 'DRAFT', 'Fix the phone number');
  assert.match(reply.message, /was emailed a link/);
  const row = w.row(IDS.submitted);
  assert.equal(row.status, 'DRAFT');
  for (const name of ['noAiAt', 'accuracyAt', 'termsAt', 'termsVersion', 'signatureName', 'signedAt', 'submittedAt']) {
    assert.equal(row[name], '', name);
  }
  assert.equal(row.essay.length > 0, true);
  assert.match(w.state.mail.at(-1).body, /Fix the phone number/);
  assert.ok(w.state.mail.at(-1).body.includes(`?p=apply&t=${token}`));
  assert.ok(w.history(IDS.submitted).some((h) => h.action === 'SIGNATURE_CLEARED' && h.oldValue === 'Fakename Submitted-One'));

  const view = plain(p.app.loadApplication(token)).view;
  assert.equal(view.submitted, false);
  assert.equal(p.app.saveDraft(token, staleRev, { major: 'x' }).reload, true);
  assert.equal(p.app.submitApplication(token, view.rev, {}).ok, false);
  const signoff = { noAi: true, accuracy: true, terms: true, signatureName: 'Fakename Again', termsVersion: 'DRAFT-1' };
  assert.equal(p.app.submitApplication(token, view.rev, signoff).ok, true);
  assert.equal(w.row(IDS.submitted).signatureName, 'Fakename Again');
});

test('reopening warns when the email fails or applications are closed', () => {
  const w = office();
  w.state.mailError = 'Quota';
  w.app.updateRow_('Settings', 'APPLICATIONS_CLOSE', { value: '2026-01-02 00:00' });
  const reply = w.call('moveStatus', IDS.submitted, 'DRAFT', 'x');
  assert.equal(reply.ok, true);
  assert.match(reply.message, /email to the student failed[\s\S]*Applications are closed/);
  assert.equal(reply.record.resendKind, 'RESUME_LINK');
  assert.match(w.call('resendEmail', IDS.submitted, 'RESUME_LINK').message, /email failed/);
  w.state.mailError = null;
  assert.equal(w.call('resendEmail', IDS.submitted, 'RESUME_LINK').message, 'Email sent.');
});

test('status moves: back, past a step, and every move that must be refused', () => {
  const w = office();
  const moves = (id) => w.call('getApplication', id).record.moves.map((m) => m.id);
  assert.deepEqual(moves(IDS.draft), []);
  assert.deepEqual(moves(IDS.memorial), ['READY_FOR_REVIEW']);
  assert.deepEqual(moves(IDS.submitted), ['DRAFT', 'READY_FOR_REVIEW', 'IN_COMMITTEE']);
  assert.deepEqual(moves(IDS.held), ['DRAFT', 'SUBMITTED']);
  assert.deepEqual(moves(IDS.notEligible), ['DRAFT', 'SUBMITTED']);
  for (const [id, to] of [[IDS.draft, 'SUBMITTED'], [IDS.held, 'READY_FOR_REVIEW'], [IDS.submitted, 'IN_REFERENCES'],
    [IDS.ready, 'AWARDED_MEMORIAL'], [IDS.ready, 'NOT_ELIGIBLE'], [IDS.ready, 'READY_FOR_REVIEW'], [IDS.ready, 'nonsense']]) {
    const before = JSON.stringify(w.rows('Applications'));
    assert.match(w.call('moveStatus', id, to, 'x').message, /cannot move/, to);
    assert.equal(JSON.stringify(w.rows('Applications')), before);
  }
  assert.equal(w.call('moveStatus', IDS.committee, 'IN_REFERENCES', 'why').ok, true);
  assert.equal(w.history(IDS.committee).at(-1).reason, 'why');

  // Not eligible goes back to where it was, not further.
  w.call('markNotEligible', IDS.ready, 'mistake');
  assert.deepEqual(moves(IDS.ready), ['DRAFT', 'SUBMITTED', 'IN_REFERENCES', 'READY_FOR_REVIEW']);
  assert.equal(w.call('moveStatus', IDS.ready, 'READY_FOR_REVIEW', 'undo').ok, true);
  assert.equal(w.row(IDS.ready).notEligibleReason, '');

  // A full scholarship keeps the application out of review.
  w.call('editApplication', IDS.ready, { fullScholarship: 'Yes' }, 'student called');
  assert.deepEqual(moves(IDS.ready), ['DRAFT', 'SUBMITTED']);
  assert.match(w.call('moveStatus', IDS.ready, 'IN_COMMITTEE', 'x').message, /full scholarship answer is Yes/);
});

test('3.5 an edited phone number is in History with old, new, who and when', () => {
  const w = office();
  const before = w.row(IDS.submitted);
  assert.match(w.call('editApplication', IDS.submitted, { phone: '5125550199' }, '').message, /Give a reason/);
  assert.equal(w.call('editApplication', IDS.submitted, { phone: '(512) 555-0199' }, 'typo').message, 'Saved.');
  const row = w.row(IDS.submitted);
  assert.equal(row.phone, '5125550199');
  assert.equal(row.rev, before.rev + 1);
  const last = w.history(IDS.submitted).at(-1);
  assert.deepEqual([last.action, last.field, last.oldValue, last.newValue, last.actor, last.reason],
    ['EDITED', 'phone', before.phone, '5125550199', ADMIN, 'typo']);
  assert.match(last.at, /^\d{4}-.*Z$/);
  const count = w.rows('History').length;
  assert.match(w.call('editApplication', IDS.submitted, { phone: '5125550199' }, 'again').message, /Nothing was different/);
  assert.equal(w.rows('History').length, count);
  assert.equal(w.row(IDS.submitted).rev, row.rev);
});

test('edits refuse drafts, essays, the signature, bad values and an address already in use', () => {
  const w = office();
  const before = JSON.stringify(w.rows('Applications'));
  assert.match(w.call('editApplication', IDS.draft, { phone: '5125550199' }, 'x').message, /still a draft/);
  for (const changes of [{ essay: 'x' }, { memory: 'x' }, { signatureName: 'x' }, { status: 'DRAFT' }, { award: 'x' }, { resumeToken: 'x' }]) {
    assert.match(w.call('editApplication', IDS.submitted, changes, 'x').message, /cannot be changed here/);
  }
  assert.match(w.call('editApplication', IDS.ready, { coachId: 'SAMPLE-COACH-3-SOCCER' }, 'x').message, /cannot be changed here/);
  for (const changes of [{}, null]) assert.match(w.call('editApplication', IDS.submitted, changes, 'x').message, /Change something/);
  const reply = w.call('editApplication', IDS.submitted,
    { phone: '5', fullName: ' ', parent2Name: 'Only a name', email: 'sample0004@example.com', participation: [] }, 'x');
  assert.deepEqual(reply.problems.map((p) => p.field).sort(), ['email', 'fullName', 'parent2Email', 'participation', 'phone']);
  assert.equal(JSON.stringify(w.rows('Applications')), before);
  assert.equal(w.call('editApplication', IDS.submitted, { coachId: 'SAMPLE-COACH-3-SOCCER', email: 'New@Example.com' }, 'x').ok, true);
  assert.equal(w.row(IDS.submitted).email, 'new@example.com');
});

test('3.6 edited and deleted notes keep their old text in History', () => {
  const w = office();
  const added = w.call('addNote', IDS.ready, '=1+1 first <b>text</b>');
  const { noteId } = added.notes[0];
  assert.equal(added.notes[0].text, '=1+1 first <b>text</b>');
  w.call('editNote', noteId, 'second text');
  const gone = w.call('deleteNote', noteId);
  assert.deepEqual(gone.notes, []);
  assert.deepEqual(w.history(IDS.ready).slice(-3).map((h) => [h.action, h.oldValue, h.newValue]), [
    ['NOTE_ADDED', '', '=1+1 first <b>text</b>'],
    ['NOTE_EDITED', '=1+1 first <b>text</b>', 'second text'],
    ['NOTE_DELETED', 'second text', ''],
  ]);
  assert.equal(gone.history[0].oldValue, 'second text');
  assert.match(w.call('editNote', noteId, 'x').message, /note is gone/);
  assert.match(w.call('addNote', IDS.ready, '  ').message, /Type a note/);
  assert.match(w.call('addNote', 'TABC-SAMPLE-9999', 'x').message, /No application/);
  w.call('addNote', 'PROGRAM', 'whole cycle');
  assert.deepEqual(w.call('getProgramNotes').notes.map((n) => n.text), ['whole cycle']);
  assert.deepEqual(w.call('getApplication', IDS.ready).record.notes, []);
});

test('3.7 the dashboard sends no essays or keys, and a record sends no keys', () => {
  const w = office();
  const apps = w.rows('Applications');
  const keys = [...apps.map((r) => r.resumeToken), ...w.rows('References').map((r) => r.token)];
  assert.equal(keys.length, 18 + 24);
  const dashboard = JSON.stringify(w.app.getDashboard({}));
  for (const name of ['essay', 'memory', 'proudest', 'activities', 'honors', 'email', 'phone', 'studentId']) {
    const text = apps.find((r) => r.applicantId === IDS.ready)[name];
    assert.ok(text && !dashboard.includes(text), name);
  }
  for (const id of Object.values(IDS)) {
    const sent = dashboard + JSON.stringify(w.app.getApplication(id));
    for (const key of keys) assert.ok(!sent.includes(key));
  }
});

test('a record shows every answer, both references, notes and history', () => {
  const w = office();
  const { record } = w.call('getApplication', IDS.ready);
  const answer = (label) => record.answers.find((a) => a.label === label).text;
  assert.equal(record.answers.length, 28);
  assert.equal(answer('Student ID'), '000009');
  assert.match(answer('Head coach'), /^Fakename Coach/);
  assert.equal(record.references.length, 2);
  assert.ok(record.references[1].answers.some((a) => a.label === '[Teamwork question from TABC]' && a.text === '4'));
  assert.deepEqual(record.history.map((h) => h.newValue), ['Ready for Review', 'In KISD References', 'Submitted', 'Draft']);
  // A cell damaged by hand does not stop the pages.
  w.app.updateRow_('Applications', IDS.ready, { participation: 'oops' });
  assert.equal(w.call('getApplication', IDS.ready).ok, true);
  assert.equal(w.call('getDashboard', {}).ok, true);
});

test('resending uses the email that fits the status', () => {
  const w = office();
  assert.equal(w.call('resendEmail', IDS.draft, 'RESUME_LINK').ok, true);
  assert.match(w.state.mail.at(-1).subject, /sample0001@example\.com/);
  assert.equal(w.call('resendEmail', IDS.submitted, 'SUBMITTED').ok, true);
  assert.match(w.state.mail.at(-1).body, /We received your application/);
  for (const [id, kind] of [[IDS.draft, 'SUBMITTED'], [IDS.submitted, 'RESUME_LINK'], [IDS.submitted, 'HOLD_ALERT']]) {
    assert.match(w.call('resendEmail', id, kind).message, /does not fit/);
  }
  assert.equal(w.state.mail.length, 2);
});

test('every staff page opens, shows typed text as text and changes nothing', () => {
  const w = office();
  w.app.updateRow_('Settings', 'CYCLE', { value: '' });
  w.app.addRow_('People', { personId: '<i>x</i>', role: 'COACH', name: 'No Sport', email: 'x@example.com', active: true });
  const before = JSON.stringify(w.state.sheets);
  const open = (parameter) => w.app.doGet({ parameter });
  assert.equal(open({}).title, 'TABC scholarship dashboard');
  assert.equal(open({ p: 'notes' }).title, 'Program notes');
  const settings = open({ p: 'settings' });
  assert.equal(settings.html.match(/Needs attention/g).length, 2);
  assert.ok(settings.html.includes('&#60;i&#62;x') && !settings.html.includes('<i>x</i>'));
  const record = open({ p: 'record', id: '"><b>x</b>' });
  assert.equal(record.title, 'Applicant record');
  assert.ok(!record.html.includes('<b>x</b>'));
  assert.match(record.html, /TEST site/);
  assert.equal(JSON.stringify(w.state.sheets), before);
  assert.deepEqual(w.state.errors, []);
  w.state.active = 'other@club.example';
  for (const p of ['record', 'notes', 'settings']) assert.equal(open({ p, id: IDS.ready }).title, 'No access');
});
