// Every simulator of tests/dialog-sim runs in the CI. On 15/12/2026 two of them (confirm-scenarios, forecast-scenarios)
// had been failing in every scenario for a week, and category-sim had one broken scenario, because no PR ran them: they
// were outside `npm run test:sim`. A standalone runner (one that ends the process with its own exit code) must be named in
// test:sim, after its build; a module of scenarios (export function register...) must be imported by another file of the
// folder, so it runs inside a runner.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check } from './harness.mts';

const frontPath = (rel: string): string => fileURLToPath(new URL('../' + rel, import.meta.url));

console.log('\n[CI] the simulators of tests/dialog-sim run in test:sim');

const dir = frontPath('tests/dialog-sim');
const testSim: string = JSON.parse(readFileSync(frontPath('package.json'), 'utf8')).scripts['test:sim'];
const files = readdirSync(dir).filter((f) => /-(scenarios|sim)\.mjs$/.test(f) || f === 'scenarios.mjs');
const source = (f: string) => readFileSync(`${dir}/${f}`, 'utf8');

check('every standalone simulator is in test:sim, after the build it needs', () => {
  const runners = files.filter((f) => /process\.exit\(/.test(source(f)));
  assert.ok(runners.length >= 4, `only ${runners.length} runners found: the search is wrong`);
  const missing = runners.filter((f) => !testSim.includes(`tests/dialog-sim/${f}`));
  assert.deepEqual(missing, [], `outside test:sim (no PR runs them): ${missing.join(', ')}`);
  for (const f of runners) {
    // "bundled by build-x.mjs" in the header: that build has to run before it
    const build = /\b(build-[\w-]+\.mjs)\b/.exec(source(f).split('\n').slice(0, 5).join('\n'))?.[1];
    if (!build) continue;
    const b = testSim.indexOf(`tests/dialog-sim/${build}`);
    assert.ok(b >= 0 && b < testSim.indexOf(`tests/dialog-sim/${f}`), `${f} runs without ${build} before it in test:sim`);
  }
});

check('every module of scenarios is imported by another file of the folder (so a runner registers it)', () => {
  const modules = files.filter((f) => /export function register\w*\(/.test(source(f)) && !/process\.exit\(/.test(source(f)));
  const others = readdirSync(dir).filter((f) => f.endsWith('.mjs'));
  const orphan = modules.filter((m) => !others.some((o) => o !== m && source(o).includes(`./${m}`)));
  assert.deepEqual(orphan, [], `nobody registers these scenarios: ${orphan.join(', ')}`);
});
