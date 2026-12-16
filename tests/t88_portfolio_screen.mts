import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

// ---- L9: a tabela de ativos do computador ----------------------------------------------------------------

check('assetsTable: the columns of item 7, no "Nota"; with a plan, % planejado and situação', () => {
  const v = P.assetsTable(portfolio(), 'all', money);
  assert.deepEqual(v.columns, ['Ativo', 'Quant.', 'Preço médio', 'Preço atual', 'Variação', 'Rentab.', 'Saldo', '% carteira', '% planejado', 'Situação']);
  assert.equal(v.hasPlan, true);
  const none = P.assetsTable(portfolio({ hasPlan: false }), 'all', money);
  assert.deepEqual(none.columns, ['Ativo', 'Quant.', 'Preço médio', 'Preço atual', 'Variação', 'Rentab.', 'Saldo', '% carteira']);
  assert.equal(none.hasPlan, false);
});

check('assetsTable: one header per class with its figures, the plan and the situation', () => {
  const v = P.assetsTable(portfolio(), 'all', money);
  // With a plan, a planned class with nothing in it still shows, so "abaixo do planejado" is seen (spec 4.7).
  assert.deepEqual(v.groups.map((g: { assetClass: string }) => g.assetClass), ['TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK']);
  const fii = v.groups[2];
  assert.equal(fii.title, 'FIIs');
  assert.equal(fii.count, 1);
  assert.deepEqual(fii.variation, { text: '-7,6%', tone: 'down' });
  assert.deepEqual(fii.ret, { text: '+4,6%', tone: 'up' });
  assert.equal(fii.value, money(546000));
  assert.equal(fii.share, '54,6%');
  assert.equal(fii.planned, '25%');
  assert.equal(fii.status, 'acima do planejado');
  assert.equal(fii.below, false);
  const tes = v.groups[0];
  assert.equal(tes.rows.length, 0);
  assert.equal(tes.share, '0,0%');
  assert.equal(tes.status, 'abaixo do planejado');
  assert.equal(tes.missing, `faltam ${money(200000)}`);
  assert.equal(fii.missing, null);
  assert.equal(tes.below, true);
});

check('assetsTable: a market asset has quantity, average and current price; fixed income has dashes', () => {
  const v = P.assetsTable(portfolio(), 'all', money);
  const fii = v.groups[2].rows[0];
  assert.equal(fii.title, 'TEST11');
  assert.equal(fii.sub, 'Fundo Exemplo');
  assert.equal(fii.quantity, '60');
  assert.equal(fii.avgPrice, money(9850));
  assert.equal(fii.price, money(9100));
  assert.deepEqual(fii.variation, { text: '-7,6%', tone: 'down' });
  assert.deepEqual(fii.ret, { text: '+4,6%', tone: 'up' });
  assert.equal(fii.value, money(546000));
  assert.equal(fii.share, '54,6%');
  assert.equal(fii.to, '/app/investments/acc-1/p-fii');
  const cdbRow = v.groups[1].rows[0];
  assert.equal(cdbRow.title, 'CDB Exemplo');
  assert.equal(cdbRow.sub, '110% do CDI · vence em 15/03/2028');
  assert.equal(cdbRow.quantity, '–');
  assert.equal(cdbRow.avgPrice, '–');
  assert.equal(cdbRow.price, '–');
  assert.equal(cdbRow.estimated, true);
});

check('assetsTable: no quote shows a dash for the price; Tesouro quantity has at most two decimals', () => {
  const noQuote = position({ id: 'p-x', ticker: 'XPTO11', lastQuote: null, noQuote: true });
  const tesouro = position({
    id: 'p-tes', kind: 'FIXED_INCOME', assetClass: 'TREASURY', ticker: null, name: 'Tesouro Exemplo 2030', indexer: 'IPCA', rate: 6,
    maturityDate: '2030-08-15', quantity: 1.23456, avgPrice: null, lastQuote: null,
  });
  const p = portfolio({ groups: [
    { group: 'FIXED_INCOME', valueCents: 0, sharePct: 0, plannedPct: null, classes: [klass('TREASURY', [tesouro])] },
    { group: 'VARIABLE_INCOME', valueCents: 0, sharePct: 0, plannedPct: null, classes: [klass('REAL_ESTATE_FUND', [noQuote])] },
  ] });
  const v = P.assetsTable(p, 'all', money);
  assert.equal(v.groups[0].rows[0].quantity, '1,23');
  assert.equal(v.groups[1].rows[0].price, '–');
  assert.equal(v.groups[1].rows[0].noQuote, true);
});

check('assetsTable: without a plan, empty classes are left out and the plan cells are empty', () => {
  const v = P.assetsTable(portfolio({ hasPlan: false }), 'all', money);
  assert.deepEqual(v.groups.map((g: { assetClass: string }) => g.assetClass), ['FIXED_INCOME', 'REAL_ESTATE_FUND']);
  assert.equal(v.groups[1].planned, null);
  assert.equal(v.groups[1].status, null);
});

check('assetsTable (one class): only that class', () => {
  const v = P.assetsTable(portfolio(), 'REAL_ESTATE_FUND', money);
  assert.deepEqual(v.groups.map((g: { assetClass: string }) => g.assetClass), ['REAL_ESTATE_FUND']);
});

// P47 #20: one column at every width ("Onde está" and "Evolução" as tabs, no two columns); the computer keeps the table to
// compare the assets side by side (asked on 15/12/2026), the phone keeps one line per asset
check('PortfolioView: one column, the table of the assets only from lg and the list of the phone below lg', () => {
  const src = readFileSync(frontSrc('components/investments/PortfolioView.tsx'), 'utf8');
  assert.doesNotMatch(src, /lg:grid-cols-/, 'two columns from lg');
  assert.match(src, /assetsTable\(/, 'the screen builds the table of the computer from assetsTable');
  assert.match(src, /<table/, 'a table for the assets');
  assert.match(src, /hidden overflow-x-auto lg:block/, 'the table is hidden on the phone');
  assert.match(src, /lg:hidden/, 'the phone list is hidden on the computer');
});

// ---- L6: evolução, plano e proventos ----------------------------------------------------------------------

const point = (date: string, applied: number, gain: number, over: Record<string, unknown> = {}) => ({
  date, appliedCents: applied, gainCents: gain, valueCents: applied + gain, empty: false, noQuote: false, estimated: false, ...over,
});

check('periodOptions: the six periods of the bars, 12 months first chosen', () => {
  assert.deepEqual(P.periodOptions().map((o: { value: string; label: string }) => [o.value, o.label]), [
    ['start', 'Início'], ['30d', '30 dias'], ['12m', '12 meses'], ['24m', '2 anos'], ['60m', '5 anos'], ['120m', '10 anos'],
  ]);
  assert.equal(P.DEFAULT_PERIOD, '12m');
});

check('pointLabel: a month as "dez/26", a day as "07/12"', () => {
  assert.equal(P.pointLabel('2026-12-31', 'month'), 'dez/26');
  assert.equal(P.pointLabel('2026-12-07', 'day'), '07/12');
});

check('evolutionScale: round steps that hold the highest bar and a gain below zero', () => {
  const s = P.evolutionScale([point('2026-10-31', 700000, 20000), point('2026-11-30', 760000, -30000)]);
  assert.deepEqual([s.bottom, s.top], [-200000, 800000]);
  assert.equal(s.step, 200000);
  assert.ok(s.ticks.includes(0));
});

check('evolutionScale: nothing but empty points still has an axis', () => {
  const s = P.evolutionScale([point('2026-10-31', 0, 0, { empty: true })]);
  assert.ok(s.top > 0);
  assert.equal(s.bottom, 0);
});

check('readout: the point chosen in words, the gain with its sign; an empty point says so', () => {
  const r = P.readout(point('2026-11-30', 760000, -30000), 'month', money);
  assert.deepEqual(r, { label: 'nov/26', applied: money(760000), gain: `${money(-30000)}`, gainTone: 'down', total: money(730000), empty: false });
  assert.equal(P.readout(point('2026-10-31', 0, 0, { empty: true }), 'month', money).empty, true);
});

check('evolutionNote: since when, and why a long period shows less', () => {
  const withBar = { ...evolution({ since: '2026-11-25' }), points: [point('2026-11-30', 100000, 0)] };
  assert.equal(P.evolutionNote(withBar), 'desde 25/11/2026');
  const short = { ...withBar, short: true };
  assert.equal(P.evolutionNote(short), 'A carteira começa em 25/11/2026: é o que há para mostrar.');
  assert.equal(P.evolutionNote({ ...evolution({ since: null }), points: [] }), null);
});

check('incomeNotice: one fund by name, several by count, nothing when all paid', () => {
  const w = (id: string, ticker: string, since: string) => ({ positionId: id, ticker, name: ticker, lastIncomeDate: since, since, days: 50 });
  assert.equal(P.incomeNotice(portfolio({ incomeWarnings: [] })), null);
  assert.equal(P.incomeNotice(portfolio({ incomeWarnings: [w('a', 'TEST11', '2026-10-20')] })), 'TEST11 sem provento lançado desde 20/10/2026. Confira na corretora.');
  assert.equal(
    P.incomeNotice(portfolio({ incomeWarnings: [w('a', 'TEST11', '2026-10-20'), w('b', 'MOCK11', '2026-09-15')] })),
    '2 fundos sem provento lançado desde 15/09/2026. Confira na corretora.',
  );
  assert.equal(P.incomeNotice(portfolio()), null); // an older answer without the field
});

check('planForm: the stored plan as text per class, grouped; nothing stored is all empty', () => {
  const f = P.planForm([{ assetClass: 'TREASURY', percent: 20 }, { assetClass: 'FIXED_INCOME', percent: 35.5 }]);
  // P43 L1: with a plan saved, the classes it left out read 0 (ETF, BDR and crypto start there).
  assert.deepEqual(f, { TREASURY: '20', FIXED_INCOME: '35,5', REAL_ESTATE_FUND: '0', STOCK: '0', ETF: '0', BDR: '0', CRYPTO: '0' });
  assert.deepEqual(P.planGroups().map((g: { label: string; classes: string[] }) => [g.label, g.classes]), [
    ['Renda fixa', ['TREASURY', 'FIXED_INCOME']],
    ['Renda variável', ['REAL_ESTATE_FUND', 'STOCK', 'ETF', 'BDR', 'CRYPTO']],
  ]);
});

check('planBody: the four shares adding up to 100 become the body; empty ones are zero', () => {
  const r = P.planBody({ TREASURY: '20', FIXED_INCOME: '35', REAL_ESTATE_FUND: '25', STOCK: '20' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.body, { targets: [
    { assetClass: 'TREASURY', percent: 20 }, { assetClass: 'FIXED_INCOME', percent: 35 },
    { assetClass: 'REAL_ESTATE_FUND', percent: 25 }, { assetClass: 'STOCK', percent: 20 },
    { assetClass: 'ETF', percent: 0 }, { assetClass: 'BDR', percent: 0 }, { assetClass: 'CRYPTO', percent: 0 },
  ] });
  assert.deepEqual(P.planBody({ TREASURY: '', FIXED_INCOME: '70', REAL_ESTATE_FUND: '30', STOCK: '' }).body.targets.map((t: { percent: number }) => t.percent), [0, 70, 30, 0, 0, 0, 0]);
  assert.deepEqual(P.planBody({ TREASURY: '33,33', FIXED_INCOME: '33,33', REAL_ESTATE_FUND: '33,34', STOCK: '' }).ok, true);
});

check('planBody: a sum other than 100 says how much it is; a bad number says which; all empty clears the plan', () => {
  assert.deepEqual(P.planBody({ TREASURY: '20', FIXED_INCOME: '35', REAL_ESTATE_FUND: '25', STOCK: '19' }), { ok: false, error: 'A soma é 99%; precisa dar 100%.' });
  assert.deepEqual(P.planBody({ TREASURY: 'vinte', FIXED_INCOME: '', REAL_ESTATE_FUND: '', STOCK: '' }), { ok: false, error: 'Tesouro Direto: use um número de 0 a 100.' });
  assert.deepEqual(P.planBody({ TREASURY: '120', FIXED_INCOME: '', REAL_ESTATE_FUND: '', STOCK: '' }), { ok: false, error: 'Tesouro Direto: use um número de 0 a 100.' });
  assert.deepEqual(P.planBody({ TREASURY: '', FIXED_INCOME: '', REAL_ESTATE_FUND: '', STOCK: '' }), { ok: true, body: { targets: [] } });
});

check('planTotal: the running sum shown while typing', () => {
  assert.equal(P.planTotal({ TREASURY: '20', FIXED_INCOME: '35,5', REAL_ESTATE_FUND: 'x', STOCK: '' }), '55,5%');
});

check('cotação antiga na lista (asOf do servidor menos 7 dias): selo no ativo de bolsa parado, nunca na renda fixa', () => {
  const old = position({ id: 'p-old', ticker: 'VELH11', lastQuote: { price: 90, date: '2026-11-29' }, valueDate: '2026-11-29' });
  const p = portfolio({ groups: [
    { group: 'FIXED_INCOME', valueCents: 0, sharePct: 0, plannedPct: null, classes: [klass('FIXED_INCOME', [cdb])] },
    { group: 'VARIABLE_INCOME', valueCents: 0, sharePct: 0, plannedPct: null, classes: [klass('REAL_ESTATE_FUND', [old, position()])] },
  ] });
  const block = P.assetsBlock(p, 'all', money);
  assert.deepEqual(block[1].positions.map((x: { staleQuote: boolean }) => x.staleQuote), [true, false]); // 29/11 tem 8 dias; 04/12 tem 3
  assert.equal(block[0].positions[0].staleQuote, false);
  const table = P.assetsTable(p, 'all', money);
  const rows = table.groups.flatMap((g: { rows: Array<{ title: string; staleQuote: boolean }> }) => g.rows);
  assert.equal(rows.find((r: { title: string }) => r.title === 'VELH11')!.staleQuote, true);
  assert.equal(rows.find((r: { title: string }) => r.title === 'TEST11')!.staleQuote, false);
});
