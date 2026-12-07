import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L14 (specs/investimentos-carteira-fase2.md section 5): the "Rentabilidade" sheet, the portfolio against the CDI and,
// by type, the stocks against the IBOV, and the annualized return. Pure presentation of GET
// /investments/portfolio/benchmarks. Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L14] rentabilidade contra os índices');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const win = (over: Record<string, unknown> = {}) => ({
  from: '2025-12-07', to: '2026-12-07', pct: 9.8, benchmark: 'CDI', benchmarkPct: 9.4, pctOfCdi: 104, diffPoints: 0.4, ...over,
});
const benchmarks = (over: Record<string, unknown> = {}) => ({
  asOf: '2026-12-07',
  since: '2024-07-10',
  days: 880,
  total: {
    last12m: win(),
    last12mAvailableFrom: null,
    sinceStart: win({ from: '2024-07-10', pct: 14.6, benchmarkPct: 15.9, pctOfCdi: 92, diffPoints: -1.3 }),
    annualizedPct: 9.1,
  },
  byClass: [
    { assetClass: 'FIXED_INCOME', benchmark: 'CDI', last12m: win({ pct: 11.2, pctOfCdi: 119 }), last12mAvailableFrom: null, sinceStart: win() },
    { assetClass: 'REAL_ESTATE_FUND', benchmark: 'CDI', last12m: win({ pct: 2.1, pctOfCdi: 22 }), last12mAvailableFrom: null, sinceStart: win() },
    {
      assetClass: 'STOCK', benchmark: 'IBOV', last12mAvailableFrom: null, sinceStart: null,
      last12m: win({ pct: 4.0, benchmark: 'IBOV', benchmarkPct: 6.7, pctOfCdi: null, diffPoints: -2.7 }),
    },
  ],
  ifixAvailable: false,
  ...over,
});

check('returnsSheet: the portfolio against the CDI, 12 months and since the start, with the CDI of the period and "% do CDI"', () => {
  const s = P.returnsSheet(benchmarks());
  assert.deepEqual(s.total.map((r: { title: string }) => r.title), ['Carteira · 12 meses', 'Carteira · desde o início']);
  const [y, all] = s.total;
  assert.equal(y.amount, '+9,8%');
  assert.equal(y.index, 'CDI no período: +9,4%');
  assert.equal(y.relation, '104% do CDI');
  assert.equal(all.amount, '+14,6%');
  assert.equal(all.relation, '92% do CDI');
});

check('returnsSheet: the bars share one scale, so the portfolio and the index can be compared by length', () => {
  const s = P.returnsSheet(benchmarks());
  const [y] = s.total;
  assert.ok(y.bars.mine > y.bars.index, 'the portfolio earned more than the CDI: longer bar');
  assert.ok(y.bars.mine <= 100 && y.bars.index > 0);
  const none = P.returnsSheet(benchmarks({ byClass: [{ ...benchmarks().byClass[2], last12m: win({ pct: 0, benchmark: 'IBOV', benchmarkPct: 0, pctOfCdi: null, diffPoints: 0 }) }] }));
  assert.ok(none.byClass[0].bars.mine > 0, 'a zero still shows a sliver');
});

check('returnsSheet: by type, fixed income and FIIs against the CDI, stocks against the IBOV in points', () => {
  const s = P.returnsSheet(benchmarks());
  assert.deepEqual(s.byClass.map((r: { title: string }) => r.title), ['CDB, LCA e LCI', 'FIIs', 'Ações']);
  const [fixed, fii, stock] = s.byClass;
  assert.equal(fixed.relation, '119% do CDI');
  assert.equal(fii.index, 'CDI no período: +9,4%');
  assert.equal(stock.index, 'IBOV no período: +6,7%');
  assert.equal(stock.relation, '-2,7 pontos');
});

check('returnsSheet: says the FIIs compare with the CDI because there is no free IFIX', () => {
  const s = P.returnsSheet(benchmarks());
  assert.ok(s.notes.some((n: string) => /FIIs/.test(n) && /CDI/.test(n) && /IFIX/.test(n)), s.notes.join(' | '));
  const noFii = P.returnsSheet(benchmarks({ byClass: [benchmarks().byClass[0]] }));
  assert.ok(!noFii.notes.some((n: string) => /IFIX/.test(n)));
});

check('returnsSheet: a type younger than a year shows since the start, and says so', () => {
  const young = { assetClass: 'STOCK', benchmark: 'IBOV', last12m: null, last12mAvailableFrom: '2027-03-02', sinceStart: win({ pct: 3, benchmark: 'IBOV', benchmarkPct: 1, pctOfCdi: null, diffPoints: 2 }) };
  const s = P.returnsSheet(benchmarks({ byClass: [young] }));
  assert.equal(s.byClass[0].title, 'Ações · desde o início');
  assert.equal(s.byClass[0].relation, '+2,0 pontos');
});

check('returnsSheet: without the index stored, the return shows and the comparison is a dash', () => {
  const s = P.returnsSheet(benchmarks({ total: { ...benchmarks().total, last12m: win({ benchmarkPct: null, pctOfCdi: null, diffPoints: null }) } }));
  assert.equal(s.total[0].amount, '+9,8%');
  assert.equal(s.total[0].index, 'CDI no período: sem histórico');
  assert.equal(s.total[0].relation, '–');
});

check('returnsSheet: the annualized return, only past a year of history', () => {
  const s = P.returnsSheet(benchmarks());
  assert.equal(s.annual.title, 'Desde o início (jul/2024)');
  assert.equal(s.annual.amount, '+9,1% a.a.');
  const young = P.returnsSheet(benchmarks({ days: 200, since: '2026-05-21', total: { ...benchmarks().total, last12m: null, last12mAvailableFrom: '2027-05-21', annualizedPct: null } }));
  assert.equal(young.annual.amount, '–');
  assert.match(young.annual.detail, /mais de um ano/);
  assert.equal(young.total.length, 1, 'no 12 months yet: only since the start');
});

check('headerBlock: the return line says the "% do CDI" of 12 months once the comparison is in', () => {
  const p = {
    asOf: '2026-12-07', since: '2024-07-10', hasPlan: false, owners: [], ownerUserId: null, groups: [],
    summary: { valueCents: 100000, costCents: 90000, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 10000, capitalGainCents: 10000, unrealizedCents: 0, realizedCents: 0, variationPct: 11.1, returnPct: 11.1, positionsCount: 1, cashCents: 0, hasEstimates: false, hasNoQuote: false },
  };
  const evo = { granularity: 'month', short: false, points: [], returns: { last12mPct: 9.8, last12mAvailableFrom: null, totalPct: 14.6, since: '2024-07-10' }, assetClass: null, period: '12m' };
  const ret = P.headerBlock(p, 'all', evo, money, benchmarks()).rows.find((r: { id: string }) => r.id === 'return');
  assert.equal(ret.detail, '104% do CDI · +14,6% desde o início');
  const without = P.headerBlock(p, 'all', evo, money).rows.find((r: { id: string }) => r.id === 'return');
  assert.equal(without.detail, '+14,6% desde o início');
});
