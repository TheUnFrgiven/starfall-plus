// Checks the Unity code layout described in Docs/CODE_STRUCTURE.md. Plain Node with no packages, so it
// runs in CI without a Unity licence:  node tools/check-code-structure.mjs
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {join, relative, sep, basename, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = join(root, 'Assets', 'Scripts');
const tests = join(root, 'Assets', 'Tests', 'EditMode');
const gameAreas = ['Core', 'World', 'Learning', 'Online', 'Interface'];
const newFileLimit = 400;
// Files that were already longer than the limit on 9 December 2026. They may shrink but not grow;
// lower a number here when a file gets shorter.
const largeFiles = {
  'Game/Core/StarfallPlusGame.cs': 938,
  'Game/World/StarfallPlusCombat.cs': 528,
  'Game/World/StarfallPlusExpedition.cs': 468,
};
// The only top-level types allowed in game files besides the partial StarfallPlusGame. Plain data and
// rules belong in Logic.
const gameHelpers = new Set(['StarfallPlusBootstrap', 'StarfallPlusSaveMigration']);

const problems = [];
const walk = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? [path, ...walk(path)] : [path];
});
const rel = path => relative(scripts, path).split(sep).join('/');
const read = path => readFileSync(path, 'utf8');
const lines = text => text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);

// Every Unity asset needs its .meta file, or Unity makes a new GUID and scene references break.
const folders = [scripts, join(root, 'Assets', 'Tests'), tests].filter(existsSync);
for (const folder of folders) if (!existsSync(folder + '.meta')) problems.push(`${relative(root, folder)}: missing .meta`);
for (const base of [scripts, tests]) {
  if (!existsSync(base)) continue;
  for (const path of walk(base)) {
    if (path.endsWith('.meta')) {
      if (!existsSync(path.slice(0, -5))) problems.push(`${relative(root, path)}: .meta without its file or folder`);
    } else if (!existsSync(path + '.meta')) problems.push(`${relative(root, path)}: missing .meta (open the project in Unity and commit the .meta it creates)`);
  }
}

const sources = walk(scripts).filter(path => path.endsWith('.cs'));
for (const path of sources) {
  const name = rel(path), text = read(path), count = lines(text);
  const types = [...text.matchAll(/^(?:\[[^\]]+\]\s*)*(?:public |internal )?(?:sealed |static |abstract )*(?:partial )?(?:class|struct|enum) (\w+)/gm)].map(m => m[1]);

  if (!name.includes('/')) problems.push(`${name}: put scripts in Logic/ or Game/<area>/, not directly in Assets/Scripts`);
  const limit = largeFiles[name] ?? newFileLimit;
  if (count > limit) problems.push(`${name}: ${count} lines, limit ${limit}. Split it by topic or move rules into Logic/`);

  if (name.startsWith('Logic/')) {
    if (/\busing\s+Unity(Engine|Editor)\b|\bUnity(Engine|Editor)\./.test(text)) problems.push(`${name}: Logic must not use UnityEngine or UnityEditor`);
    if (/partial class StarfallPlusGame/.test(text)) problems.push(`${name}: StarfallPlusGame parts belong in Game/<area>/`);
  } else if (name.startsWith('Game/')) {
    const area = name.split('/')[1];
    if (!gameAreas.includes(area) || name.split('/').length !== 3) problems.push(`${name}: game files go directly in Game/${gameAreas.join('|')}/`);
    if (!basename(name).startsWith('StarfallPlus')) problems.push(`${name}: game file names start with StarfallPlus`);
    for (const type of types) if (type !== 'StarfallPlusGame' && !gameHelpers.has(type))
      problems.push(`${name}: top-level type ${type} belongs in Logic/ (game files hold only StarfallPlusGame parts)`);
  } else problems.push(`${name}: unknown folder; use Logic/ or Game/<area>/`);
}

// Logic runs without Unity, so the compiler enforces it; the assembly must keep that setting.
const asmdef = join(scripts, 'Logic', 'Starfall.Logic.asmdef');
if (!existsSync(asmdef) || JSON.parse(read(asmdef)).noEngineReferences !== true)
  problems.push('Logic/Starfall.Logic.asmdef: must exist with "noEngineReferences": true');

// Each Logic file needs NUnit tests that use at least one of its types.
const testText = existsSync(tests) ? walk(tests).filter(p => p.endsWith('.cs')).map(read).join('\n') : '';
for (const path of sources.filter(p => rel(p).startsWith('Logic/'))) {
  const types = [...read(path).matchAll(/(?:class|struct|enum) (\w+)/g)].map(m => m[1]);
  if (!types.some(type => new RegExp(`\\b${type}\\b`).test(testText)))
    problems.push(`${rel(path)}: no test in Assets/Tests/EditMode uses ${types.join(', ') || 'its types'}`);
}

if (problems.length) {
  console.error(`Code structure check failed (see Docs/CODE_STRUCTURE.md):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Code structure check passed: ${sources.length} scripts.`);
