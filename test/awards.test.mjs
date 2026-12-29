import assert from 'node:assert/strict';
import test from 'node:test';
import { readyStaff } from './fakes.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const [READY, READY2, HOLDER, COMMITTEE, COMMITTEE2, WINNER, NOT_SELECTED] =
  [9, 10, 11, 13, 14, 15, 17].map((n) => `TABC-SAMPLE-${String(n).padStart(4, '0')}`);
const FIRST = '[Memorial award 1 from TABC]';

function office() {
  const s = readyStaff();
  s.app.loadSampleData();
  s.state.active = 'admin@club.example';
  const rows = (tab) => plain(s.app.readRows_(tab));
  return {
    s, rows,
    call: (name, ...args) => plain(s.app[name](...args)),
    row: (id) => rows('Applications').find((r) => r.applicantId === id),
    history: (id) => rows('History').filter((r) => r.applicantId === id),
  };
}

test('5.5 a Memorial award can be held by one person', () => {
  const w = office();
  const refused = w.call('awardMemorial', READY, FIRST);
  assert.match(refused.message, new RegExp(`${HOLDER} already has this award`));
  assert.equal(w.row(READY).status, 'READY_FOR_REVIEW');
  w.call('moveStatus', HOLDER, 'READY_FOR_REVIEW', 'Mistake');
  assert.equal(w.call('awardMemorial', READY, FIRST).ok, true);
  assert.match(w.call('awardMemorial', READY2, FIRST).message, /already has this award/);
  const row = w.row(READY);
  assert.deepEqual([row.status, row.award], ['AWARDED_MEMORIAL', FIRST]);
  assert.match(row.awardedAt, /^\d{4}-.*Z$/);
  assert.deepEqual(w.history(READY).slice(-2).map((h) => [h.action, h.newValue, h.actor]),
    [['STATUS_CHANGED', 'AWARDED_MEMORIAL', 'admin@club.example'], ['AWARD_GIVEN', FIRST, 'admin@club.example']]);
  assert.equal(w.s.state.mail.length, 0);
});

test('5.6 nobody with a full scholarship can receive any award', () => {
  const w = office();
  w.call('moveStatus', HOLDER, 'READY_FOR_REVIEW', 'x');
  for (const id of [READY, COMMITTEE]) w.call('editApplication', id, { fullScholarship: 'Yes' }, 'called');
  const before = JSON.stringify(w.rows('Applications'));
  assert.match(w.call('awardMemorial', READY, FIRST).message, /full scholarship/);
  assert.match(w.call('recordResult', COMMITTEE, 'AWARDED_OTHS').message, /full scholarship/);
  assert.equal(JSON.stringify(w.rows('Applications')), before);
  assert.deepEqual(w.call('getApplication', READY).record.awardActions, { memorials: [], results: [] });
  assert.equal(w.call('recordResult', COMMITTEE, 'NOT_SELECTED').ok, true);
});

test('5.7 undoing returns to the earlier status, clears the award, and keeps the reason', () => {
  const w = office();
  for (const [id, to] of [[HOLDER, 'READY_FOR_REVIEW'], [WINNER, 'IN_COMMITTEE'], [NOT_SELECTED, 'IN_COMMITTEE']]) {
    const { award } = w.row(id);
    assert.match(w.call('moveStatus', id, to, ' ').message, /Give a reason/);
    assert.match(w.call('moveStatus', id, 'SUBMITTED', 'x').message, /cannot move/);
    assert.equal(w.call('getApplication', id).record.canUndo, true);
    assert.equal(w.call('moveStatus', id, to, 'Recorded by mistake').ok, true);
    const row = w.row(id);
    assert.deepEqual([row.status, row.award, row.awardedAt], [to, '', '']);
    const last = w.history(id).at(-1);
    assert.deepEqual([last.newValue, last.reason], [to, 'Recorded by mistake']);
    if (award) assert.equal(w.history(id).find((h) => h.action === 'AWARD_REMOVED').oldValue, award);
  }
});

test('an award can be undone after a full scholarship comes up, then marked Not eligible', () => {
  const w = office();
  w.call('editApplication', WINNER, { fullScholarship: 'Yes' }, 'called');
  assert.equal(w.call('moveStatus', WINNER, 'IN_COMMITTEE', 'Full scholarship').ok, true);
  assert.equal(w.call('markNotEligible', WINNER, 'Full scholarship').ok, true);
});

test('awards and results follow the status table', () => {
  const w = office();
  for (const id of [COMMITTEE, HOLDER, 'TABC-SAMPLE-0001']) assert.match(w.call('awardMemorial', id, FIRST).message, /works only while/);
  for (const id of [READY, WINNER]) assert.match(w.call('recordResult', id, 'AWARDED_OTHS').message, /works only while/);
  assert.match(w.call('awardMemorial', READY, 'Made up').message, /Choose one/);
  for (const bad of ['AWARDED_MEMORIAL', 'DRAFT', '', null]) assert.match(w.call('recordResult', COMMITTEE, bad).message, /Choose Awarded/);
  assert.equal(w.call('recordResult', COMMITTEE, 'AWARDED_OTHS').ok, true);
  assert.deepEqual([w.row(COMMITTEE).status, w.row(COMMITTEE).award], ['AWARDED_OTHS', 'OTHS ABC']);
  assert.equal(w.call('recordResult', COMMITTEE2, 'NOT_SELECTED').ok, true);
  assert.equal(w.row(COMMITTEE2).award, '');
});

test('the committee round moves everyone who is ready, and skips a full scholarship', () => {
  const w = office();
  w.call('editApplication', READY2, { fullScholarship: 'Yes' }, 'called');
  const others = () => JSON.stringify(w.rows('Applications').filter((r) => ![READY].includes(r.applicantId)));
  const before = others();
  assert.match(w.call('openCommitteeRound').message, /: 1\. Skipped: 1/);
  assert.equal(w.row(READY).status, 'IN_COMMITTEE');
  assert.equal(others(), before);
  assert.equal(w.history(READY).at(-1).reason, 'Committee round opened');
  assert.match(w.call('openCommitteeRound').message, /: 0\. Skipped: 1/);
});
