// P31 L4: the REAL InstallmentDeleteModal under jsdom (names ID*). Registered by scenarios.mjs. Invented names and amounts.
// The real pt-BR texts are loaded, so a missing key shows up as an undefined text.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export function registerInstallmentScenarios({ B, scenario, flush, all, btn, bodyText, click }) {
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  let current = null;
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    globalThis.__toasts = [];
    globalThis.__translations = ptBR;
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => { root.render(element); });
    await flush(5);
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    delete globalThis.__translations;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });
  const modal = (over = {}) => B.createElement(B.InstallmentDeleteModal, {
    isOpen: true, onClose: () => {}, onDelete: () => {},
    description: 'Loja Teste', installmentNumber: 2, totalInstallments: 3, amount: 33.33, ...over,
  });

  as('ID1 the dialog says which installment it is about: description, "2/3" and the amount', async () => {
    await mount(modal());
    const text = bodyText();
    assert.match(text, /Loja Teste/);
    assert.match(text, /2\/3/);
    assert.match(text, /R\$ 33\.33/);
    assert.doesNotMatch(text, /Excluir transação\?/);
  });

  as('ID2 three ways out: only this, this and the following, all; each sends its own scope', async () => {
    const calls = [];
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    assert.ok(btn(/Excluir apenas esta parcela/), 'only this');
    assert.ok(btn(/Excluir esta e as próximas/), 'this and the following');
    assert.ok(btn(/Excluir todas as parcelas/), 'all');
    await click(btn(/Excluir esta e as próximas/));
    assert.deepEqual(calls, ['following']);
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    await click(btn(/Excluir todas as parcelas/));
    await mount(modal({ onDelete: (scope) => calls.push(scope) }));
    await click(btn(/Excluir apenas esta parcela/));
    assert.deepEqual(calls, ['following', 'all', 'one']);
  });

  as('ID3 the first installment has no "this and the following" (it would be "all")', async () => {
    await mount(modal({ installmentNumber: 1 }));
    assert.ok(btn(/Excluir apenas esta parcela/));
    assert.ok(btn(/Excluir todas as parcelas/));
    assert.equal(btn(/Excluir esta e as próximas/), undefined);
    assert.match(bodyText(), /1\/3/);
  });

  as('ID4 the last installment has no "this and the following" (it would be "only this")', async () => {
    await mount(modal({ installmentNumber: 3 }));
    assert.equal(btn(/Excluir esta e as próximas/), undefined);
    assert.ok(btn(/Excluir todas as parcelas/));
  });

  as('ID5 cancelling deletes nothing', async () => {
    const calls = [];
    let closed = 0;
    await mount(modal({ onDelete: (scope) => calls.push(scope), onClose: () => { closed += 1; } }));
    await click(btn(/^Cancelar$/));
    assert.deepEqual(calls, []);
    assert.equal(closed, 1);
  });

  as('ID6 a closed dialog renders nothing', async () => {
    await mount(modal({ isOpen: false }));
    assert.equal(all('button').length, 0);
  });

  as('ID7 the dialog warns how many installments that will be deleted sit in closed invoices, per option', async () => {
    await mount(modal({ closedCounts: { following: 1, all: 2 } }));
    const text = bodyText();
    assert.match(text, /2 parcelas já estão em faturas fechadas/);
    assert.match(text, /1 parcela já está em fatura fechada/);
  });

  as('ID8 no warning when no installment that will be deleted is in a closed invoice', async () => {
    await mount(modal({ closedCounts: { following: 0, all: 0 } }));
    assert.doesNotMatch(bodyText(), /fatura(s)? fechada/);
    await mount(modal());
    assert.doesNotMatch(bodyText(), /fatura(s)? fechada/);
  });

  // ---- the preview line of the form -------------------------------------------------------------------------------
  const note = (over = {}) => B.createElement(B.InstallmentPreviewNote, { total: 100, installments: 3, date: '2026-12-07', closingDay: 3, hasCard: true, ...over });

  as('IP1 "3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de janeiro" for 100,00 bought on 07/12 on a card closing on the 3rd', async () => {
    await mount(note());
    assert.match(bodyText(), /3x de R\$ 33,34 \+ 33,33 \+ 33,33, primeira na fatura de janeiro/);
  });

  as('IP2 before the closing the first installment stays in the same month', async () => {
    await mount(note({ total: 300, date: '2026-12-02' }));
    assert.match(bodyText(), /3x de R\$ 100,00, primeira na fatura de dezembro/);
  });

  as('IP3 the line follows the fields: another count and another total change what it says', async () => {
    await mount(note({ total: 250.05, installments: 10, date: '2026-12-02' }));
    assert.match(bodyText(), /10x: R\$ 25,05 na primeira e R\$ 25,00 nas outras 9, primeira na fatura de dezembro/);
  });

  as('IP4 one installment, no total or no date: nothing is shown', async () => {
    for (const over of [{ installments: 1 }, { total: 0 }, { date: '' }, { installments: Number.NaN }]) {
      await mount(note(over));
      assert.equal(bodyText().trim(), '', JSON.stringify(over));
    }
  });

  as('IP5 a card without a closing day still names the invoice (calendar month); no card yet leaves only the amounts', async () => {
    await mount(note({ closingDay: null }));
    assert.match(bodyText(), /primeira na fatura de dezembro/);
    await mount(note({ hasCard: false }));
    assert.match(bodyText(), /^3x de R\$ 33,34 \+ 33,33 \+ 33,33$/);
  });

  // ---- the installments field --------------------------------------------------------------------------------------
  as('IF1 the field is labelled "Parcelas" and has no leaked key text ("Parcelas (Nova Transação)") under it', async () => {
    await mount(B.createElement(B.InstallmentsField, { register: () => ({}), errors: {}, disabled: false }));
    const text = bodyText();
    assert.match(text, /Parcelas/);
    assert.doesNotMatch(text, /Nova Transação/);
    assert.doesNotMatch(text, /\(/);
  });
}
