import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P43 L1: the classes ETF, BDR and crypto in the portfolio. Names in both languages, the plan by type with 0 as a
// choice (crypto starts at 0), "acima do planejado" with how much, no notes or sectors for the new classes, and the class
// of a position changeable between stock, ETF and BDR. Invented values only.
console.log('\n[carteira] P43 L1: ETF, BDR e Cripto');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/portfolio.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/investments.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const NEW = ['ETF', 'BDR', 'CRYPTO'];

const figures = () => ({
  valueCents: 0, costCents: 0, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 0,
  capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null,
});
const klass = (assetClass: string, over: Record<string, unknown> = {}) => ({
  assetClass, plannedPct: null, status: null, missingCents: 0, aboveCents: 0, positionsCount: 0, sharePct: 0, positions: [], ...figures(), ...over,
});
const etfPosition = {
  id: 'p-etf', accountId: 'acc-1', accountName: 'Corretora Exemplo', kind: 'STOCK_EXCHANGE', assetClass: 'ETF', ticker: 'TEST39', name: 'ETF Exemplo',
  indexer: null, rate: null, maturityDate: null, quantity: 30, avgPrice: 100, lastQuote: { price: 100, date: '2026-12-09' }, valueMark: 'MARKET',
  valueDate: '2026-12-09', estimated: false, noQuote: false, sharePct: 30, shareInClassPct: 100, ...figures(), valueCents: 300000,
};
const portfolio = (variable: unknown[]) => ({
  asOf: '2026-12-10', since: '2026-01-10', hasPlan: true,
  summary: { ...figures(), positionsCount: 1, cashCents: 0, hasEstimates: false, hasNoQuote: false },
  groups: [
    { group: 'FIXED_INCOME', valueCents: 0, sharePct: 0, plannedPct: 70, classes: [klass('TREASURY'), klass('FIXED_INCOME')] },
    { group: 'VARIABLE_INCOME', valueCents: 0, sharePct: 0, plannedPct: 30, classes: [klass('REAL_ESTATE_FUND'), klass('STOCK'), ...variable] },
  ],
  owners: [{ userId: 'u-ana', name: 'Ana', accountsCount: 1 }], ownerUserId: 'u-ana',
});

check('os nomes das classes novas, em português e em inglês', () => {
  L.setActiveLocale('pt-BR');
  assert.deepEqual(NEW.map((c) => P.CLASS_LABEL[c]), ['ETFs', 'BDRs', 'Cripto']);
  assert.deepEqual(NEW.map((c) => P.CLASS_CHIP[c]), ['ETFs', 'BDRs', 'Cripto']);
  L.setActiveLocale('en-US');
  assert.deepEqual(NEW.map((c) => P.CLASS_LABEL[c]), ['ETFs', 'BDRs', 'Crypto']);
  L.setActiveLocale('pt-BR');
});

check('as chaves novas existem nos dois idiomas e no português de reserva', () => {
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  for (const key of ['invClassEtf', 'invClassBdr', 'invClassCrypto', 'invAboveAmount', 'invAboveAmountSuffix']) {
    assert.equal(typeof en[key], 'string', `en-US: ${key}`);
    assert.equal(typeof pt[key], 'string', `pt-BR: ${key}`);
  }
});

check('o cadastro e a troca de classe de uma posição da bolsa oferecem ETF e BDR; Cripto fica para o L2', () => {
  const stock = I.assetClassOptions('STOCK_EXCHANGE').map((o: { value: string }) => o.value);
  assert.deepEqual(stock, ['REAL_ESTATE_FUND', 'STOCK', 'ETF', 'BDR', 'OTHER']);
  const fixed = I.assetClassOptions('FIXED_INCOME').map((o: { value: string }) => o.value);
  assert.ok(!fixed.some((v: string) => NEW.includes(v)));
});

check('filterOptions: o chip de uma classe nova só aparece quando a carteira a traz', () => {
  assert.deepEqual(P.filterOptions(portfolio([])).map((o: { value: string }) => o.value), ['all', 'TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK']);
  const withEtf = portfolio([klass('ETF', { positionsCount: 1 })]);
  assert.deepEqual(P.filterOptions(withEtf).map((o: { value: string }) => o.value), ['all', 'TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND', 'STOCK', 'ETF']);
});

check('plano por tipo: com plano salvo, as classes novas aparecem em 0; sem plano, vazias', () => {
  const saved = P.planForm([{ assetClass: 'FIXED_INCOME', percent: 70 }, { assetClass: 'STOCK', percent: 30 }]);
  assert.deepEqual(NEW.map((c) => saved[c]), ['0', '0', '0']);
  const none = P.planForm([]);
  assert.deepEqual(NEW.map((c) => none[c]), ['', '', '']);
  assert.deepEqual(P.planGroups().at(-1).classes, ['REAL_ESTATE_FUND', 'STOCK', 'ETF', 'BDR', 'CRYPTO']);
});

check('plano por tipo: Cripto em 0 salva com 0 e o total segue em 100', () => {
  const form = P.planForm([{ assetClass: 'FIXED_INCOME', percent: 70 }, { assetClass: 'STOCK', percent: 30 }]);
  const r = P.planBody(form);
  assert.equal(r.ok, true);
  assert.deepEqual(r.body.targets.find((t: { assetClass: string }) => t.assetClass === 'CRYPTO'), { assetClass: 'CRYPTO', percent: 0 });
  assert.equal(r.body.targets.length, 7);
  assert.equal(P.planTotal(form), '100%');
  // Cripto em 5 pede o ajuste dos outros: a soma deixa de ser 100.
  assert.equal(P.planBody({ ...form, CRYPTO: '5' }).ok, false);
});

check('classe a 0% com dinheiro: mostra quanto está acima do plano, sem aviso de abaixo', () => {
  const p = portfolio([klass('ETF', { plannedPct: 0, status: 'ABOVE', aboveCents: 300000, valueCents: 300000, sharePct: 30, positionsCount: 1, positions: [etfPosition] }), klass('CRYPTO', { plannedPct: 0, status: 'ON' })]);
  const where = P.whereBlock(p, 'all', money);
  const etf = where.groups.at(-1).classes.find((c: { assetClass: string }) => c.assetClass === 'ETF');
  assert.equal(etf.status, 'acima do planejado');
  assert.equal(etf.below, false);
  assert.equal(etf.detail, 'R$ 3000,00 · R$ 3000,00 acima do planejado');
  assert.equal(etf.share, '30,0% / 0%');
  const crypto = where.groups.at(-1).classes.find((c: { assetClass: string }) => c.assetClass === 'CRYPTO');
  assert.equal(crypto.below, false);
  assert.equal(crypto.detail, 'R$ 0,00');
  const table = P.assetsTable(p, 'all', money);
  const row = table.groups.find((g: { assetClass: string }) => g.assetClass === 'ETF');
  assert.equal(row.planned, '0%');
  assert.equal(row.above, 'R$ 3000,00 acima do planejado');
  assert.equal(row.below, false);
  assert.equal(row.missing, null);
});

check('uma classe acima do plano de sempre também diz quanto passou', () => {
  const p = portfolio([]);
  p.groups[0]!.classes[1] = klass('FIXED_INCOME', { plannedPct: 35, status: 'ABOVE', aboveCents: 120000, valueCents: 700000, sharePct: 70 });
  const where = P.whereBlock(p, 'all', money);
  assert.equal(where.groups[0].classes[1].detail, 'R$ 7000,00 · R$ 1200,00 acima do planejado');
});

check('sem nota e sem setor para as classes novas; ação e FII seguem com nota', () => {
  for (const c of NEW) {
    assert.equal(I.sectorOptions(c).length, 0, c);
    assert.equal(I.positionHasRating({ kind: 'STOCK_EXCHANGE', effectiveAssetClass: c }), false, c);
  }
  assert.equal(I.positionHasRating({ kind: 'STOCK_EXCHANGE', effectiveAssetClass: 'STOCK' }), true);
  assert.equal(I.positionHasRating({ kind: 'STOCK_EXCHANGE', effectiveAssetClass: 'REAL_ESTATE_FUND' }), true);
  assert.equal(I.positionHasRating({ kind: 'STOCK_EXCHANGE' }), true);
  assert.equal(I.positionHasRating({ kind: 'FIXED_INCOME', effectiveAssetClass: 'FIXED_INCOME' }), false);
});

await checkAsync('as cores da rosca e da planilha de proventos têm as classes novas', async () => {
  const donut: any = await import(pathToFileURL(frontSrc('components/investments/PortfolioDonut.tsx')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const c of NEW) assert.ok(donut.CLASS_FILL[c], c);
  const sheet = readFileSync(frontSrc('components/investments/PortfolioIncomeSheet.tsx'), 'utf8');
  for (const c of NEW) assert.ok(sheet.includes(`${c}:`), c);
});
