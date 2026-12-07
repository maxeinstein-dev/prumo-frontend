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
}
