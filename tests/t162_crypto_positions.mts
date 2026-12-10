import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P43 L2: crypto positions (kind CRYPTO): the coin code, a quantity with up to 8 decimals shown without trailing zeros,
// the quote in reais with the "Cotação antiga" mark and "Informar cotação", and the screen offering Cripto. Invented values only.
console.log('\n[carteira] P43 L2: Cripto (moeda, quantidade com 8 casas, cotação)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/investments.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/portfolio.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const T: any = await import(pathToFileURL(frontSrc('utils/investmentsTexts.ts')).href);

const TODAY = '2026-12-10';
const base = { kind: 'CRYPTO', closedAt: null, valueMark: 'MARKET', estimated: false, noQuote: false, ratesCarried: false, ratesMissing: false, ticker: 'BTC' };
const fresh = { ...base, lastQuote: { price: 500000, date: '2026-12-09' } };
const old = { ...base, lastQuote: { price: 500000, date: '2026-11-20' } };

check('o cadastro de Cripto manda o código da moeda, a classe Cripto e a quantidade com 8 casas', () => {
  L.setActiveLocale('pt-BR');
  const form = { kind: 'CRYPTO', assetClass: 'CRYPTO', ticker: 'btc', name: '', savingsGoalId: '', indexer: 'CDI', rateText: '', maturityDate: '', openingDate: '2026-12-01', openingQuantityText: '0,00012345', openingPriceText: '500000', openingCents: null };
  const r = I.newPositionBody(form, TODAY);
  assert.equal(r.ok, true);
  assert.deepEqual(r.body, { kind: 'CRYPTO', assetClass: 'CRYPTO', ticker: 'BTC', name: 'BTC', opening: { date: '2026-12-01', quantity: 0.00012345, unitPrice: 500000 } });
  L.setActiveLocale('en-US');
  assert.equal(I.newPositionBody({ ...form, openingQuantityText: '0.00012345' }, TODAY).body.opening.quantity, 0.00012345);
  L.setActiveLocale('pt-BR');
});

check('o cadastro recusa a 9ª casa da quantidade e um código de moeda que não é letra e número', () => {
  const form = { kind: 'CRYPTO', assetClass: 'CRYPTO', ticker: 'BTC', name: '', savingsGoalId: '', indexer: 'CDI', rateText: '', maturityDate: '', openingDate: '2026-12-01', openingQuantityText: '0,000123456', openingPriceText: '500000', openingCents: null };
  assert.deepEqual(I.newPositionBody(form, TODAY).errors, { openingQuantity: 'quantity' });
  assert.deepEqual(I.newPositionBody({ ...form, openingQuantityText: '1', ticker: 'B.TC' }, TODAY).errors, { ticker: 'ticker' });
  assert.deepEqual(I.newPositionBody({ ...form, openingQuantityText: '1', ticker: 'B' }, TODAY).errors, { ticker: 'ticker' });
});

check('uma ação continua com 6 casas na quantidade', () => {
  const form = { kind: 'STOCK_EXCHANGE', assetClass: 'STOCK', ticker: 'TEST3', name: '', savingsGoalId: '', indexer: 'CDI', rateText: '', maturityDate: '', openingDate: '2026-12-01', openingQuantityText: '0,0000001', openingPriceText: '10', openingCents: null };
  assert.deepEqual(I.newPositionBody(form, TODAY).errors, { openingQuantity: 'quantity' });
});

check('compra e venda de Cripto aceitam a quantidade fracionária; provento não existe para a moeda', () => {
  L.setActiveLocale('pt-BR');
  const buy = I.movementBody('CRYPTO', { type: 'BUY', date: '2026-12-02', quantityText: '0,00012345', priceText: '', amountCents: 6173, notes: '' }, TODAY);
  assert.deepEqual(buy.body, { type: 'BUY', date: '2026-12-02', quantity: 0.00012345, amount: 61.73 });
  const sell = I.movementBody('CRYPTO', { type: 'SELL', date: '2026-12-03', quantityText: '0,00000001', priceText: '600000', amountCents: null, notes: '' }, TODAY);
  assert.deepEqual(sell.body, { type: 'SELL', date: '2026-12-03', quantity: 0.00000001, unitPrice: 600000 });
  assert.deepEqual(I.movementBody('CRYPTO', { type: 'BUY', date: '2026-12-02', quantityText: '0,000123456', priceText: '', amountCents: 6173, notes: '' }, TODAY).errors, { quantity: 'quantity' });
  assert.deepEqual(I.movementTypeOptions('CRYPTO').map((o: { value: string }) => o.value), ['BUY', 'SELL']);
  assert.equal(I.movementTypeLabel('CRYPTO', 'BUY'), 'Compra');
  assert.equal(I.movementTypeLabel('CRYPTO', 'SELL'), 'Venda');
});

check('a quantidade aparece sem zeros sobrando, com até 8 casas, nos dois idiomas', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(I.formatQuantity(0.00012345), '0,00012345');
  assert.equal(I.formatQuantity(0.5), '0,5');
  assert.equal(I.formatQuantity(11), '11');
  assert.equal(I.formatQuantity(1234.5), '1.234,5');
  assert.equal(I.formatQuantity(0.00000001), '0,00000001');
  L.setActiveLocale('en-US');
  assert.equal(I.formatQuantity(0.00012345), '0.00012345');
  L.setActiveLocale('pt-BR');
});

check('a carteira mostra "0,00012345 BTC · cotação" na linha da moeda e a quantidade inteira na tabela', () => {
  const figures = { valueCents: 6173, costCents: 6000, contributedCents: 0, withdrawnCents: 0, incomeCents: 0, income12mCents: 0, profitCents: 0, capitalGainCents: 0, unrealizedCents: 0, realizedCents: 0, variationPct: null, returnPct: null };
  const btc = { id: 'p-btc', accountId: 'acc-1', accountName: 'Corretora Exemplo', kind: 'CRYPTO', assetClass: 'CRYPTO', ticker: 'BTC', name: 'Bitcoin', indexer: null, rate: null, maturityDate: null, quantity: 0.00012345, avgPrice: 486000, lastQuote: { price: 500000, date: '2026-12-09' }, valueMark: 'MARKET', valueDate: '2026-12-09', estimated: false, noQuote: false, sharePct: 100, shareInClassPct: 100, ...figures };
  const cls = { assetClass: 'CRYPTO', plannedPct: 0, status: 'ABOVE', missingCents: 0, aboveCents: 6173, positionsCount: 1, sharePct: 100, positions: [btc], ...figures };
  const p = {
    asOf: TODAY, since: '2026-01-10', hasPlan: true,
    summary: { ...figures, positionsCount: 1, cashCents: 0, hasEstimates: false, hasNoQuote: false },
    groups: [{ group: 'VARIABLE_INCOME', valueCents: 6173, sharePct: 100, plannedPct: 0, classes: [cls] }],
    owners: [{ userId: 'u', name: 'Ana', accountsCount: 1 }], ownerUserId: 'u',
  };
  const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
  L.setActiveLocale('pt-BR');
  const block = P.assetsBlock(p, 'all', money);
  assert.equal(block[0].positions[0].sub, '0,00012345 BTC · R$ 500000,00');
  const row = P.assetsTable(p, 'all', money).groups[0].rows[0];
  assert.equal(row.quantity, '0,00012345');
  assert.equal(row.staleQuote, false);
});

check('a cotação antiga da moeda mostra o selo; a recente não; fixed income não é afetada', () => {
  assert.equal(I.quoteIsStale(old, TODAY), true);
  assert.deepEqual(I.positionMarks(old, TODAY), ['staleQuote']);
  assert.equal(I.quoteIsStale(fresh, TODAY), false);
  assert.deepEqual(I.positionMarks(fresh, TODAY), []);
  assert.deepEqual(I.valueDateInfo({ ...fresh, valueDate: '2026-12-09' }), { kind: 'quote', date: '2026-12-09' });
});

check('"Informar cotação" vale para a moeda: oferece, sugere sem cotação e avisa quando está antiga', () => {
  assert.equal(I.quoteAction(fresh, TODAY), 'offer');
  assert.equal(I.quoteAction(old, TODAY), 'stale');
  assert.equal(I.quoteAction({ ...base, noQuote: true, lastQuote: null }, TODAY), 'suggest');
  assert.equal(I.quoteAction({ ...fresh, closedAt: '2026-12-01' }, TODAY), null);
  L.setActiveLocale('pt-BR');
  assert.deepEqual(I.manualQuoteBody({ date: '2026-12-09', priceText: '498765,4321' }, TODAY).body, { date: '2026-12-09', close: 498765.4321 });
});

check('o cadastro oferece Cripto; a classe da moeda é só Cripto; sem nota e sem setor', () => {
  L.setActiveLocale('pt-BR');
  const pt = (key: string) => T.invText(null, key);
  const en = (key: string) => T.invText(JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')), key);
  assert.deepEqual(I.positionKindOptions(pt).map((o: { value: string }) => o.value), ['STOCK_EXCHANGE', 'FIXED_INCOME', 'CRYPTO']);
  assert.equal(I.positionKindOptions(pt).at(-1).label, 'Cripto');
  assert.equal(I.positionKindOptions(en).at(-1).label, 'Crypto');
  assert.deepEqual(I.assetClassOptions('CRYPTO').map((o: { value: string }) => o.value), ['CRYPTO']);
  assert.equal(I.positionHasRating({ kind: 'CRYPTO', effectiveAssetClass: 'CRYPTO' }), false);
  assert.equal(I.sectorOptions('CRYPTO').length, 0);
});

check('as telas tratam a moeda como posição com cotação: código da moeda no cadastro e nada de "ticker" da B3', () => {
  const dialogs = readFileSync(frontSrc('components/investments/InvestmentDialogs.tsx'), 'utf8');
  assert.ok(dialogs.includes('invCoinCode'), 'o campo da moeda tem texto próprio');
  assert.ok(dialogs.includes('positionKindOptions'), 'o seletor vem de positionKindOptions');
  assert.ok(dialogs.includes('invMovementPriceCrypto'), 'o preço da compra de moeda não é "por cota"');
  for (const file of ['PositionCard.tsx', 'PositionDetailView.tsx']) {
    assert.ok(readFileSync(frontSrc(`components/investments/${file}`), 'utf8').includes('hasQuote'), `${file} usa hasQuote em vez de comparar com STOCK_EXCHANGE`);
  }
});

check('os textos novos existem em português e em inglês', () => {
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  for (const key of ['invKindCrypto', 'invCoinCode', 'invCoinCodeHint', 'invErrCoinCode', 'invStaleQuoteHintCrypto', 'invQuoteIntroCrypto', 'invQuotePriceCrypto', 'invMovementPriceCrypto']) assert.equal(typeof en[key], 'string', `en-US: ${key}`);
});
