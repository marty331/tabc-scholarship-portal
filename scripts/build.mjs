// Builds both Apps Script projects into dist/. See docs/SPEC.md, "Repository and environments".
//   node scripts/build.mjs                  build both, for TEST
//   node scripts/build.mjs --live           build both without SampleData.js
//   node scripts/build.mjs --push=public    build, then send one project to TEST
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = ['public', 'staff'];
const TEST_ONLY_FILES = ['SampleData.js'];

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function testScriptId(project) {
  return JSON.parse(readFileSync(join(ROOT, 'clasp', `${project}.test.json`), 'utf8')).scriptId.trim();
}

function buildProject(project, live) {
  const out = join(ROOT, 'dist', project);
  mkdirSync(out, { recursive: true });

  const seen = new Map();
  for (const folder of ['shared', project]) {
    for (const file of readdirSync(join(ROOT, folder))) {
      if (!/\.(js|html|json)$/.test(file)) continue;
      if (live && TEST_ONLY_FILES.includes(file)) continue;
      // Apps Script ignores the extension, so Start.js and Start.html would clash.
      const name = file.replace(/\.[^.]+$/, '').toLowerCase();
      if (seen.has(name)) fail(`${folder}/${file} has the same name as ${seen.get(name)}. Rename one of them.`);
      seen.set(name, `${folder}/${file}`);
      copyFileSync(join(ROOT, folder, file), join(out, file));
    }
  }

  // A live build gets no TEST script ID, so it cannot be pushed to TEST by mistake.
  const scriptId = live ? '' : testScriptId(project);
  if (scriptId) writeFileSync(join(out, '.clasp.json'), JSON.stringify({ scriptId }, null, 2) + '\n');
  console.log(`Built dist/${project} (${seen.size} files${live ? ', live build' : ''})`);
}

function push(project) {
  if (!testScriptId(project)) {
    fail(`No TEST script ID yet. Paste it into clasp/${project}.test.json. The README explains where to find it.`);
  }
  const claspDir = join(ROOT, 'node_modules', '@google', 'clasp');
  if (!existsSync(claspDir)) fail('clasp is not installed. Run: npm install');
  const bin = JSON.parse(readFileSync(join(claspDir, 'package.json'), 'utf8')).bin;
  const entry = join(claspDir, typeof bin === 'string' ? bin : bin.clasp);
  console.log(`Sending dist/${project} to TEST...`);
  const result = spawnSync(process.execPath, [entry, 'push', '--force'], {
    cwd: join(ROOT, 'dist', project),
    stdio: 'inherit',
  });
  if (result.status !== 0) fail('The push did not finish. Read the message above.');
}

const args = process.argv.slice(2);
const live = args.includes('--live');
const pushArg = args.find((a) => a.startsWith('--push='));
const target = pushArg && pushArg.slice('--push='.length);
const unknown = args.filter((a) => a !== '--live' && a !== pushArg);

if (unknown.length) fail(`Unknown option: ${unknown.join(' ')}`);
if (pushArg && !PROJECTS.includes(target)) fail('Use --push=public or --push=staff.');
if (pushArg && live) fail('This script only pushes to TEST. A TABC adult publishes LIVE from the club role account.');

rmSync(join(ROOT, 'dist'), { recursive: true, force: true });
for (const project of PROJECTS) buildProject(project, live);
if (target) push(target);
