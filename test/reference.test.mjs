import assert from 'node:assert/strict';
import test from 'node:test';
import { publicWith, readyStaff } from './fakes.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const SUBMITTED = 'TABC-SAMPLE-0003';
const WAITING = 'TABC-SAMPLE-0007';
const HELD = 'TABC-SAMPLE-0008';
const YES = { answers: { academicEligible: 'Yes', weightedGpa: '4.25', behaviorEligible: 'Yes' }, comment: '', attested: true };
const COACH = { answers: { character: '5', workHabits: '4', teamwork: '3', shortComment: '=1+1' }, comment: '<b>hi</b>', attested: true };

function office() {
  const s = readyStaff();
  s.app.loadSampleData();
  s.state.active = 'admin@club.example';
  const p = publicWith(s);
  const rows = (tab) => plain(s.app.readRows_(tab));
  const link = (mail) => mail.body.match(/\?p=ref&t=(\S+)/)[1];
  return {
    s, p, rows,
    call: (name, ...args) => plain(s.app[name](...args)),
    ask: (name, ...args) => plain(p.app[name](...args)),
    row: (id) => rows('Applications').find((r) => r.applicantId === id),
    refs: (id) => rows('References').filter((r) => r.applicantId === id),
    history: (id) => rows('History').filter((r) => r.applicantId === id),
    set: (key, value) => s.app.updateRow_('Settings', key, { value }),
    title: (t) => p.app.doGet({ parameter: { p: 'ref', t } }).title,
    // Verifies an application and returns the keys from the two emails.
    verify(id = SUBMITTED) {
      const before = s.state.mail.length;
      const reply = plain(s.app.verifyEligibility(id));
      assert.equal(reply.ok, true, reply.message);
      const mail = s.state.mail.slice(before);
      const to = (who) => link(mail.find((m) => m.subject.includes(`[TEST for ${who}`)));
      return { mail, counselor: to('counselor'), coach: to('coach') };
    },
  };
}

test('4.1 verifying sends two emails with two different links', () => {
  const w = office();
  const { mail, counselor, coach } = w.verify();
  assert.equal(mail.length, 2);
  assert.notEqual(counselor, coach);
  assert.equal(w.row(SUBMITTED).status, 'IN_REFERENCES');
  assert.deepEqual(w.refs(SUBMITTED).map((r) => [r.role, r.status]), [['COUNSELOR', 'SENT'], ['COACH', 'SENT']]);
  assert.match(w.call('verifyEligibility', SUBMITTED).message, /Only an application that is Submitted/);
  assert.equal(w.s.state.mail.length, 2);
  for (const key of [counselor, coach]) {
    assert.ok(!JSON.stringify(w.rows('History')).includes(key));
    assert.ok(!JSON.stringify(w.call('getApplication', SUBMITTED)).includes(key));
  }
});

test('verifying checks everything before it changes anything', () => {
  const refuse = (change, message) => {
    const w = office();
    change(w);
    const before = JSON.stringify(w.s.state.sheets);
    assert.match(w.call('verifyEligibility', SUBMITTED).message, message);
    assert.equal(JSON.stringify(w.s.state.sheets), before);
    assert.equal(w.s.state.mail.length, 0);
  };
  refuse((w) => w.s.app.updateRow_('Applications', SUBMITTED, { fullScholarship: 'Yes' }), /full scholarship/);
  refuse((w) => w.s.app.updateRow_('People', w.row(SUBMITTED).coachId, { active: false }), /Pick an active head coach/);
  refuse((w) => w.s.app.updateRow_('People', w.row(SUBMITTED).counselorId, { email: 'nope' }), /Pick an active counselor/);
  refuse((w) => w.set('REFERENCES_CLOSE', '2026-01-02 00:00'), /links are closed/);
});

test('4.2 a reference link shows the main identifiers and nothing from the application', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  const before = JSON.stringify(w.s.state.sheets);
  const app = w.row(SUBMITTED);
  for (const key of [counselor, coach]) {
    assert.equal(w.title(key), 'TABC scholarship reference');
    const { view } = w.ask('loadReference', key);
    assert.deepEqual(view.student.map((x) => x.text), [app.fullName, SUBMITTED, '2027', 'Soccer']);
    const sent = JSON.stringify(view);
    for (const name of ['studentId', 'email', 'phone', 'parent1Name', 'parent1Email', 'collegePlan', 'major', 'honors',
      'activities', 'proudest', 'memory', 'essay', 'resumeToken']) assert.ok(app[name] && !sent.includes(app[name]), name);
    assert.ok(!sent.includes(counselor) && !sent.includes(coach));
  }
  assert.equal(JSON.stringify(w.s.state.sheets), before);
});

test('bad, replaced and application links are all refused the same way', () => {
  const w = office();
  const { counselor } = w.verify();
  const changed = (counselor[0] === 'a' ? 'b' : 'a') + counselor.slice(1);
  for (const bad of [changed, '', undefined, 7, w.row(SUBMITTED).resumeToken]) {
    assert.equal(w.title(bad), 'This link does not work');
    assert.match(w.ask('loadReference', bad).message, /^This link does not work/);
    assert.match(w.ask('submitReference', bad, YES).message, /^This link does not work/);
  }
  assert.match(w.ask('loadApplication', counselor).message, /^This link does not work/);
});

test('4.3 both forms, all Yes, move the application to Ready for Review', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  assert.equal(w.ask('submitReference', counselor, YES).ok, true);
  assert.equal(w.row(SUBMITTED).status, 'IN_REFERENCES');
  assert.equal(w.ask('submitReference', coach, COACH).ok, true);
  assert.equal(w.row(SUBMITTED).status, 'READY_FOR_REVIEW');
  const [c, h] = w.refs(SUBMITTED);
  assert.deepEqual([c.status, c.academicEligible, c.weightedGpa, c.behaviorEligible], ['SUBMITTED', 'Yes', 4.25, 'Yes']);
  assert.deepEqual(JSON.parse(h.coachAnswers), { character: 5, workHabits: 4, teamwork: 3, shortComment: '=1+1' });
  assert.equal(h.comment, '<b>hi</b>');
  assert.match(h.attestedAt, /^\d{4}-.*Z$/);
  assert.equal(w.s.state.mail.length + w.p.state.mail.length, 2);
  assert.equal(w.p.state.locked, false);
});

test('4.4 one No holds the application and emails every active admin without the reason', () => {
  const w = office();
  w.s.app.addRow_('People', { personId: 'A2', role: 'ADMIN', name: 'Two', email: 'two@club.example', active: true });
  w.s.app.addRow_('People', { personId: 'A3', role: 'ADMIN', name: 'Left', email: 'left@club.example', active: false });
  const { counselor, coach } = w.verify();
  const no = { ...YES, answers: { ...YES.answers, behaviorEligible: 'No' } };
  assert.equal(w.ask('submitReference', counselor, no).ok, true);
  assert.equal(w.row(SUBMITTED).holdReason, 'Counselor answered No: Behavior eligibility');
  assert.deepEqual(w.p.state.mail.map((m) => m.subject.match(/for (\S+)\]/)[1]), ['admin@club.example', 'two@club.example']);
  assert.ok(w.p.state.mail[0].body.includes(`https://staff.example/exec?p=record&id=${SUBMITTED}`));
  assert.ok(!/Behavior|Fakename|\bNo\b/.test(w.p.state.mail[0].body + w.p.state.mail[0].subject));
  w.ask('submitReference', coach, COACH);
  assert.equal(w.row(SUBMITTED).status, 'IN_REFERENCES');
  assert.equal(w.call('getDashboard', { search: SUBMITTED }).applicants[0].onHold, true);

  assert.match(w.call('clearHold', SUBMITTED, ' ').message, /Give a reason/);
  assert.match(w.call('clearHold', SUBMITTED, 'Spoke to school').message, /moved to Ready for Review/);
  const cleared = w.history(SUBMITTED).find((h) => h.action === 'HOLD_CLEARED');
  assert.deepEqual([cleared.oldValue, cleared.reason], ['Counselor answered No: Behavior eligibility', 'Spoke to school']);
  assert.match(w.call('clearHold', SUBMITTED, 'x').message, /not on hold/);
});

test('a hold is saved even if the alert cannot be sent', () => {
  const w = office();
  const { counselor } = w.verify();
  w.p.state.properties.STAFF_URL = null;
  assert.equal(w.ask('submitReference', counselor, { ...YES, answers: { ...YES.answers, academicEligible: 'No' } }).ok, true);
  assert.match(w.row(SUBMITTED).holdReason, /Academic/);
  assert.equal(w.history(SUBMITTED).at(-1).action, 'EMAIL_FAILED');
});

test('4.5 changing the coach stops the old link and the new one works', () => {
  const w = office();
  const { coach } = w.verify();
  assert.match(w.call('changeReference', SUBMITTED, 'COACH', 'SAMPLE-COACH-2-VOLLEYBALL', '').message, /Give a reason/);
  for (const [role, person] of [['COACH', 'SAMPLE-COUNSELOR-1'], ['COACH', ''], ['constructor', 'x'], ['ADMIN', 'A1']]) {
    assert.equal(w.call('changeReference', SUBMITTED, role, person, 'x').ok, false);
  }
  assert.equal(w.refs(SUBMITTED).length, 2);
  assert.match(w.call('changeReference', SUBMITTED, 'COACH', 'SAMPLE-COACH-2-VOLLEYBALL', 'On leave').message, /new link was emailed/);
  const fresh = w.s.state.mail.at(-1).body.match(/t=(\S+)/)[1];
  assert.equal(w.title(coach), 'This link does not work');
  assert.match(w.ask('loadReference', coach).message, /^This link does not work/);
  assert.match(w.ask('submitReference', coach, COACH).message, /^This link does not work/);
  assert.equal(w.ask('loadReference', fresh).view.open, true);
  assert.equal(w.row(SUBMITTED).coachId, 'SAMPLE-COACH-2-VOLLEYBALL');
  assert.equal(w.history(SUBMITTED).find((h) => h.action === 'REFERENCE_REPLACED').reason, 'On leave');
  assert.match(w.call('changeReference', 'TABC-SAMPLE-0009', 'COACH', 'SAMPLE-COACH-2-VOLLEYBALL', 'x').message, /only while/);
});

test('4.6 waiving a missing coach form moves on, with the reason in History', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  w.ask('submitReference', counselor, YES);
  assert.match(w.call('waiveReference', SUBMITTED, 'COACH', '').message, /Give a reason/);
  assert.match(w.call('waiveReference', SUBMITTED, 'COUNSELOR', 'x').message, /nothing to waive/);
  assert.match(w.call('waiveReference', SUBMITTED, 'COACH', 'Coach retired').message, /moved to Ready for Review/);
  assert.equal(w.row(SUBMITTED).status, 'READY_FOR_REVIEW');
  assert.equal(w.history(SUBMITTED).find((h) => h.action === 'REFERENCE_WAIVED').reason, 'Coach retired');
  assert.equal(w.ask('loadReference', coach).view.open, false);
  assert.match(w.ask('submitReference', coach, COACH).message, /not accepting/);
});

test('waiving does not get past a hold or a full scholarship', () => {
  const w = office();
  assert.equal(w.call('waiveReference', HELD, 'COACH', 'x').record.statusLabel, 'In KISD References');
  const { counselor } = w.verify();
  w.ask('submitReference', counselor, YES);
  w.call('editApplication', SUBMITTED, { fullScholarship: 'Yes' }, 'called');
  assert.equal(w.call('waiveReference', SUBMITTED, 'COACH', 'x').record.statusLabel, 'In KISD References');
});

test('4.7 only due reminders go out, once each, up to the maximum', () => {
  const w = office();
  w.s.state.active = '';
  assert.equal(w.s.app.sendReminders(), undefined);
  assert.equal(w.s.state.mail.length, 1);
  assert.match(w.s.state.mail[0].subject, /Reminder.*Fakename References-One/);
  w.s.app.sendReminders();
  assert.equal(w.s.state.mail.length, 1);
  const due = w.refs(WAITING).find((r) => r.role === 'COUNSELOR');
  assert.equal(due.reminderCount, 1);

  const age = (days) => w.s.app.updateRow_('References', due.referenceId, { lastReminderAt: new Date(Date.now() - days * 864e5) });
  age(4);
  w.s.app.sendReminders();
  assert.equal(w.s.state.mail.length, 1);
  w.s.state.mailError = 'Quota';
  age(5);
  w.s.app.sendReminders();
  assert.equal(w.refs(WAITING)[0].reminderCount, 1);
  w.s.state.mailError = null;
  for (let i = 0; i < 4; i++) { age(5); w.s.app.sendReminders(); }
  assert.equal(w.s.state.mail.length, 3);
  assert.equal(w.refs(WAITING)[0].reminderCount, 3);
});

test('no reminder after an answer, a pause or the deadline, or with broken settings', () => {
  for (const change of [
    (w) => w.ask('submitReference', w.refs(WAITING)[0].token, YES),
    (w) => w.call('moveStatus', WAITING, 'SUBMITTED', 'x'),
    (w) => w.set('REFERENCES_CLOSE', '2026-01-02 00:00'),
  ]) {
    const w = office();
    change(w);
    w.s.app.sendReminders();
    assert.equal(w.s.state.mail.length, 0);
  }
  const w = office();
  w.set('REMINDER_MAX', '');
  assert.throws(() => w.s.app.sendReminders(), /REMINDER_MAX/);
});

test('installTriggers makes one timer, however often it runs', () => {
  const s = readyStaff();
  s.app.installTriggers();
  s.app.installTriggers();
  assert.deepEqual(s.state.triggers, ['sendReminders']);
});

test('4.8 a submitted link is read-only', () => {
  const w = office();
  const { counselor } = w.verify();
  w.ask('submitReference', counselor, { ...YES, comment: 'Good' });
  const before = JSON.stringify(w.s.state.sheets);
  const { view } = w.ask('loadReference', counselor);
  assert.equal(view.submitted, true);
  assert.deepEqual(view.answers.map((a) => a.text), ['Yes', '4.25', 'Yes', 'Good']);
  const again = w.ask('submitReference', counselor, YES);
  assert.match(again.message, /already submitted/);
  assert.equal(again.reload, true);
  assert.equal(JSON.stringify(w.s.state.sheets), before);
  w.set('REFERENCES_CLOSE', '2026-01-02 00:00');
  assert.equal(w.title(counselor), 'TABC scholarship reference');
});

test('every problem on a form is listed, and nothing is saved', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  const before = JSON.stringify(w.s.state.sheets);
  const fields = (key, given) => w.ask('submitReference', key, given).problems.map((p) => p.field);
  assert.deepEqual(fields(counselor, null), ['academicEligible', 'weightedGpa', 'behaviorEligible', 'attested']);
  for (const gpa of ['6.1', '-1', 'abc', '1e1', '', '99']) {
    assert.deepEqual(fields(counselor, { ...YES, answers: { ...YES.answers, weightedGpa: gpa } }), ['weightedGpa'], gpa);
  }
  assert.deepEqual(fields(coach, { answers: { character: '6', workHabits: 4, shortComment: 'x'.repeat(1501) }, comment: 'x'.repeat(1501), attested: 'yes' }),
    ['character', 'workHabits', 'teamwork', 'shortComment', 'comment', 'attested']);
  assert.equal(JSON.stringify(w.s.state.sheets), before);
});

test('after the deadline an unanswered link stops working', () => {
  const w = office();
  const { counselor } = w.verify();
  w.set('REFERENCES_CLOSE', '2026-01-02 00:00');
  assert.equal(w.title(counselor), 'This link does not work');
  assert.match(w.ask('submitReference', counselor, YES).message, /deadline has passed/);
  assert.match(w.call('resendEmail', SUBMITTED, 'COACH_REQUEST').message, /links are closed/);
});

test('moving back to Submitted pauses links, and verifying again sends only what is missing', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  w.ask('submitReference', counselor, YES);
  w.call('moveStatus', SUBMITTED, 'SUBMITTED', 'Check something');
  assert.equal(w.ask('loadReference', coach).view.open, false);
  assert.match(w.ask('submitReference', coach, COACH).message, /not accepting/);
  const sent = w.s.state.mail.length;
  w.call('verifyEligibility', SUBMITTED);
  assert.equal(w.s.state.mail.length, sent + 1);
  assert.ok(w.s.state.mail.at(-1).body.includes(coach));
  assert.equal(w.ask('submitReference', coach, COACH).ok, true);
  assert.equal(w.row(SUBMITTED).status, 'READY_FOR_REVIEW');

  // With both already done, verifying again goes straight to review and sends nothing.
  w.call('moveStatus', SUBMITTED, 'SUBMITTED', 'again');
  assert.match(w.call('verifyEligibility', SUBMITTED).message, /moved to Ready for Review/);
  assert.equal(w.s.state.mail.length, sent + 1);
});

test('a coach edited while paused gets a new link, and the old one stops', () => {
  const w = office();
  const { coach } = w.verify();
  w.call('moveStatus', SUBMITTED, 'SUBMITTED', 'x');
  w.call('editApplication', SUBMITTED, { coachId: 'SAMPLE-COACH-2-VOLLEYBALL' }, 'wrong coach');
  const again = w.verify();
  assert.notEqual(again.coach, coach);
  assert.equal(w.title(coach), 'This link does not work');
});

test('requests can be resent, with the same link, only while waiting', () => {
  const w = office();
  const { counselor, coach } = w.verify();
  assert.match(w.call('resendEmail', SUBMITTED, 'COACH_REQUEST').message, /Email sent to Fakename Coach/);
  assert.ok(w.s.state.mail.at(-1).body.includes(coach));
  w.ask('submitReference', counselor, YES);
  assert.match(w.call('resendEmail', SUBMITTED, 'COUNSELOR_REQUEST').message, /not waiting/);
  w.s.state.mailError = 'Quota';
  assert.match(w.call('resendEmail', SUBMITTED, 'COACH_REQUEST').message, /email failed/);
});

test('a mistake in the coach questions is reported as a setting that needs attention', () => {
  const w = office();
  for (const bad of ['[{}]', '[{"key":"a","label":"A","type":"NOPE"}]',
    '[{"key":"a","label":"A","type":"TEXT"},{"key":"a","label":"B","type":"TEXT"}]', '[null]']) {
    w.set('COACH_QUESTIONS', bad);
    assert.deepEqual(plain(w.s.app.settingProblems_(w.s.app.readSettings_())), ['COACH_QUESTIONS'], bad);
  }
});
