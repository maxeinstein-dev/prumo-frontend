// P47 #13: a pending capture in the Caixa de capturas uses the compact row of the Extrato: the merchant, the amount
// (once), and "tipo · conta · data", with "Descartar" and "Lançar". The text of the notification, the read fields and
// "Editar" open with a tap. A capture the reader did not understand shows its text right away (it is all it has).
// Drives the REAL CaptureCard at a phone width and at a computer width. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atWidth, countMoney } from './demo-guard.mjs';
import { lendDom } from './dom-lend.mjs';

export function registerCaptureCardScenarios({ B, w, scenario, flush, click }) {
  if (!B.CaptureCard) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const RAW = 'Compra de R$ 42,90 aprovada em PADARIA INVENTADA no cartão final 1234';
  const capture = (over = {}) => ({
    id: 'cap-1', package: 'com.nu.production', title: 'Compra aprovada', text: RAW,
    postedAt: '2026-12-07T12:00:00.000Z', status: 'PENDING', transactionId: null,
    parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 4290, merchant: 'PADARIA INVENTADA' },
    suggestion: { type: 'EXPENSE', accountId: 'acc-1', categoryName: 'FOOD', amount: 42.9, description: 'Padaria inventada', date: '2026-12-07T12:00:00.000Z', cardLast4: null, warning: null },
    ...over,
  });
  let current = null;
  let restore = null;
  const calls = [];
  async function mount(item, extra = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    restore = lendDom(w);
    globalThis.__translations = ptBR;
    calls.length = 0;
    const root = B.createRoot(document.getElementById('root'));
    const props = {
      item, accountName: () => 'Conta inventada', categoryLabel: () => 'Alimentação', canEdit: true, busy: null,
      onConfirm: () => calls.push('confirm'), onEdit: () => calls.push('edit'), onDismiss: () => calls.push('dismiss'), onRestore: () => calls.push('restore'), onInvest: () => calls.push('invest'), ...extra,
    };
    await B.act(async () => { root.render(B.createElement('ul', null, B.createElement(B.CaptureCard, props))); });
    current = root;
    await flush(10);
  }
  async function unmount() {
    if (current) { const r = current; current = null; await B.act(async () => { r.unmount(); }); }
    document.body.innerHTML = '';
    delete globalThis.__translations;
    restore?.();
    restore = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const text = () => document.body.textContent ?? '';
  const buttons = () => [...document.querySelectorAll('button')];
  const button = (re) => buttons().find((b) => re.test(b.textContent.trim()));

  for (const wide of [false, true]) {
    const suffix = wide ? ' (computer)' : '';
    as(`P47-13a a pending capture is two lines: the amount once, "tipo · conta · data", Descartar and Lançar; the text of the notice only with a tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture());
        assert.equal(countMoney(text()), 1, `the amount shows ${countMoney(text())} times: ${text().slice(0, 300)}`);
        assert.match(text(), /padaria inventada/i);
        assert.match(text(), /Despesa · Conta inventada · /);
        assert.doesNotMatch(text(), /Texto da notificação|Sugestão/, 'the notice and the suggestion are on the front');
        assert.ok(button(/^Descartar$/), 'no Descartar');
        assert.ok(button(/^Lançar$/), 'no Lançar');
        assert.ok(!button(/^Editar$/), 'Editar on the front');
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(text(), /Texto da notificação/);
        assert.match(text(), /PADARIA INVENTADA no cartão/);
        assert.ok(button(/^Editar$/), 'no Editar after the tap');
        await click(button(/^Editar$/));
        assert.deepEqual(calls, ['edit']);
      });
    });

    as(`P47-13b a capture the reader did not understand shows the text of the notice right away${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({ parsed: null, suggestion: { type: null, accountId: null, categoryName: null, amount: null, description: null, date: null, cardLast4: null, warning: null } }));
        assert.match(text(), /PADARIA INVENTADA no cartão/, 'the unread capture hides its only content');
      });
    });

    as(`P47-13c a dismissed capture keeps the row and offers only Restaurar${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({ status: 'DISMISSED' }));
        assert.equal(countMoney(text()), 1);
        assert.ok(!button(/^Lançar$/) && !button(/^Descartar$/), 'post or dismiss on a dismissed capture');
        await click(button(/^Restaurar/));
        assert.deepEqual(calls, ['restore']);
      });
    });

    as(`P47-13d an investment draft: Descartar and Lançar, which opens the investment dialog${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({ suggestion: { type: null, accountId: null, categoryName: null, amount: null, description: null, date: null, cardLast4: null, warning: null,
          investment: { movementType: 'INCOME', ticker: 'INVT11', amount: 12.34, quantity: null, positions: [] } } }));
        assert.equal(countMoney(text()), 1, text().slice(0, 200));
        assert.match(text(), /INVT11/);
        await click(button(/^Lançar$/));
        assert.deepEqual(calls, ['invest']);
      });
    });

    // P50 02: a card purchase only the bank saw (Open Finance) is "Compra no cartão" on the card; its origin opens with a tap.
    as(`P50-02b a card purchase from the bank: "Compra no cartão · conta · data", origin "Banco (Open Finance)" with a tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({
          package: 'open-finance', title: 'Open Finance', text: 'Mercado Inventado',
          parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 5630, merchant: 'Mercado Inventado', source: 'open-finance' },
          suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: null, amount: 56.3, description: 'Mercado Inventado', date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null },
        }));
        assert.equal(countMoney(text()), 1, text().slice(0, 200));
        assert.match(text(), /Compra no cartão · Conta inventada · /);
        assert.doesNotMatch(text(), /Banco \(Open Finance\)/, 'the origin is on the front');
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(text(), /Banco \(Open Finance\)/);
      });
    });

    // P50 07: a refund from the bank with its purchase: "Estorno" on the front, no one tap, "Estorno de" on the tap.
    as(`P50-07c a refund from the bank: "Estorno", no one tap, "Estorno de <compra>, <data>" on the tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        const origin = { transactionId: 'compra-inventada-1', description: 'Streaming Inventado', date: '2026-11-28', amountCents: 3990, categoryName: 'SUBSCRIPTIONS' };
        await mount(capture({
          package: 'open-finance', title: 'Open Finance', text: 'Estorno de Streaming Inventado',
          parsed: { kind: 'REFUND', type: 'INCOME', method: 'CREDIT', amountCents: 3990, merchant: 'Estorno de Streaming Inventado', source: 'open-finance', refundOf: origin, refundCandidates: [origin] },
          suggestion: { type: 'INCOME', accountId: 'acc-1', categoryName: 'SUBSCRIPTIONS', amount: 39.9, description: 'Estorno de Streaming Inventado', date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null },
        }));
        assert.equal(countMoney(text()), 1, text().slice(0, 200));
        assert.match(text(), /Estorno · /);
        assert.ok([...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Completar'), 'the form opens instead of one tap');
        assert.doesNotMatch(text(), /Streaming Inventado, 28\/11\/2026/, 'the origin is on the tap');
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(document.querySelector('[data-testid="capture-refund-of"]')?.textContent ?? '', /^Streaming Inventado, 28\/11\/2026$/);
      });
    });

    // P50 04: the notification and the bank line of the same purchase are one capture: one number on the front (the
    // bank's), the warning, and the two values with the origin "Notificação + banco" on the tap.
    as(`P50-04b notification + bank with another value: one number, the warning, both values on the tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({
          parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 4290, merchant: 'PADARIA INVENTADA', warning: 'BANK_VALUE_DIFFERS', bank: { pluggyTransactionId: 'linha-inventada', amountCents: 4490, date: '2026-12-07' } },
          suggestion: { type: 'EXPENSE', accountId: 'acc-1', categoryName: 'FOOD', amount: 44.9, description: 'Padaria inventada', date: '2026-12-07T12:00:00.000Z', cardLast4: null, warning: 'BANK_VALUE_DIFFERS' },
        }));
        assert.equal(countMoney(text()), 1, text().slice(0, 300));
        assert.match(text(), /R\$\s?44[.,]90/, 'the front shows the value of the bank');
        assert.match(text(), /O banco registrou outro valor\. Confira antes de confirmar\./);
        assert.doesNotMatch(text(), /Notificação \+ banco/, 'the origin is on the front');
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(text(), /Notificação \+ banco/);
        assert.match(text(), /No banco\s*R\$\s?44[.,]90/);
        assert.match(text(), /Na notificação\s*R\$\s?42[.,]90/);
      });
    });

    // P50 05: the Mercado Pago e-mail of a Pix sent and the bank line of the same Pix are one capture: one number, no
    // warning (same value), and the origin "Notificação + banco" on the tap, with no second value.
    as(`P50-05a Pix of e-mail + bank with the same value: one number, no warning, the joined origin on the tap${suffix}`, async () => {
      await atWidth(w, wide, async () => {
        await mount(capture({
          package: 'com.google.android.gm', title: 'Mercado Pago', text: 'Seu Pix de R$ 45,00 foi enviado\nFULANO INVENTADO\nMercado Pago',
          parsed: { kind: 'PIX_OUT', type: 'EXPENSE', amountCents: 4500, method: 'PIX', description: 'FULANO INVENTADO', bank: { pluggyTransactionId: 'linha-inventada', amountCents: 4500, date: '2026-12-07' } },
          suggestion: { type: 'EXPENSE', accountId: 'acc-1', categoryName: 'OTHER_EXPENSES', amount: 45, description: 'Fulano inventado', date: '2026-12-07T12:00:00.000Z', cardLast4: null, warning: null },
        }));
        assert.equal(countMoney(text()), 1, text().slice(0, 300));
        assert.match(text(), /R\$\s?45[.,]00/);
        assert.doesNotMatch(text(), /O banco registrou outro valor/);
        await click(document.querySelector('[data-testid="capture-toggle"]'));
        assert.match(text(), /Notificação \+ banco/);
        assert.doesNotMatch(text(), /Na notificação/, 'the same value: no second number');
      });
    });
  }
}
