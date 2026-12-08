import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P32 L3 (specs/planos/P32-enxugamento.md): the public marketing pages leave the app. "/" goes to /login when signed out
// and to /app when signed in; /home, /support, /terms and /privacy redirect (replace) to "/"; the logo leads to Início;
// the login loses "Voltar para a página inicial" and "Criar nova conta com Google" (the email and password form stays).
// Invented values only.

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|mts)$/.test(name) ? [path] : [];
  });

const REMOVED_PAGES = ['pages/LandingPage.tsx', 'pages/Support.tsx', 'pages/TermsOfService.tsx', 'pages/PrivacyPolicy.tsx'];
/** The paths that leave the app. They redirect to "/", and nothing in the app links to them. */
const REMOVED_PATHS = ['/home', '/support', '/terms', '/privacy'];

console.log('\n[P32 L3] páginas públicas: rotas, casca, login');

// ---- o que sai não existe mais ----------------------------------------------------------------------------------

check('the four public pages are gone from the source', () => {
  for (const page of REMOVED_PAGES) assert.equal(existsSync(frontSrc(page)), false, page);
});

check('App.tsx: no lazy import of the removed pages and no own route for them', () => {
  const app = read('App.tsx');
  for (const name of ['LandingPage', 'TermsOfService', 'PrivacyPolicy', 'Support']) {
    assert.ok(!app.includes(`import('./pages/${name}')`), `App.tsx still imports ${name}`);
    assert.ok(!new RegExp(`element=\\{<${name} />\\}`).test(app), `App.tsx still renders ${name}`);
  }
});

check('App.tsx: /home, /support, /terms and /privacy redirect to "/" with LegacyRouteRedirect (replace, query kept)', () => {
  const app = read('App.tsx');
  for (const path of REMOVED_PATHS) {
    const line = `<Route path="${path}" element={<LegacyRouteRedirect to="/" />} />`;
    assert.ok(app.includes(line), `missing: ${line}`);
  }
  assert.ok(app.includes('<Navigate to={`${to}${search}`} replace />'), 'LegacyRouteRedirect must replace the history entry');
});

check('no link, menu, shell or analytics name points to a removed public path (App.tsx keeps the redirects)', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => file !== 'App.tsx')
    .filter((file) => /['"`]\/(home|support|terms|privacy)\b/.test(read(file)));
  assert.deepEqual(offenders, []);
});

check('AnalyticsTracker: no page name for "/" (the landing page is gone)', () => {
  const tracker = read('components/AnalyticsTracker.tsx');
  assert.ok(!tracker.includes("'/': 'landing'"), 'AnalyticsTracker still names "/" as landing');
  assert.ok(!tracker.includes("'landing'"), 'the landing name is still in AnalyticsTracker');
});

check('public/sitemap.xml is gone: it listed only public pages that left the app', () => {
  assert.equal(existsSync(join(import.meta.dirname, '..', 'public', 'sitemap.xml')), false, 'sitemap.xml');
});

check('no translation key of the landing page, the login back link or the Google signup text is left in the interface or the eight locale files', () => {
  const dir = frontSrc('i18n');
  const files = [frontSrc('context/I18nContext.tsx'), ...readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f))];
  const declares = (text: string, k: string): boolean =>
    text.split('\n').some((line) => {
      const t = line.trim();
      return t.startsWith(`"${k}":`) || t.startsWith(`${k}:`) || t.startsWith(`${k}?:`);
    });
  const keys = ['loginBackToHome', 'loginSignupWithGoogle'];
  const left: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const landing = text.split('\n').map((l) => l.trim().split(':')[0].replace(/^"|"$/g, '')).filter((k) => /^landing[A-Z0-9]/.test(k) && k !== 'landingNavAriaLabel'); // the sidebar's aria-label still uses it
    for (const k of [...keys, ...landing]) if (declares(text, k)) left.push(`${file.split(/[\/]/).pop()}:${k}`);
  }
  assert.deepEqual([...new Set(left)].slice(0, 5), []);
});

check('analytics: no landing events and no landing helpers are left', () => {
  const analytics = read('utils/analytics.ts');
  for (const gone of ['LANDING_', 'logLanding']) assert.ok(!analytics.includes(gone), `analytics.ts still has ${gone}`);
});

check('no source of the landing page is left in analytics; the PWA modal file is gone (P32 L4 item 1)', () => {
  assert.ok(!read('utils/analytics.ts').includes("'landing_page'"), 'analytics still types the landing source');
  assert.equal(existsSync(frontSrc('components/PWAInfoModal.tsx')), false, 'PWAInfoModal.tsx');
});

// ---- "/" e a casca --------------------------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/landingRoute.ts')).href);

check('publicHomeTarget: signed in goes to /app; signed out sees the presentation on the site and the login in the app', () => {
  assert.equal(R.publicHomeTarget({ signedIn: true, native: false }), '/app');
  assert.equal(R.publicHomeTarget({ signedIn: true, native: true }), '/app');
  assert.equal(R.publicHomeTarget({ signedIn: false, native: false }), 'presentation');
  assert.equal(R.publicHomeTarget({ signedIn: false, native: true }), '/login');
});

check('App.tsx: "/" asks publicHomeTarget (the presentation page is the only page it renders itself)', () => {
  const app = read('App.tsx');
  assert.ok(app.includes('publicHomeTarget('), 'the root route uses publicHomeTarget');
  assert.ok(app.includes('<Route path="/" element={<HomeRedirect />} />'), 'the root route is the redirect');
});

check('App.tsx: no maintenance exception for the landing page (no "/" or "/home" check)', () => {
  const app = read('App.tsx');
  assert.ok(!app.includes('isLandingPage'), 'the landing exception is still in App.tsx');
});

check('Layout.tsx: the logo leads to Início (/app) in both shapes, never to /home', () => {
  const layout = read('components/Layout.tsx');
  assert.ok(!layout.includes('"/home"') && !layout.includes("'/home'"), 'Layout.tsx still links to /home');
  assert.equal((layout.match(/<Link to="\/app"/g) ?? []).length, 2, 'expanded and collapsed logo both go to /app');
});

// ---- login ----------------------------------------------------------------------------------------------------

check('Login: no "Voltar para a página inicial" link and no "Criar nova conta com Google" text', () => {
  const login = read('pages/Login.tsx');
  assert.ok(!login.includes('loginBackToHome'), 'the back-to-home link is still there');
  assert.ok(!login.includes('to="/home"'), 'Login.tsx still links to /home');
  assert.ok(!login.includes('loginSignupWithGoogle'), 'the "Criar nova conta com Google" text is still there');
});

check('Login: the signup mode still leads back to the login with "Já tem uma conta?"', () => {
  const login = read('pages/Login.tsx');
  assert.ok(login.includes('signupAlreadyHaveAccount'), 'the way back to the login is gone');
});

check('Login: the email and password form and the Google button stay', () => {
  const login = read('pages/Login.tsx');
  assert.ok(login.includes('type="email"'), 'the email field is gone');
  assert.ok(login.includes("type={showPassword ? 'text' : 'password'}"), 'the password field is gone');
  assert.ok(login.includes('onSubmit={handleSubmit(onSubmit)}'), 'the form submit is gone');
  assert.ok(login.includes('onClick={handleGoogleLogin}'), 'the Google button is gone');
  assert.ok(login.includes('t.createNewAccount'), 'the create-account link is gone');
});

check('Login: the imports left unused by the removed link are gone too', () => {
  const login = read('pages/Login.tsx');
  assert.ok(!/\bArrowLeft\b/.test(login), 'ArrowLeft is imported but unused');
  const routerImport = login.split('\n').find((l) => l.includes("from 'react-router-dom'")) ?? '';
  assert.ok(!/<Link\b/.test(login) && !/\bLink\b/.test(routerImport), 'Link is imported but unused');
});

check('the login page is still the public route /login', () => {
  const app = read('App.tsx');
  assert.ok(app.includes('<Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />'));
});

// ---- a casca aberta sem sessão (não escreve nada) -----------------------------------------------------------

await checkAsync('the removed paths are not in any shell list (the shell map knows only /app and /login)', async () => {
  const S: any = await import(pathToFileURL(frontSrc('utils/mobileShell.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const p of REMOVED_PATHS) assert.equal(S.screenForPath(p), null, `phone screen for ${p}`);
});
