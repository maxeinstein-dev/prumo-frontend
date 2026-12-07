import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L15 (specs/investimentos-carteira-fase2.md section 6): o líquido de IR estimado ao lado do bruto, o IR de cada
// título, o "isento" visível (para conferir os títulos isentos) e o lembrete do DARF com "Gerar pagamento". Tudo vem do
// servidor em centavos; a tela só mostra. Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed copy.
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L15] líquido, IR estimado e DARF');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;

const figures = (over: Record<string, unknown> = {}) => ({
  valueCents: 0, costCents: 0, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 0,
  capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null,
  estimatedTaxCents: 0, netValueCents: 0, netProfitCents: 0, ...over,
});
const position = (id: string, over: Record<string, unknown> = {}) => ({
  ...figures({ valueCents: 110000, costCents: 100000, profitCents: 10000, capitalGainCents: 10000, estimatedTaxCents: 2000, netValueCents: 108000, netProfitCents: 8000 }),
  id, accountId: 'acc', accountName: 'Corretora Exemplo', kind: 'FIXED_INCOME', assetClass: 'FIXED_INCOME', ticker: null,
  name: 'CDB Banco Exemplo', indexer: 'CDI', rate: 110, maturityDate: '2028-03-15', quantity: null, avgPrice: null,
  lastQuote: null, valueMark: 'ANCHOR', valueDate: '2026-12-07', estimated: false, noQuote: false, sharePct: 50, shareInClassPct: 50,
  tax: { estimatedCents: 2000, ratePct: 20, days: 200, exempt: false, nextRate: { date: '2027-05-15', ratePct: 17.5 } },
  ...over,
});
const lca = position('lca', { name: 'LCA Banco Verde', estimatedTaxCents: 0, netValueCents: 110000, netProfitCents: 10000, tax: { estimatedCents: 0, ratePct: 0, days: 200, exempt: true, nextRate: null } });
const fund = position('fii', { kind: 'STOCK_EXCHANGE', assetClass: 'REAL_ESTATE_FUND', ticker: 'DEMO11', name: 'Fundo Demo', estimatedTaxCents: 0, netValueCents: 110000, tax: null });
const portfolio = (over: Record<string, unknown> = {}) => ({
  asOf: '2026-12-07',
  since: '2026-01-10',
  hasPlan: false,
  hasTaxTable: true,
  summary: { ...figures({ valueCents: 330000, costCents: 300000, profitCents: 30000, capitalGainCents: 30000, estimatedTaxCents: 2000, netValueCents: 328000, netProfitCents: 28000 }), positionsCount: 3, cashCents: 0, hasEstimates: false, hasNoQuote: false },
  groups: [
    { group: 'FIXED_INCOME', valueCents: 220000, sharePct: 66.7, plannedPct: null, classes: [{ ...figures({ valueCents: 220000, estimatedTaxCents: 2000, netValueCents: 218000 }), assetClass: 'FIXED_INCOME', plannedPct: null, status: null, missingCents: 0, positionsCount: 2, sharePct: 66.7, positions: [position('cdb'), lca] }] },
    { group: 'VARIABLE_INCOME', valueCents: 110000, sharePct: 33.3, plannedPct: null, classes: [{ ...figures({ valueCents: 110000, netValueCents: 110000 }), assetClass: 'REAL_ESTATE_FUND', plannedPct: null, status: null, missingCents: 0, positionsCount: 1, sharePct: 33.3, positions: [fund] }] },
  ],
  owners: [],
  ownerUserId: null,
  darf: [{ month: '2026-11', dueDate: '2026-12-30', amountCents: 2460, gainCents: 12300, tickers: ['DEMO11'] }],
  ...over,
});

check('L15 headerBlock: "Líquido de IR estimado" sob o valor bruto, e o lucro líquido na linha do lucro', () => {
  const h = P.headerBlock(portfolio(), 'all', null, money);
  assert.equal(h.value, money(330000));
  assert.equal(h.net, `Líquido de IR estimado: ${money(328000)}`);
  const profit = h.rows.find((r: { id: string }) => r.id === 'profit');
  assert.match(profit.detail, new RegExp(`· líquido ${money(28000).replace(/[$]/g, '\\$')}$`));
  // um tipo sem imposto não ganha a segunda linha
  assert.equal(P.headerBlock(portfolio(), 'REAL_ESTATE_FUND', null, money).net, null);
  // resposta antiga (sem tabela de IR) ou sem imposto: nada muda
  assert.equal(P.headerBlock(portfolio({ hasTaxTable: undefined }), 'all', null, money).net, null);
});

check('L15 assetsBlock e a tabela: "IR estimado R$ Y" no título tributado, "isento de IR" no isento, nada na bolsa', () => {
  const rows = P.assetsBlock(portfolio(), 'all', money).flatMap((g: { positions: unknown[] }) => g.positions);
  const byId = Object.fromEntries(rows.map((r: { id: string }) => [r.id, r]));
  assert.equal(byId.cdb.tax, `IR estimado ${money(2000)}`);
  assert.equal(byId.lca.tax, 'isento de IR');
  assert.equal(byId.fii.tax, null);
  const table = P.assetsTable(portfolio(), 'all', money).groups.flatMap((g: { rows: unknown[] }) => g.rows);
  assert.equal(table.find((r: { id: string }) => r.id === 'cdb').tax, `IR estimado ${money(2000)}`);
  assert.equal(table.find((r: { id: string }) => r.id === 'lca').tax, 'isento de IR');
});

check('L15 positionTaxRows: rendimento bruto, IR com alíquota e prazo, líquido e a próxima alíquota', () => {
  const rows = P.positionTaxRows(position('cdb'), money);
  assert.deepEqual(rows, [
    { label: 'Rendimento bruto', value: money(10000), tone: 'flat' },
    { label: 'IR estimado (20%, 200 dias)', value: money(-2000), tone: 'down' },
    { label: 'Líquido estimado', value: money(108000), tone: 'flat' },
    { label: 'Alíquota a partir de 15/05/2027', value: '17,5%', tone: 'flat' },
  ]);
  assert.deepEqual(P.positionTaxRows(lca, money), [{ label: 'IR', value: 'isento', tone: 'flat' }]);
  assert.equal(P.positionTaxRows(fund, money), null);
  // várias aplicações: sem alíquota única, sem prazo
  const many = position('m', { tax: { estimatedCents: 4625, ratePct: null, days: null, exempt: false, nextRate: null } });
  assert.equal(P.positionTaxRows(many, money)[1].label, 'IR estimado');
});

check('L15 darfNotices: "DARF estimado de R$ Z até <dia>", com o que vendeu, e o pagamento previsto pronto', () => {
  const [d] = P.darfNotices(portfolio(), money);
  assert.equal(d.text, `DARF estimado de ${money(2460)} até 30/12/2026 · venda de DEMO11 com ganho`);
  assert.deepEqual(d.payment, { type: 'EXPENSE', amount: 24.6, description: 'DARF estimado (vendas de nov/26: DEMO11)', date: '2026-12-30', paid: false });
  assert.deepEqual(P.darfNotices(portfolio({ darf: undefined }), money), []);
  const two = P.darfNotices(portfolio({ darf: [{ month: '2026-12', dueDate: '2027-01-29', amountCents: 16000, gainCents: 105000, tickers: ['DEMO11', 'OUTR11', 'DEMO3'] }] }), money);
  assert.equal(two[0].text, `DARF estimado de ${money(16000)} até 29/01/2027 · vendas de DEMO11, OUTR11 e DEMO3 com ganho`);
});

check('L15 darfCategory: a categoria de impostos do usuário, se houver; senão "Outras despesas"', () => {
  const cats = [
    { id: 'a1', name: 'Mercado', type: 'EXPENSE', isSystem: false },
    { id: 'b2', name: 'Impostos e taxas', type: 'EXPENSE', isSystem: false },
    { id: 'c3', name: 'Imposto devolvido', type: 'INCOME', isSystem: false },
  ];
  assert.equal(P.darfCategory(cats), 'CUSTOM:b2');
  assert.equal(P.darfCategory([{ id: 't', name: 'Tributos', type: 'EXPENSE', isSystem: false }]), 'CUSTOM:t');
  assert.equal(P.darfCategory([cats[0]]), 'OTHER_EXPENSES');
  assert.equal(P.darfCategory(undefined), 'OTHER_EXPENSES');
});
