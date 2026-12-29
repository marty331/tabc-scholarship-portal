import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, loadProject, readyStaff } from './fakes.mjs';

test('1.1 setupSheet twice: seven tabs, no duplicates, nothing lost', () => {
  const s = readyStaff();
  s.app.updateRow_('Settings', 'CYCLE', { value: '2031' });
  const before = JSON.stringify(s.state.sheets.map((x) => [x.name, x.cells]));
  s.app.setupSheet();
  assert.equal(JSON.stringify(s.state.sheets.map((x) => [x.name, x.cells])), before);
  assert.deepEqual(s.state.sheets.map((x) => x.name),
    ['Applications', 'References', 'Notes', 'History', 'Settings', 'People', 'Templates']);
  assert.equal(s.state.timeZone, 'America/Chicago');
  assert.equal(s.sheet('Applications').cells[0].length, 41);
});

test('setupSheet restores a missing column and leaves extra ones alone', () => {
  const s = readyStaff();
  const notes = s.sheet('Notes');
  notes.cells[0][4] = 'myOwnColumn';
  s.app.setupSheet();
  assert.equal(notes.cells[0][4], 'myOwnColumn');
  assert.equal(notes.cells[0].filter((h) => h === 'text').length, 1);
});

test('setupSheet never touches a first tab that has something in it', () => {
  const s = loadProject('staff', { active: 'owner@club.example' });
  s.sheet('Sheet1').cells = [['keep me']];
  s.app.setupSheet();
  assert.deepEqual(s.sheet('Sheet1').cells, [['keep me']]);
  assert.equal(s.state.sheets.length, 8);
});

test('LIVE setup leaves values blank, so the site stays closed', () => {
  const s = readyStaff({ properties: { ENV: 'LIVE', EMAIL_MODE: 'SEND', TEST_INBOX: null } });
  const settings = s.app.readSettings_();
  assert.equal(Object.keys(settings).length, 17);
  assert.ok(Object.values(settings).every((v) => v === ''));
  assert.equal(s.app.applicationsOpen_(settings, new Date()), false);
});

test('1.3 an admin is greeted by email', () => {
  const s = readyStaff();
  s.state.active = 'admin@club.example';
  const page = s.app.doGet();
  assert.equal(page.title, 'TABC scholarship dashboard');
  assert.match(page.html, /Hello, admin@club\.example/);
});

test('1.4 and 1.5 everyone else is refused, with help switching accounts', () => {
  const s = readyStaff();
  s.app.addRow_('People', { personId: 'A2', role: 'ADMIN', email: 'left@club.example', active: false });
  s.app.addRow_('People', { personId: 'A3', role: 'ADMIN', email: '', active: true });
  s.app.addRow_('People', { personId: 'C1', role: 'COACH', email: 'coach@club.example', active: true });
  for (const email of ['other@club.example', 'left@club.example', 'coach@club.example', '']) {
    s.state.active = email;
    const page = s.app.doGet();
    assert.equal(page.title, 'No access', email);
    assert.match(page.html, /incognito/);
  }
});

test('a setup fault shows a plain page and logs the details', () => {
  const s = loadProject('staff', { active: 'admin@club.example' });
  const page = s.app.doGet();
  assert.equal(page.title, 'Not working');
  assert.ok(!page.html.includes('People tab'));
  assert.match(s.state.errors[0], /People tab is missing/);
});

const ADMIN_ONLY = ['getDashboard', 'getApplication', 'markNotEligible', 'editApplication', 'moveStatus', 'resendEmail',
  'getProgramNotes', 'addNote', 'editNote', 'deleteNote',
  'verifyEligibility', 'changeReference', 'waiveReference', 'clearHold',
  'getPrintView', 'setMaskWords', 'awardMemorial', 'openCommitteeRound', 'recordResult'];
const TEST_ONLY = ['loadSampleData', 'clearSampleData', 'testEmail', 'testRoundTrip'];
const OWNER_ONLY = ['setupSheet', 'installTriggers', ...TEST_ONLY];

test('script-editor functions refuse everyone but the owner', () => {
  const s = readyStaff();
  const before = JSON.stringify(s.state.sheets);
  for (const active of ['admin@club.example', '']) {
    s.state.active = active;
    for (const name of OWNER_ONLY) assert.throws(() => s.app[name](), /Only the script owner/, name);
  }
  assert.equal(JSON.stringify(s.state.sheets), before);
});

test('admin functions refuse anyone who is not an admin, and change nothing', () => {
  const s = readyStaff();
  const before = JSON.stringify(s.state.sheets);
  for (const active of ['other@club.example', '']) {
    s.state.active = active;
    for (const name of ADMIN_ONLY) assert.throws(() => s.app[name]('PROGRAM', 'x', 'x'), (err) => err.refused, name);
  }
  assert.equal(JSON.stringify(s.state.sheets), before);
});

test('1.8 sample functions refuse in LIVE, even with TEST email settings', () => {
  const s = readyStaff();
  const before = JSON.stringify(s.state.sheets);
  s.state.properties.ENV = 'LIVE';
  for (const name of TEST_ONLY) assert.throws(() => s.app[name](), /only runs in TEST/, name);
  assert.equal(JSON.stringify(s.state.sheets), before);
});

test('sample people load once and clear without touching real rows', () => {
  const s = readyStaff();
  s.app.loadSampleData();
  s.app.loadSampleData();
  const people = s.app.readRows_('People');
  assert.equal(people.length, 7);
  assert.ok(people.slice(1).every((p) => p.email.endsWith('@example.com')));
  s.app.clearSampleData();
  assert.deepEqual(s.app.readRows_('People').map((p) => p.personId), ['A1']);
});

test('every staff function a page could call starts with a guard', () => {
  const found = [];
  for (const folder of ['staff', 'shared']) {
    for (const file of readdirSync(join(ROOT, folder)).filter((f) => f.endsWith('.js'))) {
      const code = readFileSync(join(ROOT, folder, file), 'utf8');
      for (const [, name, body] of code.matchAll(/^function (\w+)\([^)]*\) \{\n([\s\S]*?)^\}/gm)) {
        if (name.endsWith('_')) continue;
        found.push(name);
        // The timer has no signed-in admin. The spec lets this one skip the check: no input, no output.
        if (name === 'sendReminders') {
          assert.match(code, /^function sendReminders\(\) \{/m);
          assert.ok(!/^  return/m.test(body));
          continue;
        }
        const first = body.trim().replace(/^try \{\s*/, '').split('\n')[0];
        assert.match(first, /^(const \w+ = )?require(Admin|Owner)_\(\);$/, `${folder}/${file} ${name}`);
      }
    }
  }
  assert.deepEqual(found.sort(), ['doGet', 'sendReminders', ...OWNER_ONLY, ...ADMIN_ONLY].sort());
});
