import assert from 'node:assert/strict';
import test from 'node:test';
import { loadProject, publicWith, readyStaff } from './fakes.mjs';

const setSetting = (s, key, value) => s.app.updateRow_('Settings', key, { value });
const history = (s) => s.app.readRows_('History');

test('1.7 typed text reads back exactly', () => {
  const s = readyStaff();
  s.app.testRoundTrip();
  for (const text of ['=1+1', '00123', '<b>hi</b>', "'quoted"]) {
    s.app.addRow_('Notes', { noteId: text, text });
    assert.equal(s.app.readRows_('Notes').at(-1).text, text);
  }
});

test('updates write only changed cells and find columns by name', () => {
  const s = readyStaff();
  s.app.addRow_('Notes', { noteId: 'N1', text: 'old', author: 'a' });
  const notes = s.sheet('Notes');
  notes.cells.forEach((row) => row.reverse()); // move every column
  notes.writes = 0;
  const changes = s.app.updateRow_('Notes', 'N1', { text: 'new', author: 'a' });
  assert.equal(notes.writes, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(changes)), [{ field: 'text', oldValue: 'old', newValue: 'new' }]);
  assert.equal(s.app.readRows_('Notes')[0].text, 'new');
});

test('bad writes are refused, and the lock is released', () => {
  const s = readyStaff();
  s.app.addRow_('Notes', { noteId: 'N1' });
  assert.throws(() => s.app.updateRow_('Notes', 'N1', { nope: 1 }), /no column named nope/);
  assert.throws(() => s.app.updateRow_('Notes', 'N2', { text: 'x' }), /No row/);
  assert.throws(() => s.app.addRow_('Notes', { nope: 1 }), /no column named nope/);
  s.app.addRow_('Notes', { noteId: 'N1' });
  assert.throws(() => s.app.updateRow_('Notes', 'N1', { text: 'x' }), /More than one/);
  assert.equal(s.state.locked, false);
});

test('missing or mismatched Script Properties stop the code', () => {
  assert.throws(() => loadProject('public', { properties: { ENV: null } }).app.spreadsheet_(), /ENV is missing/);
  assert.throws(() => loadProject('public', { properties: { ENV: 'test' } }).app.env_(), /TEST or LIVE/);
  assert.throws(() => loadProject('public', { properties: { EMAIL_MODE: 'SEND' } }).app.emailMode_(), /REDIRECT/);
  assert.throws(() => loadProject('public', { properties: { ENV: 'LIVE' } }).app.emailMode_(), /SEND/);
});

test('1.6 TEST email is redirected, names the recipient and is logged', () => {
  const s = readyStaff();
  s.app.testEmail();
  assert.equal(s.state.mail.length, 1);
  assert.equal(s.state.mail[0].to, 'inbox@example.com');
  assert.match(s.state.mail[0].subject, /student@example\.com/);
  assert.match(s.state.mail[0].body, /TABC-TEST-0000/);
  assert.equal(history(s).at(-1).action, 'EMAIL_SENT');
});

test('a failed email is logged and does not throw', () => {
  const s = readyStaff();
  s.state.mailError = 'Quota reached';
  const words = { applicantId: 'x', link: 'y', deadline: 'z' };
  assert.equal(s.app.sendEmail_('RESUME_LINK', 'a@example.com', words, { actor: 'system' }), false);
  assert.equal(history(s).at(-1).action, 'EMAIL_FAILED');
  assert.equal(history(s).at(-1).reason, 'Quota reached');
  s.state.mailError = null;
  assert.equal(s.app.sendEmail_('RESUME_LINK', 'a@example.com', {}, { actor: 'system' }), false);
  assert.equal(s.app.sendEmail_('RESUME_LINK', 'a@example.com, b@example.com', words, { actor: 'system' }), false);
  s.state.properties.EMAIL_MODE = 'SEND';
  assert.equal(s.app.sendEmail_('RESUME_LINK', 'a@example.com', words, { actor: 'system' }), false);
  assert.equal(s.state.mail.length, 0);
});

test('typed text cannot fill in other template words', () => {
  const { app } = loadProject('public');
  assert.equal(app.fillWords_('{{name}} {{link}}', { name: '{{link}} $&', link: 'L' }), '{{link}} $& L');
});

test('private link keys never reach History', () => {
  const s = readyStaff();
  assert.throws(() => s.app.addHistory_({ actor: 'a', action: 'b', field: 'resumeToken' }), /never go in History/);
  const key = s.app.Utilities.getUuid() + s.app.Utilities.getUuid();
  for (const token of [key, key.replaceAll('-', '')]) {
    s.app.addHistory_({ actor: 'a', action: 'b', reason: `see ?t=${token} now` });
    assert.equal(history(s).at(-1).reason, 'see ?t=[private link] now');
  }
});

test('settings: blanks, bad dates and bad lists are reported; dates are Central time', () => {
  const s = readyStaff();
  assert.equal(s.app.settingProblems_(s.app.readSettings_()).length, 0);
  assert.equal(s.app.settingDate_('2027-02-15 23:59').toISOString(), '2027-02-16T05:59:00.000Z');
  for (const bad of ['', '2027-02-30 10:00', '2027-02-15', 'soon']) assert.equal(s.app.settingDate_(bad), null);
  setSetting(s, 'CYCLE', ' ');
  setSetting(s, 'COACH_QUESTIONS', 'not json');
  assert.deepEqual([...s.app.settingProblems_(s.app.readSettings_())], ['CYCLE', 'COACH_QUESTIONS']);
});

test('1.2 the Start page opens and shows typed wording as text', () => {
  const s = readyStaff();
  setSetting(s, 'ELIGIBILITY_TEXT', '<b>hi</b>');
  const p = publicWith(s);
  const page = p.app.doGet({ parameter: {} });
  assert.match(page.html, /Apply by/);
  assert.match(page.html, /TEST site/);
  assert.match(page.meta.viewport, /device-width/);
  assert.ok(!page.html.includes('<b>hi</b>'));
  assert.ok(page.html.includes('&#60;b&#62;hi'));
  assert.deepEqual(p.state.errors, []);
});

test('the public site is closed when a setting is blank, it is too early or setup is missing', () => {
  const s = readyStaff();
  const heading = () => publicWith(s).app.doGet({ parameter: {} }).title;
  setSetting(s, 'APPLICATIONS_CLOSE', '2026-01-02 00:00');
  assert.match(publicWith(s).app.doGet({ parameter: {} }).html, /You cannot start a new one/);
  setSetting(s, 'APPLICATIONS_CLOSE', '2099-01-01 00:00');
  assert.equal(heading(), 'TABC scholarship application');
  setSetting(s, 'APPLICATIONS_OPEN', '2098-01-01 00:00');
  assert.equal(heading(), 'Applications are not open');
  setSetting(s, 'APPLICATIONS_OPEN', '2026-01-01 00:00');
  setSetting(s, 'LONG_TEXT_MAX', 'lots');
  assert.equal(heading(), 'Applications are not open');
  setSetting(s, 'LONG_TEXT_MAX', 1500);
  setSetting(s, 'TERMS_TEXT', '');
  assert.equal(heading(), 'Applications are not open');
  assert.equal(loadProject('public', { properties: { ENV: null } }).app.doGet().title, 'Applications are not open');
});

test('opening any public link gives a plain message and changes nothing', () => {
  const s = readyStaff();
  const before = JSON.stringify(s.state.sheets);
  const page = publicWith(s).app.doGet({ parameter: { p: 'apply', t: 'secret-key' } });
  assert.equal(page.title, 'This link does not work');
  assert.ok(!page.html.includes('secret-key'));
  assert.equal(JSON.stringify(s.state.sheets), before);
});
