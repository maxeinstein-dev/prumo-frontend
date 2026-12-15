import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// The Android app draws edge to edge (Android 15+): a page must keep its own top clear of the status bar. On the first
// opening the public landing page put the logo and "Entrar" under the clock and the icons. The landing page left the app
// (P32 L3): "/" goes to the login, or to /app when signed in.
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/landingRoute.ts')).href);

console.log('\n[public pages + status bar] utils/landingRoute.ts, LandingPage.tsx, Login.tsx');

check('publicHomeTarget: signed in goes to /app; signed out goes to the product page on the portfolio on the site and to the login in the app', () => {
  assert.equal(R.publicHomeTarget({ signedIn: true, native: false }), '/app');
  assert.equal(R.publicHomeTarget({ signedIn: true, native: true }), '/app');
  assert.equal(R.publicHomeTarget({ signedIn: false, native: true }), '/login');
  assert.equal(R.publicHomeTarget({ signedIn: false, native: false }), 'product-page');
  assert.equal(R.PRODUCT_PAGE_URL, 'https://maxsueleinstein.dev/prumo/');
});

check('App.tsx: the "/" route asks publicHomeTarget (the native check is not needed any more)', () => {
  const app = read('App.tsx');
  assert.ok(app.includes('publicHomeTarget('), 'the root route uses publicHomeTarget');
});

check('Login: the page keeps both insets clear (status bar and gesture bar)', () => {
  const src = read('pages/Login.tsx');
  const root = /<div className="min-h-screen[^>]*>/.exec(src)?.[0] ?? '';
  assert.ok(root.includes('env(safe-area-inset-top'), 'top inset: ' + root);
  assert.ok(root.includes('env(safe-area-inset-bottom'), 'bottom inset: ' + root);
});
