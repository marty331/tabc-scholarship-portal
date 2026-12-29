import assert from 'node:assert/strict';
import test from 'node:test';
import { readyStaff } from './fakes.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const ONE = 'TABC-SAMPLE-0009';
const TWO = 'TABC-SAMPLE-0010';

function office() {
  const s = readyStaff();
  s.app.loadSampleData();
  s.state.active = 'admin@club.example';
  const print = (mode, ...ids) => plain(s.app.getPrintView(mode, ids)).packets;
  return {
    s, print,
    call: (name, ...args) => plain(s.app[name](...args)),
    rows: (tab) => plain(s.app.readRows_(tab)),
    set: (id, changes) => s.app.updateRow_('Applications', id, changes),
    essay: (id = ONE) => print('redacted', id)[0].sections[0].items.at(-1).text,
  };
}

test('5.1 everyone in a status gets a packet each, and full print has the whole record', () => {
  const w = office();
  w.s.app.addNote(ONE, 'A note');
  const page = w.s.app.doGet({ parameter: { p: 'print', mode: 'full', status: 'READY_FOR_REVIEW' } });
  assert.ok(page.html.includes(`data-ids="${ONE},${TWO}"`) && page.html.includes('data-mode="full"'));
  assert.equal(page.title, 'TABC packets');
  const packets = w.print('full', ONE, TWO);
  assert.deepEqual(packets.map((p) => p.applicantId), [ONE, TWO]);
  assert.deepEqual(packets[0].sections.map((x) => x.title.split(':')[0]),
    ['Application', 'Counselor', 'Head coach', 'Notes', 'History']);
  const text = JSON.stringify(packets);
  for (const part of ['Fakename Ready-One', 'sample0009@example.com', '000009', 'Invented University', 'A note']) assert.ok(text.includes(part), part);
  for (const row of [...w.rows('Applications'), ...w.rows('References')]) assert.ok(!text.includes(row.resumeToken ?? row.token));
});

test('5.2 the student’s own name in the essay shows as [removed], and the saved essay does not change', () => {
  const w = office();
  const before = JSON.stringify(w.s.state.sheets);
  assert.match(w.essay(), /My name is \[removed\], and being on a team/);
  assert.equal(JSON.stringify(w.s.state.sheets), before);
});

test('names are caught in every form people type them', () => {
  const w = office();
  w.set(ONE, {
    fullName: 'José Ann Smith-Jones', signatureName: 'Joe S. Jones', parent1Name: "Mary O'Brien", parent2Name: 'Al García',
    parent2Email: 'al@example.com', phone: '5125550009',
    essay: 'JOSE, José’s mom Mary O’Brien, the Smiths, Jones; smith-jones. al garcia! Joe? Ann. ' +
      'Write to sample0009@example.com or 5125550009, ID 000009. Fakename Coach-One helped. Coach said: also annual joses.',
  });
  assert.equal(w.essay(), '[removed], [removed]’s mom [removed], the [removed], [removed]; [removed]. [removed]! [removed]? [removed]. ' +
    'Write to [removed] or [removed], ID [removed]. [removed] helped. Coach said: also annual [removed].');
});

test('extra words are hidden, saved with History, and refused on drafts', () => {
  const w = office();
  w.set(ONE, { major: 'QB (star) for the River Hawks, c++ fan' });
  assert.equal(w.call('setMaskWords', ONE, ' river  hawks,\n(star), C++ ,, ').ok, true);
  assert.equal(w.rows('Applications').find((r) => r.applicantId === ONE).maskWords, 'river hawks, (star), C++');
  assert.equal(w.print('redacted', ONE)[0].sections[0].items[2].text, 'QB [removed] for the [removed], [removed] fan');
  const last = w.rows('History').at(-1);
  assert.deepEqual([last.action, last.oldValue, last.newValue], ['MASK_WORDS_CHANGED', '', 'river hawks, (star), C++']);
  assert.equal(w.call('getApplication', ONE).record.maskWords, 'river hawks, (star), C++');
  assert.match(w.call('setMaskWords', 'TABC-SAMPLE-0001', 'x').message, /still a draft/);
  assert.equal(w.call('setMaskWords', ONE, 'x'.repeat(1001)).ok, false);
  assert.equal(w.call('setMaskWords', ONE, '').ok, true);
});

test('5.3 a new column never appears in redacted print', () => {
  const w = office();
  const sheet = w.s.sheet('Applications');
  sheet.cells[0].push('testColumn');
  sheet.maxColumns = Math.max(sheet.maxColumns, sheet.cells[0].length);
  for (const row of sheet.cells.slice(1)) row[sheet.cells[0].length - 1] = 'SECRET';
  assert.equal(w.rows('Applications').find((r) => r.applicantId === ONE).testColumn, 'SECRET');
  assert.ok(!JSON.stringify(w.print('redacted', ONE)).includes('SECRET'));
});

test('redacted print shows only the agreed answers', () => {
  const w = office();
  const everything = Object.fromEntries(w.s.sheet('Applications').cells[0]
    .filter((name) => !['applicantId', 'status', 'participation', 'coachId', 'counselorId', 'athleticsGrades', 'collegeAccepted',
      'fullScholarship', 'rev'].includes(name)).map((name) => [name, `valueOf_${name}.`]));
  w.set(ONE, { ...everything, participation: '[{"role":"Trainer","sport":"Fencing"}]' });
  const text = JSON.stringify(w.print('redacted', ONE));
  const shown = [...text.matchAll(/valueOf_(\w+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(shown, ['activities', 'essay', 'honors', 'major', 'memory', 'proudest']);
  assert.ok(!/Trainer|Fencing|Ready for Review|sample data/.test(text));
});

test('5.4 no packet holds any sample student’s name, email, student ID, or the coach or counselor', () => {
  const w = office();
  const rows = w.rows('Applications');
  for (const row of rows) {
    const text = JSON.stringify(w.print('redacted', row.applicantId)).replaceAll(row.applicantId, '');
    for (const hidden of [row.fullName, row.fullName.split(' ')[1], row.email, row.studentId, row.phone, row.parent1Name, row.parent1Email,
      'Fakename', 'coach.', 'counselor.']) assert.ok(!text.includes(hidden), `${row.applicantId} ${hidden}`);
  }
});

test('redacted references: answers show, names in comments do not, and a surname like No hides nothing it should not', () => {
  const w = office();
  const refs = w.rows('References').filter((r) => r.applicantId === ONE);
  w.set(ONE, { fullName: 'Mina No' });
  w.s.app.updateRow_('References', refs[0].referenceId, { academicEligible: 'No', comment: 'Mina is great. Counselor-Two agrees.' });
  const packet = w.print('redacted', ONE)[0];
  assert.deepEqual(packet.sections.map((x) => x.title), ['Application', 'Counselor form', 'Head coach form']);
  assert.deepEqual(packet.sections[1].items.map((x) => x.text), ['No', '4.5', 'Yes', '[removed] is great. [removed] agrees.']);
  assert.deepEqual(packet.sections[2].items.map((x) => x.text), ['4', '4', '4', 'Invented answer.', 'Invented comment.']);
  assert.equal(w.print('redacted', 'TABC-SAMPLE-0007')[0].sections[1].items[0].text, 'Not received');
});

test('print pages: the title is the applicant ID only, unclear requests are redacted, bad ones are refused', () => {
  const w = office();
  const open = (parameter) => w.s.app.doGet({ parameter: { p: 'print', ...parameter } });
  const one = open({ id: ONE, mode: 'full' });
  assert.equal(one.title, ONE);
  assert.ok(one.html.includes(`<title>${ONE}</title>`) && !one.html.includes('Fakename'));
  assert.ok(open({ id: ONE, mode: 'ful' }).html.includes('data-mode="redacted"'));
  const bad = open({ id: '"><b>x', status: 'DRAFT' });
  assert.equal(bad.title, 'TABC packets');
  assert.ok(bad.html.includes('data-ids=""') && !bad.html.includes('<b>x'));
  for (const args of [['full', []], ['other', [ONE]], ['full', ['nope']], ['full', null]]) assert.equal(w.call('getPrintView', ...args).ok, false);
  assert.deepEqual(w.s.state.errors, []);
});
