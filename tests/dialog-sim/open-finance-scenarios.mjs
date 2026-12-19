// P49 ticket 20: the REAL Ajustes > Conexões card (OpenFinanceCard, with its savings part) under jsdom, with the real
// error of the API client (utils/apiError.ts) and the fake of stubs/api.ts (`fake.openFinance`). A refused action
// shows the app's text of the code, in Portuguese and in English, never the server's sentence; a code the app does not
// know shows the screen's own sentence with the code. Registered by scenarios.mjs (names `P49-20*`). Invented ids only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONT = process.env.FRONTEND_DIR ? path.resolve(process.env.FRONTEND_DIR) : path.resolve(here, '../..');
const SRC = process.env.SRC_OVERRIDE ?? path.join(FRONT, 'src');

export function registerOpenFinanceScenarios({ B, w, fake, scenario, flush, all, btn, click }) {
  const ptBR = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/pt-BR.json'), 'utf8'));
  const enUS = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/en-US.json'), 'utf8'));
  const SERVER_SENTENCE = 'Sentence of the server that the screen never shows';
  const ITEM = 'aaaaaaaa-0000-4000-8000-00000000000a';
  const NEW_ITEM = 'aaaaaaaa-0000-4000-8000-0000000000ff';
  const ITEMS = [{
    itemId: ITEM, error: null, orphanLinks: [], lastSyncAt: null, lastError: null,
    accounts: [{ id: 'pluggy-conta-1', itemId: ITEM, type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Inventada', marketingName: 'Banco Inventado',
      number: '0000', balance: 0, currencyCode: 'BRL', accountId: null }],
  }];
  const refusalOf = ({ status, code, params }) =>
    B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message: SERVER_SENTENCE, ...(params ? { params } : {}) } });

  /** Mounts the card; `refuse` = { [method + ' ' + path]: { status, code } } makes that call fail like the server would. */
  async function mountCard({ locale = 'pt-BR', refuse = {}, items = ITEMS } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    B.LocaleLogic.setActiveLocale(locale);
    globalThis.__translations = locale === 'en-US' ? enUS : ptBR;
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u-teste', id: 'u-teste' };
    globalThis.__accountsPayload = { accounts: [{ id: 'acc-teste', householdId: 'hh-teste', name: 'Conta Teste', type: 'CHECKING', isActive: true }], totals: [] };
    fake.calls = [];
    fake.openFinance = async (method, url) => {
      const key = `${method} ${url.split('?')[0]}`;
      if (refuse[key]) throw refusalOf(refuse[key]);
      if (key === 'GET /open-finance/links') return { success: true, data: { items: JSON.parse(JSON.stringify(items)) } };
      if (key === 'GET /open-finance/savings') return { success: true, data: { savings: [] } };
      return { success: true, data: {} };
    };
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: qc }, B.createElement(B.OpenFinanceCard, { householdId: 'hh-teste', canEdit: true })));
    });
    await flush(30);
    return {
      async type(input, value) {
        assert.ok(input, 'input missing');
        const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
        await B.act(async () => { setter.call(input, value); input.dispatchEvent(new w.Event('input', { bubbles: true })); });
        await flush(5);
      },
      async press(re) { await click(btn(re)); await flush(30); },
      errors: () => globalThis.__toasts.filter((t) => t[0] === 'error').map((t) => t[1]),
      alerts: () => all('[role=alert]').map((el) => el.textContent ?? ''),
      async close() {
        await B.act(async () => { root.unmount(); });
        document.body.innerHTML = '';
        fake.openFinance = null;
        delete globalThis.__translations;
        B.LocaleLogic.setActiveLocale('pt-BR');
      },
    };
  }

  for (const locale of ['pt-BR', 'en-US']) {
    scenario(`P49-20a (${locale}): adding a connection that is already registered shows the app's text of OPEN_FINANCE_LINK_TAKEN`, async () => {
      const s = await mountCard({ locale, refuse: { 'POST /open-finance/items': { status: 409, code: 'OPEN_FINANCE_LINK_TAKEN' } } });
      try {
        await s.type(document.getElementById('open-finance-new-item'), ITEM);
        await s.press(/^(Adicionar conexão|Add connection)$/);
        assert.ok(fake.calls.some((c) => c.method === 'POST' && c.url.startsWith('/open-finance/items')), 'the add was sent');
        const texts = locale === 'en-US' ? enUS : ptBR;
        assert.deepEqual(s.errors(), [texts.err_OPEN_FINANCE_LINK_TAKEN]);
        assert.ok(!s.errors().join(' ').includes(SERVER_SENTENCE));
      } finally { await s.close(); }
    });
  }

  scenario('P49-20b: renewing to an id of another connection, and removing one that is gone, show their own texts', async () => {
    const s = await mountCard({ refuse: {
      [`PUT /open-finance/items/${ITEM}`]: { status: 409, code: 'OPEN_FINANCE_LINK_TAKEN' },
      [`DELETE /open-finance/items/${ITEM}`]: { status: 404, code: 'OPEN_FINANCE_ITEM_NOT_FOUND' },
    } });
    try {
      await s.press(/^Trocar id$/);
      await s.type(document.querySelector('input[aria-label="Novo id da conexão"]'), NEW_ITEM);
      await s.press(/^Salvar novo id$/);
      await s.press(/^Remover$/);
      await s.press(/^Remover conexão e vínculos$/);
      assert.deepEqual(s.errors(), [ptBR.err_OPEN_FINANCE_LINK_TAKEN, ptBR.err_OPEN_FINANCE_ITEM_NOT_FOUND]);
    } finally { await s.close(); }
  });

  scenario('P49-20c: a code the app does not know shows the screen\'s sentence with the code, not the server\'s', async () => {
    const s = await mountCard({ refuse: { 'POST /open-finance/items': { status: 400, code: 'OPEN_FINANCE_SOMETHING_NEW' } } });
    try {
      await s.type(document.getElementById('open-finance-new-item'), ITEM);
      await s.press(/^Adicionar conexão$/);
      assert.deepEqual(s.errors(), [`${ptBR.invOfAddFailed} (código OPEN_FINANCE_SOMETHING_NEW)`]);
    } finally { await s.close(); }
  });

  scenario('P49-20d: the list refused because the Pluggy keys are missing (503) shows the "not configured" text', async () => {
    const s = await mountCard({ refuse: { 'GET /open-finance/links': { status: 503, code: 'OPEN_FINANCE_NOT_CONFIGURED' } } });
    try {
      assert.ok(s.alerts().includes(ptBR.err_OPEN_FINANCE_NOT_CONFIGURED), JSON.stringify(s.alerts()));
    } finally { await s.close(); }
  });

  // P49 ticket 21: the reason of the last import (lastError, the server's text in a 200) never reaches the screen.
  for (const locale of ['pt-BR', 'en-US']) {
    scenario(`P49-21a (${locale}): a connection the last import could not read shows the app's text of lastErrorCode, never lastError`, async () => {
      const items = [{ ...ITEMS[0], lastError: SERVER_SENTENCE, lastErrorCode: 'OPEN_FINANCE_UNAVAILABLE' }];
      const s = await mountCard({ locale, items });
      try {
        const texts = locale === 'en-US' ? enUS : ptBR;
        assert.ok(s.alerts().includes(texts.err_OPEN_FINANCE_UNAVAILABLE), JSON.stringify(s.alerts()));
        assert.ok(!document.body.textContent.includes(SERVER_SENTENCE), 'the server text is on the screen');
      } finally { await s.close(); }
    });
  }

  scenario('P49-21b: an older server (lastError without lastErrorCode) shows the screen\'s own sentence', async () => {
    const s = await mountCard({ items: [{ ...ITEMS[0], lastError: SERVER_SENTENCE }] });
    try {
      assert.ok(s.alerts().includes(ptBR.invOfLastErrorGeneric), JSON.stringify(s.alerts()));
      assert.ok(!document.body.textContent.includes(SERVER_SENTENCE), 'the server text is on the screen');
    } finally { await s.close(); }
  });
  // P50 08: the time of the bank data, on the tap of the sync line of the connection (P47); nothing without it.
  for (const locale of ['pt-BR', 'en-US']) {
    scenario(`P50-08a (${locale}): tapping the sync line shows the time of the bank data, and tapping again hides it`, async () => {
      const bankUpdatedAt = new Date(2026, 11, 19, 9, 12).toISOString();
      const lastSyncAt = new Date(2026, 11, 19, 12, 4).toISOString();
      const s = await mountCard({ locale, items: [{ ...ITEMS[0], lastSyncAt, bankUpdatedAt }] });
      try {
        const texts = locale === 'en-US' ? enUS : ptBR;
        const line = all('button').find((b) => /^(Lido pela importação|Read by the import)/.test((b.textContent ?? '').trim()));
        assert.ok(line, 'the sync line is not a button');
        assert.equal(line.getAttribute('aria-expanded'), 'false');
        assert.ok(!document.body.textContent.includes(':12'), 'the bank time shows before the tap');
        await click(line);
        await flush(5);
        assert.equal(line.getAttribute('aria-expanded'), 'true');
        const day = new Date().toDateString() === new Date(2026, 11, 19).toDateString() ? texts.invOfBankDataToday : null;
        const shown = document.body.textContent;
        assert.ok(shown.includes('09:12'), shown);
        if (day) assert.ok(shown.includes(day.replace('{time}', '09:12')), shown);
        else assert.ok(shown.includes(texts.invOfBankDataOn.split('{date}')[0]), shown);
        await click(line);
        await flush(5);
        assert.ok(!document.body.textContent.includes('09:12'), 'the bank time did not hide');
      } finally { await s.close(); }
    });
  }

  scenario('P50-08b: an older server (no bankUpdatedAt) keeps the sync line as plain text, with nothing to tap', async () => {
    const s = await mountCard({ items: [{ ...ITEMS[0], lastSyncAt: new Date(2026, 11, 19, 12, 4).toISOString() }] });
    try {
      assert.equal(all('button').filter((b) => /^(Lido pela importação|Read by the import)/.test((b.textContent ?? '').trim())).length, 0);
      assert.ok(document.body.textContent.includes('Lido pela importação em'), 'the sync line is gone');
      assert.ok(!document.body.textContent.includes(ptBR.invOfBankDataOn.split('{date}')[0]));
    } finally { await s.close(); }
  });
}
