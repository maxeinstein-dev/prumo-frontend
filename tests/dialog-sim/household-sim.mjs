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

// P49 ticket 19: the REAL HouseholdMembersModal with the real error of the API client (utils/apiError.ts). A refused
// action shows the app's text of the code (in Portuguese and in English), never the server's sentence; a code the app
// does not know shows the screen's own sentence with the code. Invented e-mails only.
const membersEntry = path.join(here, 'entry.household-members.tsx');
fs.writeFileSync(membersEntry, `
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HouseholdMembersModal } from ${JSON.stringify(posix(path.join(srcRoot, 'components/HouseholdMembersModal.tsx')))};
import * as ApiErrorLogic from ${JSON.stringify(posix(path.join(srcRoot, 'utils/apiError.ts')))};
import { setActiveLocale } from ${JSON.stringify(posix(path.join(srcRoot, 'utils/locale.ts')))};
export { createElement, createRoot, act, QueryClient, QueryClientProvider, HouseholdMembersModal, ApiErrorLogic, setActiveLocale };
`);
const MEMBER_STUBS = {
  'context/AuthContext': 'AuthContext.ts',
  'hooks/api/useAuth': 'useAuth.ts',
  'hooks/api/useHouseholds': 'useHouseholdsMembers.ts',
  'hooks/api/useAccounts': 'useAccounts.ts',
  'context/ToastContext': 'ToastContext.ts',
  'context/I18nContext': 'I18nContext.ts',
  'context/i18nCore': 'I18nContext.ts',
};
await esbuild.build({
  entryPoints: [membersEntry], outfile: path.join(here, 'out', 'household-members.mjs'), bundle: true, platform: 'browser', format: 'esm', target: 'es2022', jsx: 'automatic',
  nodePaths: [path.join(FRONT, 'node_modules')], define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' }, logLevel: 'warning', absWorkingDir: here,
  loader: { '.json': 'json' },
  plugins: [{ name: 'stubs', setup(b) {
    b.onResolve({ filter: /^\./ }, (args) => {
      if (!args.importer) return null;
      const rel = posix(path.relative(srcRoot, path.resolve(path.dirname(args.importer), args.path)));
      return rel in MEMBER_STUBS ? { path: path.join(here, 'stubs', MEMBER_STUBS[rel]) } : null;
    });
  } }],
});
const M = await import(pathToFileURL(path.join(here, 'out', 'household-members.mjs')).href);
const ptBR = JSON.parse(fs.readFileSync(path.join(srcRoot, 'i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(fs.readFileSync(path.join(srcRoot, 'i18n/en-US.json'), 'utf8'));
w.confirm = () => true;
globalThis.confirm = w.confirm;
const SERVER_SENTENCE = 'Sentence of the server that the screen never shows';

async function membersModal({ locale = 'pt-BR', role = 'OWNER', refusal }) {
  M.setActiveLocale(locale);
  globalThis.__translations = locale === 'en-US' ? enUS : ptBR;
  globalThis.__toasts = [];
  globalThis.__householdCalls = [];
  globalThis.__currentUser = { uid: 'u-dono', id: 'u-dono' };
  globalThis.__householdsList = [{ id: 'hh-pessoal', name: 'Casa pessoal', role: 'OWNER', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'hh-teste', name: 'Casa teste', role, createdAt: '2026-05-01T00:00:00.000Z' }];
  globalThis.__householdMembers = [
    { id: 'm-dono', userId: 'u-dono', role: 'OWNER', user: { id: 'u-dono', email: 'dona@exemplo.test', displayName: null } },
    { id: 'm-outro', userId: 'u-outro', role: 'EDITOR', user: { id: 'u-outro', email: 'pessoa@exemplo.test', displayName: null } },
  ];
  globalThis.__householdInvites = [{ id: 'conv-1', householdId: 'hh-teste', email: 'convidada@exemplo.test', role: 'EDITOR', status: 'PENDING',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: '2026-05-02T00:00:00.000Z' }];
  globalThis.__accountsPayload = { accounts: [] };
  globalThis.__householdRefusal = () => M.ApiErrorLogic.toApiError(refusal.status, { success: false, error: { code: refusal.code, message: SERVER_SENTENCE, ...(refusal.params ? { params: refusal.params } : {}) } });
  const client = new M.QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = M.createRoot(document.getElementById('root'));
  await M.act(async () => {
    root.render(M.createElement(M.QueryClientProvider, { client },
      M.createElement(M.HouseholdMembersModal, { isOpen: true, onClose: () => {}, householdId: 'hh-teste', userRole: role })));
  });
  await M.act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return {
    async click(button) { await M.act(async () => { button.click(); await new Promise((r) => setTimeout(r, 30)); }); },
    button(match) {
      const found = [...document.querySelectorAll('button')].find((b) => match.test(b.getAttribute('title') ?? '') || match.test(b.textContent ?? ''));
      assert.ok(found, `botão ${match} não encontrado entre: ${[...document.querySelectorAll('button')].map((b) => (b.getAttribute('title') ?? '') + '/' + b.textContent).join(' , ')}`);
      return found;
    },
    errors: () => globalThis.__toasts.filter((t) => t[0] === 'error').map((t) => t[1]),
    async close() { await M.act(async () => { root.unmount(); }); M.setActiveLocale('pt-BR'); },
  };
}

console.log('\n[household-sim] the real HouseholdMembersModal (P49 ticket 19)');
for (const locale of ['pt-BR', 'en-US']) {
  await scenario(`P49-19a (${locale}): cancelling an invite that was already answered shows the app's text of INVITE_NOT_PENDING`, async () => {
    const s = await membersModal({ locale, refusal: { status: 400, code: 'INVITE_NOT_PENDING' } });
    try {
      await s.click(s.button(/convite|invit/i));
      assert.deepEqual(globalThis.__householdCalls, ['conv-1']);
      const texts = locale === 'en-US' ? enUS : ptBR;
      assert.deepEqual(s.errors(), [texts.err_INVITE_NOT_PENDING]);
      assert.ok(!s.errors().join(' ').includes(SERVER_SENTENCE));
    } finally { await s.close(); }
  });
}
await scenario('P49-19b: a removal refused with HOUSEHOLD_OWNER_CANNOT_BE_REMOVED shows its app text', async () => {
  const s = await membersModal({ refusal: { status: 400, code: 'HOUSEHOLD_OWNER_CANNOT_BE_REMOVED' } });
  try {
    await s.click(s.button(/remover|remove/i));
    assert.deepEqual(s.errors(), [ptBR.err_HOUSEHOLD_OWNER_CANNOT_BE_REMOVED]);
  } finally { await s.close(); }
});
await scenario('P49-19c: a code the app does not know shows the screen\'s sentence with the code, not the server\'s', async () => {
  const s = await membersModal({ refusal: { status: 400, code: 'HOUSEHOLD_SOMETHING_NEW' } });
  try {
    await s.click(s.button(/remover|remove/i));
    assert.deepEqual(s.errors(), [`${ptBR.errorRemovingMember}. (código HOUSEHOLD_SOMETHING_NEW)`]);
  } finally { await s.close(); }
});
process.exit(failed ? 1 : 0);
