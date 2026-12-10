import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

// P35 L3: login details. Page asked for after the sign-in (internal paths only), expired-session notice, password
// minimum. Invented data only.
console.log('\n[login] pagina pedida, sessao expirada, minimo da senha');

const assigned: string[] = [];
const loc = { pathname: '/app', search: '', assign: (u: string) => assigned.push(u) };
Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 0 },
  window: { location: loc },
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = async (rel: string): Promise<any> => import(pathToFileURL(frontSrc(rel)).href);
const flow = await load('utils/loginFlow.ts');
const session = await load('utils/localSession.ts');

check('safeNextPath: accepts only internal paths that start with /app', () => {
  for (const ok of ['/app', '/app/credit-cards', '/app/credit-cards?month=2026-12', '/app?x=1', '/app/income/abc#top']) {
    assert.equal(flow.safeNextPath(ok), ok, ok);
  }
});

check('safeNextPath: refuses external, protocol-relative, other-prefix and odd values', () => {
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/apple', '/appx/y', '/login', '/', '', 'javascript:alert(1)',
    '/app/../login', '/app\\x', '/app/\nx', 'app/cards', ' /app']) {
    assert.equal(flow.safeNextPath(bad), null, JSON.stringify(bad));
  }
  assert.equal(flow.safeNextPath(null), null);
  assert.equal(flow.safeNextPath(undefined), null);
});

check('postLoginTarget reads ?next= and falls back to /app', () => {
  assert.equal(flow.postLoginTarget('?next=%2Fapp%2Fcredit-cards'), '/app/credit-cards');
  assert.equal(flow.postLoginTarget('?next=https%3A%2F%2Fevil.example'), '/app');
  assert.equal(flow.postLoginTarget('?action=login'), '/app');
  assert.equal(flow.postLoginTarget(''), '/app');
});

check('loginUrl: carries the page asked for (only when internal and not /app) and the expired reason', () => {
  assert.equal(flow.loginUrl({ from: '/app/cards' }), '/login?next=%2Fapp%2Fcards');
  assert.equal(flow.loginUrl({ from: '/app' }), '/login');
  assert.equal(flow.loginUrl({ from: 'https://evil.example' }), '/login');
  assert.equal(flow.loginUrl({ expired: true }), '/login?reason=expired');
  assert.equal(flow.loginUrl({ from: '/app/cards?month=2026-12', expired: true }), '/login?next=%2Fapp%2Fcards%3Fmonth%3D2026-12&reason=expired');
});

check('wasSessionExpired reads ?reason=expired', () => {
  assert.equal(flow.wasSessionExpired('?reason=expired'), true);
  assert.equal(flow.wasSessionExpired('?reason=other'), false);
  assert.equal(flow.wasSessionExpired(''), false);
});

check('the minimum password length is 8, the same as the API', () => {
  assert.equal(flow.PASSWORD_MIN_LENGTH, 8);
});

check('a 401 sends to the login with the page the person was on and the expired reason', () => {
  assigned.length = 0;
  Object.assign(loc, { pathname: '/app/credit-cards', search: '?month=2026-12' });
  session.endExpiredLocalSession();
  assert.deepEqual(assigned, ['/login?next=%2Fapp%2Fcredit-cards%3Fmonth%3D2026-12&reason=expired']);
  assigned.length = 0;
  Object.assign(loc, { pathname: '/app', search: '' });
  session.endExpiredLocalSession();
  assert.deepEqual(assigned, ['/login?reason=expired']);
  assigned.length = 0;
  Object.assign(loc, { pathname: '/login', search: '' });
  session.endExpiredLocalSession();
  assert.deepEqual(assigned, []);
});

check('the screens use the helpers (login page and route guards) and the notice does not go through localStorage', () => {
  const login = readFileSync(frontSrc('pages/Login.tsx'), 'utf8');
  assert.match(login, /postLoginTarget\(/);
  assert.match(login, /wasSessionExpired\(/);
  const app = readFileSync(frontSrc('App.tsx'), 'utf8');
  assert.match(app, /loginUrl\(/);
  assert.match(app, /postLoginTarget\(/);
  assert.doesNotMatch(readFileSync(frontSrc('utils/loginFlow.ts'), 'utf8'), /localStorage/);
});
