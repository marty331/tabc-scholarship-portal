import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, loadProject } from './fakes.mjs';

// Builds in a temporary copy, so running the tests never touches dist/.
function build(t, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'tabc-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const item of ['shared', 'public', 'staff', 'scripts', 'package.json']) {
    cpSync(join(ROOT, item), join(dir, item), { recursive: true });
  }
  cpSync(join(ROOT, 'clasp'), join(dir, 'clasp'), { recursive: true });
  writeFileSync(join(dir, 'clasp', 'public.test.json'), '{ "scriptId": "" }');
  writeFileSync(join(dir, 'clasp', 'staff.test.json'), '{ "scriptId": "fake-id" }');
  const result = spawnSync(process.execPath, [join(dir, 'scripts', 'build.mjs'), ...args], { encoding: 'utf8' });
  return { dir, ...result };
}

test('the public build has no staff code', (t) => {
  const { dir, status } = build(t);
  assert.equal(status, 0);
  const files = readdirSync(join(dir, 'dist', 'public'));
  const code = files.map((f) => readFileSync(join(dir, 'dist', 'public', f), 'utf8')).join('\n');
  for (const name of ['requireAdmin_', 'requireOwner_', 'setupSheet', 'loadSampleData', 'getDashboard', 'moveStatus', 'editNote',
    'verifyEligibility', 'sendReminders', 'getPrintView', 'awardMemorial']) {
    assert.ok(!code.includes(`function ${name}`), name);
  }
  assert.ok(existsSync(join(dir, 'dist', 'staff', 'SampleData.js')));
  assert.equal(JSON.parse(readFileSync(join(dir, 'dist', 'staff', '.clasp.json'))).scriptId, 'fake-id');
});

test('the live build has no sample data and no TEST script ID', (t) => {
  const { dir, status } = build(t, '--live');
  assert.equal(status, 0);
  assert.ok(existsSync(join(dir, 'dist', 'staff', 'Setup.js')));
  assert.ok(!existsSync(join(dir, 'dist', 'staff', 'SampleData.js')));
  assert.ok(!existsSync(join(dir, 'dist', 'staff', '.clasp.json')));
});

test('push stops without a script ID, and never pushes a live build', (t) => {
  const noId = build(t, '--push=public');
  assert.equal(noId.status, 1);
  assert.match(noId.stderr, /No TEST script ID/);
  assert.equal(build(t, '--push=staff', '--live').status, 1);
});

test('both projects start whatever order Google runs their files in', () => {
  for (const project of ['public', 'staff']) {
    for (const reverse of [false, true]) assert.doesNotThrow(() => loadProject(project, { reverse }), project);
  }
});
