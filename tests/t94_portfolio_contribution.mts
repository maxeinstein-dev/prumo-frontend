import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L16a (specs/investimentos-carteira-fase2.md section 7): "Quanto comprar" in the "Alocação planejada" sheet. Pure
// presentation of GET /investments/allocation/contribution: the server splits the contribution; this only writes it.
// Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L16a] quanto comprar');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const klass = (assetClass: string, plannedPct: number, beforePct: number, afterPct: number, buyCents: number, over: Record<string, unknown> = {}) => ({
  assetClass, plannedPct, beforePct, afterPct, buyCents, toChoose: false, byRating: false, assets: [], roundingLeftoverCents: 0, ...over,
});
const contribution = (over: Record<string, unknown> = {}) => ({
  hasPlan: true,
  budgetCents: 100_000,
  amountCents: 100_000,
  unplacedCents: 0,
  classes: [
    klass('TREASURY', 20, 62, 60.8, 0),
    klass('FIXED_INCOME', 35, 23, 23.2, 29_000),
    klass('REAL_ESTATE_FUND', 25, 14.9, 15.1, 24_200),
    klass('STOCK', 20, 0, 0.9, 46_800, { toChoose: true }),
  ],
  ...over,
});

check('contributionView: one line per type, today -> after and the plan, with what to buy; a type above buys nothing', () => {
  const v = P.contributionView(contribution(), money);
  assert.deepEqual(v.rows.map((r: { label: string }) => r.label), ['Tesouro Direto', 'CDB, LCA e LCI', 'FIIs', 'Ações']);
  const [t, f, fii] = v.rows;
  assert.equal(t.line, '62,0% hoje → 60,8% depois · planejado 20%');
  assert.equal(t.amount, '–');
  assert.equal(f.amount, 'R$ 290,00');
  assert.equal(fii.line, '14,9% hoje → 15,1% depois · planejado 25%');
  assert.equal(fii.amount, 'R$ 242,00');
});

check('contributionView: a type with no asset yet is "ativo a escolher", never a named asset', () => {
  const v = P.contributionView(contribution(), money);
  assert.equal(v.rows[3].amount, 'R$ 468,00');
  assert.equal(v.rows[3].detail, 'ativo a escolher');
  assert.match(v.note, /Segue o seu plano/);
  assert.match(v.note, /Nunca vende/);
});

check('contributionView: the contribution starts from the Investimentos budget, and says so', () => {
  assert.equal(P.contributionView(contribution(), money).budget, 'Começa pelo orçamento de Investimentos do mês: R$ 1000,00');
  assert.equal(P.contributionView(contribution({ budgetCents: null }), money).budget, 'Sem orçamento de Investimentos neste mês.');
});

check('contributionView: with ratings, the assets of a type in whole quotas, and the leftover going to fixed income', () => {
  const funds = klass('REAL_ESTATE_FUND', 25, 14.9, 15.1, 48_000, {
    byRating: true,
    roundingLeftoverCents: 2_000,
    assets: [
      { positionId: 'a', ticker: 'TEST11', name: 'Teste', rating: 8, priceCents: 10_000, quotas: 3, buyCents: 30_000 },
      { positionId: 'b', ticker: 'MOCK11', name: 'Mock', rating: 4, priceCents: 3_000, quotas: 1, buyCents: 3_000 },
      { positionId: 'c', ticker: 'DEMO11', name: 'Demo', rating: 0, priceCents: 1_000, quotas: 0, buyCents: 0 },
      { positionId: 'd', ticker: 'NOVA11', name: 'Nova', rating: 6, priceCents: null, quotas: null, buyCents: 15_000 },
      { positionId: 'e', ticker: 'SEMN11', name: 'Sem nota', rating: null, priceCents: 1_000, quotas: 0, buyCents: 0 },
    ],
  });
  const v = P.contributionView(contribution({ classes: [funds] }), money);
  const r = v.rows[0];
  assert.deepEqual(r.assets.map((a: { title: string; detail: string; amount: string }) => [a.title, a.detail, a.amount]), [
    ['TEST11', 'nota 8 · 3 cotas', 'R$ 300,00'],
    ['MOCK11', 'nota 4 · 1 cota', 'R$ 30,00'],
    ['DEMO11', 'nota 0 · não comprar mais', 'R$ 0,00'],
    ['NOVA11', 'nota 6 · sem cotação, em reais', 'R$ 150,00'],
    ['SEMN11', 'sem nota', 'R$ 0,00'],
  ]);
  assert.equal(r.leftover, 'Sobra do arredondamento: R$ 20,00 → vai para CDB, LCA e LCI.');
});

check('contributionView: with no plan there is nothing to split', () => {
  const v = P.contributionView(contribution({ hasPlan: false, classes: [] }), money);
  assert.equal(v.rows.length, 0);
  assert.equal(v.empty, 'Salve a alocação planejada para ver quanto comprar.');
});

check('amountCents: what the user types, in reais, to whole cents; null when it is not money', () => {
  assert.equal(P.amountCents('1000'), 100_000);
  assert.equal(P.amountCents('1.000,50'), 100_050);
  assert.equal(P.amountCents(' 250,5 '), 25_050);
  assert.equal(P.amountCents(''), 0);
  for (const bad of ['-10', 'mil', '10,5555', '1.0.0,0']) assert.equal(P.amountCents(bad), null, bad);
});

check('amountInput: the budget filled in as the money field shows it (the mask)', () => {
  assert.equal(P.amountInput(100_000), '1.000,00');
  assert.equal(P.amountInput(100_050), '1.000,50');
  assert.equal(P.amountInput(null), '');
});

check('contributionView (L16c): an asset whose rating misses answers says so, so the user closes it before buying', () => {
  const funds = klass('REAL_ESTATE_FUND', 25, 14.9, 15.1, 30_000, {
    byRating: true,
    assets: [
      { positionId: 'a', ticker: 'TEST11', name: 'Teste', rating: 7, priceCents: 10_000, quotas: 2, buyCents: 20_000, pendingAnswers: 3 },
      { positionId: 'b', ticker: 'MOCK11', name: 'Mock', rating: 8, priceCents: 10_000, quotas: 1, buyCents: 10_000, pendingAnswers: 0 },
    ],
  });
  const v = P.contributionView(contribution({ classes: [funds] }), money);
  assert.deepEqual(v.rows[0].assets.map((a: { detail: string }) => a.detail), ['nota 7 · 2 cotas · faltam 3 respostas', 'nota 8 · 1 cota']);
  assert.equal(v.pending, 'Nota ainda incompleta: TEST11. Responda as perguntas que faltam no detalhe do ativo.');
});

