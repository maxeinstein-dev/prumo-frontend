// P35 L1: the REAL useDefaultHousehold (not the dialog-sim stub) under jsdom, with a fake list of the user's households.
// Builds its own bundle (the other stubs of build.mjs hide this hook) and runs standalone: node household-sim.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONT = process.env.FRONTEND_DIR ? path.resolve(process.env.FRONTEND_DIR) : path.resolve(here, '../..');
const srcRoot = path.resolve(process.argv[2] ?? path.join(FRONT, 'src'));
const posix = (p) => p.split(path.sep).join('/');
const req = createRequire(path.join(FRONT, 'package.json'));
const esbuild = req('esbuild');
const { JSDOM } = createRequire(process.env.JSDOM_FROM || path.join(FRONT, 'package.json'))('jsdom');

const entry = path.join(here, 'entry.household.tsx');
fs.writeFileSync(entry, `
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDefaultHousehold } from ${JSON.stringify(posix(path.join(srcRoot, 'hooks/useDefaultHousehold.ts')))};
function Probe() {
  const h = useDefaultHousehold();
  return createElement('output', { id: 'probe' }, JSON.stringify({ id: h.householdId ?? null, name: h.household?.name ?? null }));
}
export { createElement, createRoot, act, QueryClient, QueryClientProvider, Probe };
`);
const STUBS = {
  'context/AuthContext': 'AuthContext.ts',
  'hooks/api/useAuth': 'useAuth.ts',
  'hooks/api/useHouseholds': 'useHouseholdsList.ts',
  'context/I18nContext': 'I18nContext.ts',
  'context/i18nCore': 'I18nContext.ts',
};
await esbuild.build({
  entryPoints: [entry], outfile: path.join(here, 'out', 'household.mjs'), bundle: true, platform: 'browser', format: 'esm', target: 'es2022', jsx: 'automatic',
  nodePaths: [path.join(FRONT, 'node_modules')], define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' }, logLevel: 'warning', absWorkingDir: here,
  plugins: [{ name: 'stubs', setup(b) {
    b.onResolve({ filter: /^\./ }, (args) => {
      if (!args.importer) return null;
      const rel = posix(path.relative(srcRoot, path.resolve(path.dirname(args.importer), args.path)));
      return rel in STUBS ? { path: path.join(here, 'stubs', STUBS[rel]) } : null;
    });
  } }],
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, localStorage: w.localStorage, Event: w.Event, CustomEvent: w.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: w.requestAnimationFrame.bind(w), cancelAnimationFrame: w.cancelAnimationFrame.bind(w) });
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
const B = await import(pathToFileURL(path.join(here, 'out', 'household.mjs')).href);

const MINE = [
  { id: 'hh-mine-2', name: 'Casa compartilhada', role: 'EDITOR', createdAt: '2026-05-01T00:00:00.000Z' },
  { id: 'hh-mine-1', name: 'Casa pessoal', role: 'OWNER', createdAt: '2026-01-01T00:00:00.000Z' },
];
async function run({ stored, list, delay = 0, waitMs = 80 }) {
  w.localStorage.clear();
  if (stored) w.localStorage.setItem('household_id', JSON.stringify({ ...stored, timestamp: 1 }));
  globalThis.__currentUser = { uid: 'u-mine' };
  globalThis.__householdsList = list;
  globalThis.__householdsDelayMs = delay;
  const client = new B.QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = B.createRoot(document.getElementById('root'));
  const seen = [];
  await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client }, B.createElement(B.Probe))); });
  seen.push(JSON.parse(document.getElementById('probe').textContent));
  await B.act(async () => { await new Promise((r) => setTimeout(r, waitMs)); });
  const final = JSON.parse(document.getElementById('probe').textContent);
  const savedRaw = w.localStorage.getItem('household_id');
  await B.act(async () => { root.unmount(); });
  return { first: seen[0], final, saved: savedRaw ? JSON.parse(savedRaw).id : null };
}

let failed = 0;
const scenario = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); } catch (e) { failed += 1; console.log(`  FAIL ${name}\n       ${String(e.message).split('\n').slice(0, 6).join('\n       ')}`); }
};
console.log('\n[household-sim] the real useDefaultHousehold');
await scenario('H1: a stored household of another account is replaced by the signed-in user\'s first (oldest) household', async () => {
  const r = await run({ stored: { id: 'hh-other', name: 'Casa de outra conta', role: 'OWNER' }, list: MINE, delay: 10 });
  assert.equal(r.final.id, 'hh-mine-1');
  assert.equal(r.final.name, 'Casa pessoal');
  assert.equal(r.saved, 'hh-mine-1');
});
await scenario('H2: a stored household that is the user\'s (the shared one) is kept, not replaced by the oldest', async () => {
  const r = await run({ stored: { id: 'hh-mine-2', name: 'Casa compartilhada', role: 'EDITOR' }, list: MINE, delay: 10 });
  assert.equal(r.final.id, 'hh-mine-2');
  assert.equal(r.saved, 'hh-mine-2');
});
await scenario('H3: while the list has not arrived the stored household is used (no flicker for the user\'s own)', async () => {
  const r = await run({ stored: { id: 'hh-mine-2', name: 'Casa compartilhada', role: 'EDITOR' }, list: MINE, delay: 40, waitMs: 120 });
  assert.equal(r.first.id, 'hh-mine-2');
  assert.equal(r.final.id, 'hh-mine-2');
});
await scenario('H4: nothing stored, the user\'s first household is used and saved', async () => {
  const r = await run({ stored: null, list: MINE, delay: 10 });
  assert.equal(r.final.id, 'hh-mine-1');
  assert.equal(r.saved, 'hh-mine-1');
});
process.exit(failed ? 1 : 0);
