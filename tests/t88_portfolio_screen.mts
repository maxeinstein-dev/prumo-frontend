import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L5 (specs/investimentos-carteira.md): the Carteira screen. Pure presentation of GET /investments/portfolio and
// /investments/portfolio/evolution. Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira] utils/portfolio.ts');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;

const figures = (over: Record<string, unknown> = {}) => ({
  valueCents: 0, costCents: 0, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 0,
  capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null, ...over,
});
const position = (over: Record<string, unknown> = {}) => ({
  id: 'p-fii', accountId: 'acc-1', accountName: 'Corretora Exemplo', kind: 'STOCK_EXCHANGE', assetClass: 'REAL_ESTATE_FUND',
  ticker: 'TEST11', name: 'Fundo Exemplo', indexer: null, rate: null, maturityDate: null, quantity: 60, avgPrice: 98.5,
  lastQuote: { price: 91, date: '2026-12-04' }, valueMark: 'MARKET', valueDate: '2026-12-04', estimated: false, noQuote: false,
  ...figures({ valueCents: 546000, costCents: 591000, profitCents: 30000, variationPct: -7.6, returnPct: 4.6 }),
  sharePct: 54.6, shareInClassPct: 100, ...over,
});
const cdb = position({
  id: 'p-cdb', kind: 'FIXED_INCOME', assetClass: 'FIXED_INCOME', ticker: null, name: 'CDB Exemplo', indexer: 'CDI', rate: 110,
  maturityDate: '2028-03-15', quantity: null, avgPrice: null, lastQuote: null, valueMark: 'ESTIMATED', estimated: true,
  ...figures({ valueCents: 454000, costCents: 400000, profitCents: 54000, variationPct: 13.5, returnPct: 13.5 }),
  sharePct: 45.4, shareInClassPct: 100,
});
const klass = (assetClass: string, positions: unknown[], over: Record<string, unknown> = {}) => ({
  assetClass, plannedPct: null, status: null, missingCents: 0, positionsCount: positions.length, sharePct: 0, positions, ...figures(), ...over,
});
const portfolio = (over: Record<string, unknown> = {}) => ({
  asOf: '2026-12-07',
  since: '2026-01-10',
  hasPlan: true,
  summary: {
    ...figures({ valueCents: 1000000, costCents: 991000, incomeCents: 30000, income12mCents: 25000, profitCents: 84000, capitalGainCents: 54000, variationPct: 0.9, returnPct: 8.5 }),
    positionsCount: 2, cashCents: 3820, hasEstimates: true, hasNoQuote: false,
  },
  groups: [
    {
      group: 'FIXED_INCOME', valueCents: 454000, sharePct: 45.4, plannedPct: 55,
      classes: [
        klass('TREASURY', [], { plannedPct: 20, status: 'BELOW', missingCents: 200000 }),
        klass('FIXED_INCOME', [cdb], { plannedPct: 35, status: 'ABOVE', sharePct: 45.4, ...figures({ valueCents: 454000, costCents: 400000, profitCents: 54000, variationPct: 13.5, returnPct: 13.5 }) }),
      ],
    },
    {
      group: 'VARIABLE_INCOME', valueCents: 546000, sharePct: 54.6, plannedPct: 45,
      classes: [
        klass('REAL_ESTATE_FUND', [position()], { plannedPct: 25, status: 'ABOVE', sharePct: 54.6, ...figures({ valueCents: 546000, costCents: 591000, incomeCents: 30000, income12mCents: 25000, profitCents: 30000, capitalGainCents: 0, variationPct: -7.6, returnPct: 4.6 }) }),
        klass('STOCK', [], { plannedPct: 20, status: 'BELOW', missingCents: 200000 }),
      ],
    },
  ],
  owners: [{ userId: 'u-ana', name: 'Ana', accountsCount: 1 }],
  ownerUserId: 'u-ana',
  ...over,
});
const evolution = (returns: Record<string, unknown> = {}) => ({
  granularity: 'month', short: false, points: [], assetClass: null, period: '12m',
  returns: { last12mPct: 9.8, last12mAvailableFrom: null, totalPct: 14.6, since: '2025-06-01', ...returns },
});

// ---- números e rótulos ------------------------------------------------------------------------------------

check('pctText: one decimal with a comma, a sign when asked, a dash for nothing', () => {
  assert.equal(P.pctText(12.3), '12,3%');
  assert.equal(P.pctText(12.3, { sign: true }), '+12,3%');
  assert.equal(P.pctText(-4.4, { sign: true }), '-4,4%');
  assert.equal(P.pctText(0, { sign: true }), '0,0%');
  assert.equal(P.pctText(null), '–');
});

check('the classes have the names the user chose; the plan is read as a plan', () => {
  assert.equal(P.CLASS_LABEL.FIXED_INCOME, 'CDB, LCA e LCI');
  assert.equal(P.CLASS_LABEL.REAL_ESTATE_FUND, 'FIIs');
  assert.equal(P.CLASS_LABEL.TREASURY, 'Tesouro Direto');
  assert.equal(P.statusText('BELOW'), 'abaixo do planejado');
  assert.equal(P.statusText('ABOVE'), 'acima do planejado');
  assert.equal(P.statusText('ON'), 'no planejado');
  assert.equal(P.statusText(null), null);
});

check('filterOptions: everything, then the four classes in the order of the screen; "other" only when there is one', () => {
  assert.deepEqual(P.filterOptions(portfolio()).map((o: { value: string }) => o.value), ['all', 'TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK']);
  const withOther = portfolio({ groups: [...portfolio().groups, { group: 'OTHER', valueCents: 0, sharePct: 0, plannedPct: null, classes: [klass('OTHER', [])] }] });
  assert.equal(P.filterOptions(withOther).at(-1).value, 'OTHER');
});

check('ownerOptions: no selector with one owner; with two, each person and everyone', () => {
  assert.equal(P.ownerOptions(portfolio()), null);
  const two = portfolio({ owners: [{ userId: 'u-ana', name: 'Ana', accountsCount: 1 }, { userId: 'u-bia', name: 'Bia', accountsCount: 1 }] });
  assert.deepEqual(P.ownerOptions(two), [
    { value: 'u-ana', label: 'Ana' },
    { value: 'u-bia', label: 'Bia' },
    { value: 'all', label: 'Todos' },
  ]);
});

// ---- quanto tenho ------------------------------------------------------------------------------------------

check('headerBlock (all): value, invested and variation, and the three lines of profit, income and return', () => {
  const v = P.headerBlock(portfolio(), 'all', evolution(), money);
  assert.equal(v.title, 'Quanto tenho');
  assert.equal(v.value, money(1000000));
  assert.equal(v.invested, money(991000));
  assert.deepEqual(v.variation, { text: '+0,9%', tone: 'up' });
  assert.deepEqual(v.rows.map((r: { id: string }) => r.id), ['profit', 'income', 'return']);
  const [profit, income, ret] = v.rows;
  assert.equal(profit.amount, `+${money(84000)}`);
  assert.equal(profit.detail, `Ganho de capital +${money(54000)} · Proventos ${money(30000)}`);
  assert.equal(income.title, 'Proventos em 12 meses');
  assert.equal(income.amount, money(25000));
  assert.equal(income.detail, `${money(30000)} desde o início`);
  assert.equal(ret.title, 'Rentabilidade em 12 meses');
  assert.equal(ret.amount, '+9,8%');
  assert.equal(ret.detail, '+14,6% desde o início');
  assert.equal(v.note, `Mais ${money(3820)} em dinheiro na corretora, fora da carteira. Renda fixa em valores brutos; inclui valores estimados.`);
});

check('headerBlock: 12 months not reached yet shows a dash and the day it shows, never a partial number', () => {
  const v = P.headerBlock(portfolio(), 'all', evolution({ last12mPct: null, last12mAvailableFrom: '2027-11-25', totalPct: 0.4, since: '2026-11-25' }), money);
  const ret = v.rows.find((r: { id: string }) => r.id === 'return');
  assert.equal(ret.amount, '–');
  assert.equal(ret.detail, 'disponível a partir de 25/11/2027 · +0,4% desde o início');
});

check('headerBlock: without a closed month there is no total yet, and it says so', () => {
  const v = P.headerBlock(portfolio(), 'all', evolution({ last12mPct: null, last12mAvailableFrom: '2027-12-02', totalPct: null }), money);
  assert.equal(v.rows.find((r: { id: string }) => r.id === 'return').detail, 'disponível a partir de 02/12/2027 · desde o início: depois do primeiro mês');
});

check('headerBlock: the return line waits for the evolution while it loads', () => {
  const v = P.headerBlock(portfolio(), 'all', null, money);
  assert.equal(v.rows.find((r: { id: string }) => r.id === 'return').amount, '…');
});

check('headerBlock (one class): its own figures and its share against the plan', () => {
  const v = P.headerBlock(portfolio(), 'REAL_ESTATE_FUND', evolution(), money);
  assert.equal(v.title, 'Quanto tenho em FIIs');
  assert.equal(v.value, money(546000));
  assert.equal(v.share, '54,6% da carteira · planejado 25%');
  assert.equal(v.rows[0].amount, `+${money(30000)}`);
  assert.equal(v.note, null);
});

check('headerBlock (a class with nothing): says it is empty and what was planned for it', () => {
  const v = P.headerBlock(portfolio(), 'STOCK', evolution({ last12mPct: null, totalPct: null }), money);
  assert.equal(v.empty, `Nenhum ativo de ações. Planejado: 20% da carteira (${money(200000)}).`);
  assert.equal(v.rows.length, 0);
});

check('headerBlock: without a plan nothing about the plan is said', () => {
  const p = portfolio({ hasPlan: false });
  assert.equal(P.headerBlock(p, 'REAL_ESTATE_FUND', evolution(), money).share, '54,6% da carteira');
  assert.equal(P.headerBlock(p, 'STOCK', evolution(), money).empty, 'Nenhum ativo de ações.');
});

// ---- onde está --------------------------------------------------------------------------------------------

check('whereBlock (all): the classes grouped in fixed and variable income, each with its bar, plan mark and status', () => {
  const v = P.whereBlock(portfolio(), 'all', money);
  assert.equal(v.mode, 'groups');
  assert.deepEqual(v.groups.map((g: { label: string; share: string }) => [g.label, g.share]), [
    ['Renda fixa', '45,4% / 55%'],
    ['Renda variável', '54,6% / 45%'],
  ]);
  const treasury = v.groups[0].classes[0];
  assert.deepEqual(
    [treasury.label, treasury.share, treasury.barPct, treasury.markPct, treasury.status, treasury.detail],
    ['Tesouro Direto', '0,0% / 20%', 0, 20, 'abaixo do planejado', `${money(0)} · faltam ${money(200000)}`],
  );
  const fii = v.groups[1].classes[0];
  assert.deepEqual([fii.share, fii.status, fii.detail], ['54,6% / 25%', 'acima do planejado', money(546000)]);
  assert.deepEqual(v.parts.map((p: { key: string; cents: number }) => [p.key, p.cents]), [
    ['TREASURY', 0], ['FIXED_INCOME', 454000], ['REAL_ESTATE_FUND', 546000], ['STOCK', 0],
  ]);
  assert.equal(v.center, '2 tipos');
});

check('whereBlock (all) without a plan: no mark, no status, only the share', () => {
  const v = P.whereBlock(portfolio({ hasPlan: false }), 'all', money);
  const fii = v.groups[1].classes[0];
  assert.deepEqual([fii.share, fii.markPct, fii.status], ['54,6%', null, null]);
  assert.equal(v.groups[0].share, '45,4%');
});

check('whereBlock (one class): each asset by its weight inside the class and in the portfolio', () => {
  const v = P.whereBlock(portfolio(), 'REAL_ESTATE_FUND', money);
  assert.equal(v.mode, 'positions');
  assert.deepEqual(v.positions.map((x: Record<string, unknown>) => [x.label, x.share, x.barPct, x.detail]), [
    ['TEST11', '100,0%', 100, `${money(546000)} · 54,6% da carteira`],
  ]);
  assert.equal(v.center, '1 ativo');
});

// ---- ativos -----------------------------------------------------------------------------------------------

check('assetsBlock: one group per class with positions, its header, and two lines per asset', () => {
  const v = P.assetsBlock(portfolio(), 'all', money);
  assert.deepEqual(v.map((g: { assetClass: string }) => g.assetClass), ['FIXED_INCOME', 'REAL_ESTATE_FUND']);
  const fii = v[1];
  assert.equal(fii.title, 'FIIs');
  assert.equal(fii.count, 1);
  assert.equal(fii.value, money(546000));
  assert.equal(fii.figures, 'Variação -7,6% · Rentab. +4,6%');
  assert.equal(fii.share, '54,6% / 25%');
  const line = fii.positions[0];
  assert.equal(line.title, 'TEST11');
  assert.equal(line.sub, `60 cotas · ${money(9100)}`);
  assert.equal(line.figures, 'Var. -7,6% · Rentab. +4,6%');
  assert.equal(line.value, money(546000));
  assert.equal(line.share, '54,6% da carteira');
  assert.equal(line.to, '/app/investments/acc-1/p-fii');
  const cdbLine = v[0].positions[0];
  assert.equal(cdbLine.title, 'CDB Exemplo');
  assert.equal(cdbLine.sub, '110% do CDI · vence em 15/03/2028');
  assert.equal(cdbLine.estimated, true);
});

check('assetsBlock (one class with nothing): an empty list, the screen says it', () => {
  assert.deepEqual(P.assetsBlock(portfolio(), 'STOCK', money), []);
});
