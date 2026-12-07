import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L13 (specs/investimentos-carteira-fase2.md section 4): Proventos mês a mês e o mapa de proventos em R$. Pure
// presentation of GET /investments/portfolio/income. Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed
// copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L13] proventos mês a mês e mapa');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;

const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const month = (m: string, payers: Array<[string, string, number]>) => ({
  month: m,
  totalCents: payers.reduce((s, p) => s + p[2], 0),
  payers: payers.map(([positionId, label, amountCents]) => ({ positionId, label, amountCents })),
});
const income = (over: Record<string, unknown> = {}) => ({
  period: '12m',
  short: false,
  since: '2025-11-14',
  assetClass: null,
  months: MONTHS.map((m) => (m === '2026-06' ? month(m, [['a', 'TEST11', 3800], ['b', 'MOCK11', 640]]) : m === '2026-12' ? month(m, [['a', 'TEST11', 4200], ['b', 'MOCK11', 680]]) : month(m, []))),
  last12m: { totalCents: 9320, averageCents: 777, best: { month: '2026-12', totalCents: 4880 } },
  map: {
    months: MONTHS,
    rows: [
      { positionId: 'a', label: 'TEST11', assetClass: 'REAL_ESTATE_FUND', totalCents: 8000, cells: MONTHS.map((m) => (m === '2026-06' ? 3800 : m === '2026-12' ? 4200 : null)) },
      { positionId: 'b', label: 'MOCK11', assetClass: 'REAL_ESTATE_FUND', totalCents: 1320, cells: MONTHS.map((m) => (m === '2026-06' ? 640 : m === '2026-12' ? 680 : null)) },
    ],
  },
  ...over,
});

check('L13 incomePeriodOptions: the periods of the Evolution that have months (no 30 days), 12 months first chosen', () => {
  assert.deepEqual(P.incomePeriodOptions().map((o: { value: string }) => o.value), ['start', '12m', '24m', '60m', '120m']);
  assert.equal(P.DEFAULT_PERIOD, '12m');
});

check('L13 headerBlock: the line "Proventos em 12 meses" opens the income sheet; the others do not', () => {
  const figures = { valueCents: 0, costCents: 0, contributedCents: 0, withdrawnCents: 0, incomeCents: 30000, income12mCents: 25000, profitCents: 0, capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null };
  const p = { asOf: '2026-12-07', since: '2026-01-10', hasPlan: false, summary: { ...figures, positionsCount: 1, cashCents: 0, hasEstimates: false, hasNoQuote: false }, groups: [], owners: [], ownerUserId: null };
  const rows = P.headerBlock(p, 'all', null, money).rows;
  assert.equal(rows.find((r: { id: string }) => r.id === 'income').opens, 'income');
  assert.equal(rows.find((r: { id: string }) => r.id === 'profit').opens, undefined);
});

check('L13 incomeBars: one bar per month, height against the largest month, the last month chosen at first', () => {
  const v = P.incomeBars(income(), null);
  assert.equal(v.bars.length, 12);
  assert.equal(v.bars[0].label, 'jan');
  assert.equal(v.bars[11].label, 'dez');
  assert.equal(v.bars[11].heightPct, 100);
  assert.equal(v.bars[5].heightPct, 91); // 4440 / 4880
  assert.equal(v.bars[2].heightPct, 0);
  assert.equal(v.chosen, 11);
  assert.equal(P.incomeBars(income(), 5).chosen, 5);
  assert.equal(P.incomeBars(income(), 40).chosen, 11); // a choice from a longer period falls back to the last month
});

check('L13 incomeReadout: the month touched, its total and who paid, largest first', () => {
  const r = P.incomeReadout(income(), 11, money);
  assert.equal(r.title, 'dez/26');
  assert.equal(r.total, money(4880));
  assert.deepEqual(r.payers, [{ label: 'TEST11', amount: money(4200) }, { label: 'MOCK11', amount: money(680) }]);
  assert.equal(r.empty, null);
  const none = P.incomeReadout(income(), 2, money);
  assert.equal(none.total, money(0));
  assert.deepEqual(none.payers, []);
  assert.equal(none.empty, 'Nenhum provento em mar/26.');
});

check('L13 incomeFooter: monthly average of the last 12 months and the month that paid most (numbers from the server)', () => {
  assert.equal(P.incomeFooter(income(), money), `Média dos últimos 12 meses: ${money(777)} · maior mês: dez/26`);
  assert.equal(P.incomeFooter(income({ last12m: { totalCents: 0, averageCents: 0, best: null } }), money), 'Nenhum provento nos últimos 12 meses.');
});

check('L13 incomeNote: a period longer than the history says from when the bars go', () => {
  assert.equal(P.incomeNote(income()), null);
  assert.equal(P.incomeNote(income({ short: true, period: '24m' })), 'Os proventos começam em jan/26: é o que há para mostrar.');
});

check('L13 incomeMap: the asset column, the last 12 months, the value in R$ (no symbol) and an empty cell where it did not pay', () => {
  const m = P.incomeMap(income(), money);
  assert.deepEqual(m.columns, ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']);
  assert.deepEqual(m.rows.map((r: { label: string }) => r.label), ['TEST11', 'MOCK11']);
  const [a, b] = m.rows;
  assert.equal(a.cells[11].text, '42,00');
  assert.equal(a.cells[11].pct, 100); // the largest cell of the map
  assert.equal(b.cells[11].text, '6,80');
  assert.equal(b.cells[11].pct, 16); // 680 / 4200
  assert.equal(a.cells[0].text, '');
  assert.equal(a.cells[0].pct, 0);
  assert.equal(a.cells[0].title, 'TEST11 não pagou em jan/26');
  assert.equal(a.cells[11].title, `TEST11 pagou ${money(4200)} em dez/26`);
});

check('L13 incomeMap: thousands keep the dot, so the cell reads as money', () => {
  const big = income({ map: { months: MONTHS, rows: [{ positionId: 'a', label: 'TEST11', assetClass: 'STOCK', totalCents: 123456, cells: MONTHS.map((m) => (m === '2026-12' ? 123456 : null)) }] } });
  assert.equal(P.incomeMap(big, money).rows[0].cells[11].text, '1.234,56');
});

check('L13 incomeMap: nothing paid in 12 months is an empty map, said in words', () => {
  const m = P.incomeMap(income({ map: { months: MONTHS, rows: [] } }), money);
  assert.deepEqual(m.rows, []);
  assert.equal(m.empty, 'Nenhum ativo pagou provento nos últimos 12 meses.');
});
