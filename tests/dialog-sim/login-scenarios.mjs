// P35 L3: the REAL login page under jsdom (MemoryRouter, fake auth, real translations). Registered by scenarios.mjs,
// names LG*. Every value is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const readLocale = (name) => JSON.parse(fs.readFileSync(path.join(here, '../../src/i18n', `${name}.json`), 'utf8'));
const PT = readLocale('pt-BR');
const EN = readLocale('en-US');

export function registerLoginScenarios({ B, w, scenario, flush, bodyText }) {
  let current = null;
  /** Mounts the login page at `url`; `auth` overrides login/signup. Returns the calls the page made. */
  async function mount(url, { auth = {}, translations = PT } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__translations = translations;
    globalThis.__currentUser = undefined;
    const calls = [];
    globalThis.__auth = {
      authMode: 'local',
      registrationEnabled: true,
      login: async (email, password) => { calls.push(['login', email, password]); },
      signup: async (email, password) => { calls.push(['signup', email, password]); },
      loginWithGoogle: async () => { calls.push(['google']); },
      ...auth,
    };
    const Where = () => {
      const loc = B.useLoginLocation();
      return B.createElement('output', { id: 'where' }, `${loc.pathname}${loc.search}`);
    };
    const tree = B.createElement(
      B.MemoryRouter,
      { initialEntries: [url] },
      B.createElement(
        B.LoginRoutes,
        null,
        B.createElement(B.LoginRoute, { path: '/login', element: B.createElement(B.LoginPage) }),
        B.createElement(B.LoginRoute, { path: '*', element: B.createElement(Where) }),
      ),
    );
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(tree); });
    await flush(10);
    current = { root };
    return { calls };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  const emailInput = () => document.querySelector('input[type=email]');
  const passwordInput = () => document.querySelector('input[name=password]');
  const submitButton = () => document.querySelector('button[type=submit]');
  const where = () => document.getElementById('where')?.textContent ?? null;
  async function type(input, value) {
    assert.ok(input, 'input missing');
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    await B.act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    });
    await flush(5);
  }
  async function submit(email, password) {
    await type(emailInput(), email);
    await type(passwordInput(), password);
    await B.act(async () => { submitButton().click(); });
    await flush(20);
  }

  as('LG1 sign-up with 7 characters shows the error on the screen and never calls the API', async () => {
    const { calls } = await mount('/login?action=signup');
    await submit('ana@example.org', '1234567');
    assert.deepEqual(calls, []);
    assert.match(bodyText(), /pelo menos 8 caracteres/);
  });

  as('LG2 signing in with 7 characters is also stopped before the API (the API wants 8)', async () => {
    const { calls } = await mount('/login');
    await submit('ana@example.org', '1234567');
    assert.deepEqual(calls, []);
    assert.match(bodyText(), /pelo menos 8 caracteres/);
  });

  as('LG3 8 characters go to the API', async () => {
    const { calls } = await mount('/login?action=signup');
    await submit('ana@example.org', '12345678');
    assert.deepEqual(calls, [['signup', 'ana@example.org', '12345678']]);
    assert.doesNotMatch(bodyText(), /pelo menos 8 caracteres/);
  });

  as('LG4 the minimum is told in English too', async () => {
    await mount('/login?action=signup', { translations: EN });
    await submit('ana@example.org', '1234567');
    assert.match(bodyText(), /at least 8 characters/);
  });

  as('LG5 after signing in, an internal page asked for is opened', async () => {
    await mount('/login?next=%2Fapp%2Fcredit-cards%3Fmonth%3D2026-12');
    await submit('ana@example.org', '12345678');
    assert.equal(where(), '/app/credit-cards?month=2026-12');
  });

  as('LG6 an external or odd "next" is ignored: the person goes to /app', async () => {
    for (const next of ['https%3A%2F%2Fevil.example', '%2F%2Fevil.example', '%2Flogin', '%2Fapple', 'javascript%3Aalert(1)']) {
      await mount(`/login?next=${next}`);
      await submit('ana@example.org', '12345678');
      assert.equal(where(), '/app', `next=${next}`);
      await unmount();
    }
  });

  as('LG7 without "next", signing in goes to /app', async () => {
    await mount('/login');
    await submit('ana@example.org', '12345678');
    assert.equal(where(), '/app');
  });

  as('LG8 the error of the previous try goes away when the person types', async () => {
    await mount('/login', { auth: { login: async () => { throw new Error('boom'); } } });
    await submit('ana@example.org', '12345678');
    assert.match(bodyText(), /boom/);
    await type(passwordInput(), '123456789');
    assert.doesNotMatch(bodyText(), /boom/);
  });

  as('LG9 the "sessão expirou" notice shows when the login comes from an expired session, and only then', async () => {
    await mount('/login?reason=expired');
    assert.match(bodyText(), /Sua sessão expirou/);
    await unmount();
    await mount('/login');
    assert.doesNotMatch(bodyText(), /sessão expirou/);
    await unmount();
    await mount('/login?reason=expired', { translations: EN });
    assert.match(bodyText(), /Your session has expired/);
  });

  as('LG10 the notice goes away when the person starts typing', async () => {
    await mount('/login?reason=expired');
    await type(emailInput(), 'a');
    assert.doesNotMatch(bodyText(), /sessão expirou/);
  });

  as('LG11 the cursor opens on the e-mail field', async () => {
    await mount('/login');
    assert.ok(document.activeElement === emailInput(), 'the e-mail field must have the focus');
  });

  as('LG12 autocomplete: e-mail, current-password when signing in, new-password when signing up', async () => {
    await mount('/login');
    assert.equal(emailInput().getAttribute('autocomplete'), 'email');
    assert.equal(passwordInput().getAttribute('autocomplete'), 'current-password');
    await unmount();
    await mount('/login?action=signup');
    assert.equal(emailInput().getAttribute('autocomplete'), 'email');
    assert.equal(passwordInput().getAttribute('autocomplete'), 'new-password');
  });
}
