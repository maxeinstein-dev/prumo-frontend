import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L2 (specs/redesign-enxuto.md): the Início answers three questions in at most four blocks. Invented values only.
// HOME_MOBILE_MODULE points to a changed copy of utils/homeMobile.ts (bite-checks).
const hmPath = process.env.HOME_MOBILE_MODULE || frontSrc('utils/homeMobile.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(hmPath).href);

console.log('\n[início: três perguntas] utils/homeMobile.ts');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

// ---- os blocos -----------------------------------------------------------------------------------------

check('homeBlocks: leftover, bills, savings and what to look at, in this order', () => {
  assert.deepEqual(H.homeBlocks({ hasWatch: true }), ['leftover', 'bills', 'savings', 'watch']);
});

check('homeBlocks: with nothing to look at, the block is not drawn', () => {
  assert.deepEqual(H.homeBlocks({ hasWatch: false }), ['leftover', 'bills', 'savings']);
});

check('homeBlocks: never more than the four blocks the Início may have (specs/redesign-enxuto.md, rule 1)', () => {
  assert.equal(H.HOME_MAX_BLOCKS, 4);
  for (const hasWatch of [true, false]) assert.ok(H.homeBlocks({ hasWatch }).length <= H.HOME_MAX_BLOCKS);
});

// ---- contas --------------------------------------------------------------------------------------------

check('billsHeadline: "Faltam 2 de 9" while something is unpaid', () => {
  assert.deepEqual(H.billsHeadline({ paid: 7, total: 9 }), { done: false, title: 'Faltam 2', of: 'de 9' });
});

check('billsHeadline: everything paid collapses to one line with the count', () => {
  assert.deepEqual(H.billsHeadline({ paid: 9, total: 9 }), { done: true, title: 'Tudo pago, 9 de 9', of: '' });
});

check('billsHeadline: a month without bills says so', () => {
  assert.deepEqual(H.billsHeadline({ paid: 0, total: 0 }), { done: true, title: 'Nenhuma conta neste mês', of: '' });
});

// ---- sobra: capturas a confirmar --------------------------------------------------------------------------

check('capturesLine: nothing waiting, no line', () => {
  assert.equal(H.capturesLine(0, [], money), null);
});

check('capturesLine: the count and the expenses waiting, which the leftover does not count yet', () => {
  const items = [
    { type: 'EXPENSE', amount: 100.5 },
    { type: 'EXPENSE', amount: 48.2 },
    { type: 'INCOME', amount: 30 },
  ];
  assert.equal(H.capturesLine(3, items, money), '3 capturas a confirmar · R$ 148,70 em saídas');
});

check('capturesLine: one capture in the singular; no sum when the list read is not all of them', () => {
  assert.equal(H.capturesLine(1, [{ type: 'EXPENSE', amount: 10 }], money), '1 captura a confirmar · R$ 10,00 em saídas');
  assert.equal(H.capturesLine(60, [{ type: 'EXPENSE', amount: 10 }], money), '60 capturas a confirmar');
});

check('capturesLine: an amount not read yet leaves the sum out instead of showing a smaller number', () => {
  assert.equal(H.capturesLine(2, [{ type: 'EXPENSE', amount: 10 }, { type: 'EXPENSE', amount: null }], money), '2 capturas a confirmar');
});

// ---- avisos ------------------------------------------------------------------------------------------------

const strip = (id: string, title: string, to = '/x') => ({ id, title, subtitle: `${title} (detalhe)`, to });

check('homeNotice: the captures strip is not a notice (it lives in the leftover block)', () => {
  assert.equal(H.homeNotice([strip('captures', '3 capturas')]), null);
});

check('homeNotice: one difference shows itself and opens its own screen', () => {
  const n = H.homeNotice([strip('captures', 'c'), strip('balance:a', 'Banco Exemplo: saldo diferente do banco', '/app/accounts')]);
  assert.deepEqual(n, { title: 'Banco Exemplo: saldo diferente do banco', subtitle: 'Banco Exemplo: saldo diferente do banco (detalhe)', to: '/app/accounts', items: [strip('balance:a', 'Banco Exemplo: saldo diferente do banco', '/app/accounts')] });
});

check('homeNotice: several bank differences become one line with the count, opening the list', () => {
  const n = H.homeNotice([strip('balance:a', 'Saldo'), strip('card:b', 'Fatura'), strip('installments:b', 'Parcelas')]);
  assert.equal(n.title, '3 diferenças com o banco');
  assert.equal(n.subtitle, 'Saldo · e mais 2');
  assert.equal(n.to, null);
  assert.equal(n.items.length, 3);
});

check('homeNotice: a negative day among them is not a bank difference, so the line says "avisos"', () => {
  const n = H.homeNotice([strip('card:b', 'Fatura'), strip('negative', 'A conta fica negativa em 20/12')]);
  assert.equal(n.title, '2 avisos');
});

// ---- economias --------------------------------------------------------------------------------------------

const savings = (o: Record<string, unknown> = {}) => ({ savedCents: 20000, goalCents: 42000, accumulatedCents: 1200000, estimated: false, ...o });

check('savingsView: saved against the goal, with the bar share', () => {
  const v = H.savingsView(savings(), money);
  assert.equal(v.amount, 'R$ 200,00');
  assert.equal(v.line, 'guardados de R$ 420,00 planejados');
  assert.equal(v.percent, 48);
  assert.equal(v.done, false);
  assert.equal(v.accumulated, 'Acumulado R$ 12000,00');
});

check('savingsView: the goal reached says so and the bar stops at 100', () => {
  const v = H.savingsView(savings({ savedCents: 45000 }), money);
  assert.equal(v.done, true);
  assert.equal(v.line, 'Meta do mês batida');
  assert.equal(v.percent, 100);
});

check('savingsView: without an Investimentos budget there is no bar and the line says where the goal comes from', () => {
  const v = H.savingsView(savings({ goalCents: null, savedCents: 0 }), money);
  assert.equal(v.percent, null);
  // no big "R$ 0,00": without a goal there is nothing measured as saved (review of 02/12/2026)
  assert.equal(v.amount, null);
  assert.equal(v.line, 'Sem meta: o teto do orçamento Investimentos vira a meta do mês');
});

check('savingsView: an estimated investment value is marked', () => {
  assert.equal(H.savingsView(savings({ estimated: true }), money).accumulated, 'Acumulado ≈ R$ 12000,00');
});

// ---- para olhar ---------------------------------------------------------------------------------------------

const label = (n: string): string => ({ FOOD: 'Alimentação', HEALTHCARE: 'Saúde' } as Record<string, string>)[n] ?? n;

check('watchView: up to three entries, then how many more', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map((k) => ({ kind: 'NEW', key: k, label: `Lugar ${k}`, cents: 1000 }));
  const v = H.watchView({ elapsedPercent: 30, watch: { items, categories: [] } }, label, money);
  assert.deepEqual(v.items.map((i: { title: string }) => i.title), ['Lugar a', 'Lugar b', 'Lugar c']);
  assert.equal(v.moreItems, 2);
  assert.equal(v.itemsTitle, '5 lançamentos');
});

check('watchView: each entry says why it is there', () => {
  const v = H.watchView({ elapsedPercent: 30, watch: { items: [{ kind: 'DUPLICATE', key: 'd', label: 'Mercado Exemplo', cents: 5730 }, { kind: 'NEW', key: 'n', label: 'Oficina Exemplo', cents: 32000 }], categories: [] } }, label, money);
  assert.deepEqual(v.items.map((i: { why: string; amount: string }) => [i.why, i.amount]), [['Possível cobrança em dobro', 'R$ 57,30'], ['Lugar novo', 'R$ 320,00']]);
  assert.equal(v.itemsTitle, '2 lançamentos');
});

const cat = (o: Record<string, unknown>) => ({ categoryName: 'FOOD', state: 'over', paidCents: 0, forecastCents: 0, limitCents: 0, pacePercent: null, ...o });

check('watchView: over says by how much what was paid passed; today is the paid amount', () => {
  const v = H.watchView({ elapsedPercent: 39, watch: { items: [], categories: [cat({ categoryName: 'HEALTHCARE', paidCents: 35200, forecastCents: 35200, limitCents: 30000 })] } }, label, money);
  assert.deepEqual(v.categories[0], { key: 'HEALTHCARE', name: 'Saúde', text: 'Passou R$ 52,00', tone: 'over', percent: 100, amounts: 'Hoje R$ 352,00 de R$ 300,00' });
  assert.equal(v.itemsTitle, null);
});

check('watchView: over with planned entries also says where the forecast ends', () => {
  const v = H.watchView({ elapsedPercent: 6, watch: { items: [], categories: [cat({ categoryName: 'HEALTHCARE', paidCents: 27340, forecastCents: 61340, limitCents: 25000 })] } }, label, money);
  assert.equal(v.categories[0].text, 'Passou R$ 23,40 · com as previsões, passa R$ 363,40');
});

check('watchView: will pass shows today within the limit and the warning of the forecast apart', () => {
  const v = H.watchView({ elapsedPercent: 6, watch: { items: [], categories: [cat({ categoryName: 'HEALTHCARE', state: 'forecast', paidCents: 10000, forecastCents: 64000, limitCents: 25000 })] } }, label, money);
  assert.deepEqual(v.categories[0], { key: 'HEALTHCARE', name: 'Saúde', text: 'Vai passar R$ 390,00 com as previsões', tone: 'forecast', percent: 40, amounts: 'Hoje R$ 100,00 de R$ 250,00' });
});

check('watchView: ahead says its paid share against the month gone', () => {
  const v = H.watchView({ elapsedPercent: 39, watch: { items: [], categories: [cat({ state: 'ahead', paidCents: 73800, forecastCents: 73800, limitCents: 90000, pacePercent: 82 })] } }, label, money);
  assert.equal(v.categories[0].text, '82% do teto com 39% do mês');
  assert.equal(v.categories[0].tone, 'ahead');
});

check('watchTarget: the Início sends "Para olhar" to Gastos, which explains entries and categories (P27 L6)', () => {
  const item = { kind: 'NEW', key: 'n', label: 'Lugar', cents: 100 };
  const over = cat({ paidCents: 2, forecastCents: 2, limitCents: 1 });
  assert.equal(H.watchTarget({ items: [item], categories: [over] }), '/app/spending');
  assert.equal(H.watchTarget({ items: [], categories: [over] }), '/app/spending');
});
