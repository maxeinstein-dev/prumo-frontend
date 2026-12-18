// P47 #22: the REAL Cartões page at a phone width and at a computer width, served by the answers of the public demo
// (tests/dialog-sim/demo-guard.mjs). Since #22 the computer draws the same screen as the phone, in a centered column, and
// the month of the header chooses the invoice there too. Every value is invented (the demo's).
import assert from 'node:assert/strict';
import { countMoney, serveDemo } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';
import { readFileSync } from 'node:fs';

const ptBR = JSON.parse(readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));

export function registerCardsPageScenarios({ B, w, fake, scenario, flush, click }) {
  let current = null;
  let restore = null;
  let originalMatchMedia;
  // The header of the shell, reduced to what the page reads: the month it shows and a way to change it
  let header = null;
  function HeaderProbe() {
    header = B.useSelectedMonth();
    return null;
  }

  async function mount(wide = false) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    originalMatchMedia = w.matchMedia;
    w.matchMedia = (query) => ({ matches: !wide && /max-width/.test(query), media: query, onchange: null,
      addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
    globalThis.__currentUser = { uid: 'demo-user' };
    globalThis.__defaultHousehold = 'demo-casa';
    globalThis.__translations = undefined;
    serveDemo(fake, B);
    // The accounts of the transactions context come from the stub's payload: the demo's own list (its cards included)
    globalThis.__accountsPayload = B.handleDemoRequest({ method: 'get', url: '/accounts', params: { householdId: 'demo-casa' } }, new Date()).body.data;
    const client = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/credit-cards'] },
          B.createElement(B.SelectedMonthProvider, null,
            B.createElement(B.TransactionsProvider, null,
              B.createElement(HeaderProbe),
              B.createElement(B.CreditCardsPage))))));
    });
    current = { root };
    await flush(80);
  }
  async function unmount() {
    if (current) { const { root } = current; current = null; await B.act(async () => { root.unmount(); }); }
    document.body.innerHTML = '';
    header = null;
    globalThis.__accountsPayload = undefined;
    if (originalMatchMedia !== undefined) w.matchMedia = originalMatchMedia;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  // The invoice arrives after the cards and the rule of the month: wait for "N compras" instead of a fixed number of turns
  const waitForPurchases = async () => {
    for (let i = 0; i < 20 && !document.querySelector('[data-testid="card-purchases-toggle"]'); i += 1) await flush(20);
    return document.querySelector('[data-testid="card-purchases-toggle"]');
  };
  const invoiceMonths = (from = 0) => fake.calls.slice(from).map((c) => /\/transactions\/credit-cards\/[^/]+\/invoice\/(\d{4}-\d{2})$/.exec(c.url ?? '')?.[1]).filter(Boolean);

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';

    as(`P47-22a the page draws the phone screen of Cartões, with no month navigator of its own${suffix}`, async () => {
      await mount(wide);
      assert.ok(await waitForPurchases(), `no "N compras" on the screen: ${text().slice(0, 300)}`);
      assert.equal(document.querySelector('[aria-label*="mês anterior" i], [aria-label*="previous month" i]'), null, 'a month navigator of its own');
      assert.doesNotMatch(text(), /Uso do limite|Revisar sem comprovante/, 'a piece of the old computer page is on the front');
    });

    as(`P47-22b the month of the header chooses the invoice${suffix}`, async () => {
      await mount(wide);
      await waitForPurchases();
      assert.ok(header, 'the header month was not read');
      const before = header.monthKey;
      // Three months back: a month only the header asks for (the rule of the invoice picks the current or the previous one)
      const [y, m] = before.split('-').map(Number);
      const back = new Date(Date.UTC(y, m - 1 - 3, 1));
      const previous = `${back.getUTCFullYear()}-${String(back.getUTCMonth() + 1).padStart(2, '0')}`;
      const from = fake.calls.length;
      await B.act(async () => { header.setMonthKey(previous); });
      await flush(40);
      assert.ok(invoiceMonths(from).includes(previous), `the invoice of ${previous} was not asked (asked ${JSON.stringify(invoiceMonths(from))})`);
    });

    as(`P47-22c guard: Cartões shows at most 4 values of money${suffix}`, async () => {
      await mount(wide);
      await waitForPurchases();
      const n = countMoney(text());
      assert.ok(n >= 1, 'no value on Cartões');
      assert.ok(n <= 4, `Cartões shows ${n} values of money`);
    });

    as(`P47-22e the "⋮" opens a window that takes the focus, closes with Esc and gives the focus back${suffix}`, async () => {
      await mount(wide);
      await waitForPurchases();
      const more = document.querySelector('[aria-haspopup="dialog"]');
      assert.ok(more, 'no "⋮" on the screen');
      more.focus();
      await click(more);
      await flush(10);
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog, 'the "⋮" did not open a window');
      assert.ok(dialog.contains(document.activeElement), `the focus stayed outside the window (${document.activeElement?.tagName})`);
      await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      await flush(10);
      assert.equal(document.querySelector('[role="dialog"]'), null, 'Esc did not close the window');
      assert.ok(document.activeElement === more, 'the focus did not come back to the "⋮"');
    });

    // Every window of Cartões (ticket 22: "cada um testado no computador"): it is announced as a window, takes the focus,
    // closes with Esc and gives the focus back to the control that opened it
    const WINDOWS = [
      // "Nova compra neste cartão" (TransactionModal) is checked in the browser: on this page of the simulator the form
      // never finishes mounting (it hangs on main too, before ticket 22)
      { name: 'Importar a fatura deste cartão', fromMore: true },
      { name: 'Editar cartão', fromMore: true },
      { name: 'Novo cartão', fromMore: true },
      { name: 'Excluir cartão', fromMore: true },
      { name: 'Pagar fatura', fromMore: false },
    ];
    for (const win of WINDOWS) {
      as(`P47-22f "${win.name}" is a window: focus in, Esc closes, focus back${suffix}`, async () => {
        await mount(wide);
        await waitForPurchases();
        const more = document.querySelector('[aria-haspopup="dialog"]');
        let opener;
        if (win.fromMore) {
          more.focus();
          await click(more);
          await flush(10);
          const item = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === win.name);
          assert.ok(item, `no "${win.name}" in the "⋮"`);
          opener = more;
          await click(item);
        } else {
          opener = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(win.name));
          assert.ok(opener, `no "${win.name}" on the screen`);
          opener.focus();
          await click(opener);
        }
        await flush(30);
        const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
        assert.equal(dialogs.length, 1, `"${win.name}" is not announced as one window (${dialogs.length})`);
        assert.ok(dialogs[0].contains(document.activeElement), `the focus stayed outside "${win.name}" (${document.activeElement?.tagName})`);
        await B.act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
        await flush(20);
        assert.equal(document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length, 0, `Esc did not close "${win.name}"`);
        assert.ok(document.activeElement === opener, `the focus did not come back after "${win.name}" (${document.activeElement?.tagName})`);
      });
    }

    // P49 ticket 09: "Pagar fatura" refused by the server shows the app's text for the code (never the English sentence);
    // a code the app does not know yet keeps the screen's own sentence, with the code
    // The stub sends POST /transactions/credit-cards/:id/pay-invoice to fake.confirm; the refusal is built by utils/apiError.ts
    const refusePay = (status, error) => {
      const served = fake.confirm;
      fake.confirm = async (url, payload) => {
        if (/\/pay-invoice$/.test(url)) throw B.ApiErrorLogic.toApiError(status, { success: false, error });
        return served(url, payload);
      };
      return () => { fake.confirm = served; };
    };
    const payAndRead = async () => {
      globalThis.__translations = ptBR;
      const opener = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Pagar fatura'));
      assert.ok(opener, 'no "Pagar fatura" on the screen');
      await click(opener);
      await flush(30);
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog, '"Pagar fatura" did not open');
      const confirm = [...dialog.querySelectorAll('button')].find((b) => /Confirmar pagamento|Pagar mesmo assim/i.test(b.textContent));
      assert.ok(confirm && !confirm.disabled, `no enabled confirm in the window: ${dialog.textContent.slice(0, 200)}`);
      globalThis.__toasts = [];
      await click(confirm);
      await flush(30);
      return globalThis.__toasts.filter(([kind]) => kind === 'error').map(([, m]) => m);
    };

    as(`P49-09a "Pagar fatura" refused with INVOICE_PAY_FROM_CARD shows the app's text${suffix}`, async () => {
      await mount(wide);
      await waitForPurchases();
      const restorePay = refusePay(400, { code: 'INVOICE_PAY_FROM_CARD', message: 'Cannot pay invoice from credit card' });
      let errors;
      try { errors = await payAndRead(); } finally { restorePay(); }
      assert.deepEqual(errors, [ptBR.err_INVOICE_PAY_FROM_CARD], JSON.stringify(errors));
      assert.ok(!errors.some((m) => /Cannot pay|código/.test(m ?? '')), JSON.stringify(errors));
    });

    as(`P49-09b "Pagar fatura" refused with a code the app does not know keeps the screen's sentence, with the code${suffix}`, async () => {
      await mount(wide);
      await waitForPurchases();
      const restorePay = refusePay(400, { code: 'INVOICE_SOMETHING_NEW', message: 'Some new refusal' });
      let errors;
      try { errors = await payAndRead(); } finally { restorePay(); }
      assert.equal(errors.length, 1, JSON.stringify(errors));
      assert.ok(errors[0].startsWith(ptBR.errorPayingInvoice), JSON.stringify(errors));
      assert.ok(errors[0].includes('INVOICE_SOMETHING_NEW') && !errors[0].includes('Some new refusal'), JSON.stringify(errors));
    });

    as(`P47-22d "N compras" opens the list of purchases${suffix}`, async () => {
      await mount(wide);
      const toggle = await waitForPurchases();
      assert.ok(toggle, 'no "N compras" on the screen');
      await click(toggle);
      await flush(20);
      assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    });
  }
}
