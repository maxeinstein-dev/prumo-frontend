import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L18 (specs/investimentos-carteira-fase2.md section 8b): "equivale a CDB de X% do CDI" para comparar LCA/LCI
// isentas com o CDB, o valor no vencimento bruto e líquido no detalhe, e o comparador de ofertas numa folha aberta da
// "Nova posição" (sem tela própria). Os números vêm do servidor em centavos; a tela só mostra. Invented values only.
const P: any = await import(pathToFileURL(process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts')).href);
const C: any = await import(pathToFileURL(frontSrc('utils/fixedIncomeCompare.ts')).href);

console.log('\n[carteira L18] taxas da renda fixa');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;

const figures = {
  valueCents: 110000, costCents: 100000, contributedCents: 100000, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 10000,
  capitalGainCents: 10000, unrealizedCents: 10000, realizedCents: 0, variationPct: 10, returnPct: 10, estimatedTaxCents: 0, netValueCents: 110000, netProfitCents: 10000,
};
const position = (id: string, over: Record<string, unknown> = {}) => ({
  ...figures,
  id, accountId: 'acc', accountName: 'Corretora Exemplo', kind: 'FIXED_INCOME', assetClass: 'FIXED_INCOME', ticker: null,
  name: 'CDB Banco Azul', indexer: 'CDI', rate: 110, maturityDate: '2028-03-15', quantity: null, avgPrice: null,
  lastQuote: null, valueMark: 'ESTIMATED', valueDate: '2026-12-07', estimated: true, noQuote: false, sharePct: 33.3, shareInClassPct: 33.3,
  tax: { estimatedCents: 2000, ratePct: 20, days: 200, exempt: false, nextRate: null },
  rates: { equivalentCdiPct: 110, estimated: false, exempt: false, remainingDays: 464, irRatePct: 17.5, maturity: { date: '2028-03-15', grossCents: 131000, taxCents: 5425, netCents: 125575 } },
  ...over,
});
const lca = position('lca', {
  name: 'LCA Banco Verde', rate: 92, maturityDate: '2027-10-03',
  tax: { estimatedCents: 0, ratePct: 0, days: 200, exempt: true, nextRate: null },
  rates: { equivalentCdiPct: 115, estimated: false, exempt: true, remainingDays: 300, irRatePct: 20, maturity: { date: '2027-10-03', grossCents: 121500, taxCents: 0, netCents: 121500 } },
});
const ipca = position('ipca', {
  assetClass: 'TREASURY', name: 'Tesouro IPCA+ 2035', indexer: 'IPCA', rate: 6.2, maturityDate: '2035-05-15',
  rates: { equivalentCdiPct: 108.4, estimated: true, exempt: false, remainingDays: 3081, irRatePct: 15, maturity: { date: '2035-05-15', grossCents: 300000, taxCents: 28500, netCents: 271500 } },
});
const old = position('old', { rates: undefined });
const portfolio = {
  asOf: '2026-12-07', since: '2026-01-10', hasPlan: false, hasTaxTable: true,
  summary: { ...figures, positionsCount: 4, cashCents: 0, hasEstimates: true, hasNoQuote: false },
  groups: [{ group: 'FIXED_INCOME', valueCents: 440000, sharePct: 100, plannedPct: null, classes: [
    { ...figures, assetClass: 'TREASURY', plannedPct: null, status: null, missingCents: 0, positionsCount: 1, sharePct: 25, positions: [ipca] },
    { ...figures, assetClass: 'FIXED_INCOME', plannedPct: null, status: null, missingCents: 0, positionsCount: 3, sharePct: 75, positions: [position('cdb'), lca, old] },
  ] }],
  owners: [], ownerUserId: null, darf: [],
};

check('L18 rateEquivalence: "= CDB 115% do CDI" na isenta, "≈ 108,4% do CDI" no IPCA+, nada no CDB nem em resposta antiga', () => {
  assert.equal(P.rateEquivalence(lca), '= CDB 115% do CDI');
  assert.equal(P.rateEquivalence(ipca), '≈ 108,4% do CDI');
  assert.equal(P.rateEquivalence(position('cdb')), null);
  assert.equal(P.rateEquivalence(old), null);
  assert.equal(P.rateEquivalence(position('x', { rates: { ...lca.rates, equivalentCdiPct: null } })), null);
});

check('L18 a linha do título (celular e tabela) leva a equivalência', () => {
  const rows = P.assetsBlock(portfolio, 'all', money).flatMap((g: { positions: unknown[] }) => g.positions);
  const byId = Object.fromEntries(rows.map((r: { id: string }) => [r.id, r]));
  assert.equal(byId.lca.equivalence, '= CDB 115% do CDI');
  assert.equal(byId.ipca.equivalence, '≈ 108,4% do CDI');
  assert.equal(byId.cdb.equivalence, null);
  const table = P.assetsTable(portfolio, 'all', money).groups.flatMap((g: { rows: unknown[] }) => g.rows);
  assert.equal(table.find((r: { id: string }) => r.id === 'lca').equivalence, '= CDB 115% do CDI');
});

check('L18 positionRateRows: equivalência, IR do prazo que falta e o vencimento bruto, IR e líquido', () => {
  assert.deepEqual(P.positionRateRows(lca, money), {
    rows: [
      { label: 'Equivale a CDB de', value: '115% do CDI' },
      { label: 'IR de um CDB no prazo que falta (300 dias)', value: '20%' },
      { label: 'No vencimento (03/10/2027), bruto', value: money(121500) },
      { label: 'Líquido no vencimento (isenta)', value: money(121500) },
    ],
    note: 'Se o CDI e o IPCA ficarem como hoje. "Equivale a" é a taxa que um CDB tributado precisaria ter para render o mesmo líquido no mesmo prazo.',
  });
  const cdb = P.positionRateRows(position('cdb'), money);
  assert.deepEqual(cdb.rows, [
    { label: 'IR no prazo que falta (464 dias)', value: '17,5%' },
    { label: 'No vencimento (15/03/2028), bruto', value: money(131000) },
    { label: 'IR estimado no vencimento', value: money(-5425) },
    { label: 'Líquido no vencimento', value: money(125575) },
  ]);
  assert.deepEqual(P.positionRateRows(ipca, money).rows[0], { label: 'Equivale a', value: '≈ 108,4% do CDI (estimativa)' });
  assert.equal(P.positionRateRows(old, money), null);
  assert.equal(P.positionRateRows(position('s', { kind: 'STOCK_EXCHANGE', rates: null }), money), null);
});

check('L18 comparador: valida as ofertas e monta o pedido em reais (prazo em meses vira dias)', () => {
  const ok = C.offersBody([
    { product: 'CDB', indexer: 'CDI', rateText: '112', monthsText: '24', amountCents: 100000 },
    { product: 'LCI', indexer: 'CDI', rateText: '98,5', monthsText: '24', amountCents: 100000 },
  ]);
  assert.deepEqual(ok, { ok: true, body: { offers: [
    { product: 'CDB', indexer: 'CDI', rate: 112, days: 730, amount: 1000 },
    { product: 'LCI', indexer: 'CDI', rate: 98.5, days: 730, amount: 1000 },
  ] } });
  const bad = C.offersBody([
    { product: 'CDB', indexer: 'CDI', rateText: '', monthsText: '0', amountCents: 0 },
    { product: 'LCA', indexer: 'PREFIXED', rateText: '13,5', monthsText: '12', amountCents: 50000 },
  ]);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.errors, [{ rate: 'Informe a taxa', months: 'Prazo de 1 a 600 meses', amount: 'Informe o valor' }, {}]);
  assert.equal(C.offersBody([{ product: 'CDB', indexer: 'CDI', rateText: '100', monthsText: '12', amountCents: 100 }]).ok, false);
});

check('L18 comparador: líquido no vencimento lado a lado e qual rende mais, com o aviso de que é conta', () => {
  const view = C.comparisonView({
    available: true, bestIndex: 1, cdiDate: '2026-12-04', ipca12mPct: 4.1,
    offers: [
      { product: 'CDB', indexer: 'CDI', rate: 112, days: 730, amountCents: 100000, maturityDate: '2028-12-06', grossCents: 133000, taxCents: 4950, netCents: 128050, equivalentCdiPct: 112 },
      { product: 'LCI', indexer: 'CDI', rate: 98, days: 730, amountCents: 100000, maturityDate: '2028-12-06', grossCents: 128700, taxCents: 0, netCents: 128700, equivalentCdiPct: 115.3 },
    ],
  }, money);
  assert.deepEqual(view.rows[0], { title: 'CDB 112% do CDI · 2 anos', detail: `${money(100000)} → líquido no vencimento · IR ${money(4950)}`, value: money(128050), best: false });
  assert.deepEqual(view.rows[1], { title: 'LCI 98% do CDI · 2 anos', detail: `${money(100000)} → líquido no vencimento · isenta, equivale a CDB 115,3%`, value: money(128700), best: true });
  assert.equal(view.note, 'Conta, não recomendação: não considera risco do emissor nem liquidez. CDI de 04/12/2026 mantido até o vencimento.');
  assert.equal(C.comparisonView({ available: false, offers: [], bestIndex: null, cdiDate: null, ipca12mPct: null }, money).rows.length, 0);
  assert.equal(C.comparisonView({ available: false, offers: [], bestIndex: null, cdiDate: null, ipca12mPct: null }, money).note, 'Sem o CDI ou o IPCA guardados, não dá para comparar agora.');
  assert.equal(C.termText(365), '1 ano');
  assert.equal(C.termText(548), '18 meses');
  assert.equal(C.termText(10), '10 dias');
});

check('L18 o comparador abre da folha "Nova posição", numa folha (sem tela própria)', () => {
  const dialogs = readFileSync(frontSrc('components/investments/InvestmentDialogs.tsx'), 'utf8');
  assert.match(dialogs, /FixedIncomeCompareDialog/);
  const sheet = readFileSync(frontSrc('components/investments/FixedIncomeCompareDialog.tsx'), 'utf8');
  assert.match(sheet, /DialogShell/);
});
