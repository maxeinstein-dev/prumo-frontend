import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L21: the yes/no questions of stocks answered from public data (DFP and FCA of the CVM, COTAHIST of the B3). The
// dialog offers the indicators of the type of the question, and the answer says where it came from. Invented values only.
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L21] respostas automáticas das perguntas de ações');

const auto = (o: Record<string, unknown>) => ({ yes: true, value: null, ref: '2025', missing: null, ...o });
const q = (o: Record<string, unknown>) => ({ id: 'q', text: 'Pergunta?', rule: null, yes: null, origin: null, auto: null, ...o });
const note = (indicator: string, value: number | null, o: Record<string, unknown> = {}) =>
  P.answerNote(q({ rule: { indicator, op: '>', limit: 1 }, yes: true, origin: 'AUTO', auto: auto({ value, ...o }) }));

check('each type offers its own indicators', () => {
  assert.deepEqual(P.ruleIndicatorsFor('STOCK').map((i: { value: string }) => i.value), [
    'PROFIT_YEARS_5Y', 'ROE_12M', 'NET_DEBT_TO_EBIT_12M', 'DIVIDEND_YEARS_5Y', 'REVENUE_GROWTH_5Y', 'NET_MARGIN_12M', 'NOVO_MERCADO', 'STOCK_LIQUIDITY', 'LISTED_YEARS', 'PE_12M_WITH_PROFIT', 'PE_AVG_5Y', 'PRICE_TO_GRAHAM', 'STOCK_PRICE_TO_BOOK',
  ]);
  assert.equal(P.ruleIndicatorsFor('REAL_ESTATE_FUND')[0].value, 'NET_WORTH');
  assert.equal(P.ruleIndicatorsFor('REAL_ESTATE_FUND').some((i: { value: string }) => i.value === 'NET_MARGIN_12M'), false);
  assert.deepEqual(P.ruleIndicatorsFor('TREASURY'), []);
});

check('the origin of an automatic answer of stocks', () => {
  assert.equal(note('PROFIT_YEARS_5Y', 5), 'sim · DFP de 2025: lucro em 5 de 5 anos');
  // L21b: twelve months up to the latest quarter (ITR) or year (DFP).
  assert.equal(note('ROE_12M', 21.234, { ref: '2026-09-30' }), 'sim · 12 meses até set/2026: ROE de 21,2%');
  assert.equal(note('NET_DEBT_TO_EBIT_12M', 1.234, { ref: '2026-09-30' }), 'sim · 12 meses até set/2026: dívida líquida de 1,23 vez o EBIT');
  assert.equal(note('DIVIDEND_YEARS_5Y', 4), 'sim · DFP de 2025: dividendos ou JCP em 4 de 5 anos');
  assert.equal(note('REVENUE_GROWTH_5Y', 45.67), 'sim · DFP de 2025: receita 45,7% maior que a de 5 anos antes');
  assert.equal(note('REVENUE_GROWTH_5Y', -12.3), 'sim · DFP de 2025: receita 12,3% menor que a de 5 anos antes');
  assert.equal(note('NET_MARGIN_12M', 13.21, { ref: '2025-12-31' }), 'sim · 12 meses até dez/2025: margem líquida de 13,2%');
  assert.equal(note('NOVO_MERCADO', 1, { ref: '2026-01-01' }), 'sim · FCA de 2026: no Novo Mercado');
  assert.equal(note('NOVO_MERCADO', 0, { ref: '2026-01-01' }), 'sim · FCA de 2026: fora do Novo Mercado');
  assert.equal(note('STOCK_LIQUIDITY', 23_450_000, { ref: '2026-11' }), 'sim · B3, nov/2026: R$ 23,45 mi por dia');
  assert.equal(note('LISTED_YEARS', 12.34, { ref: '2026-01-01' }), 'sim · FCA de 2026: listada há 12,3 anos');
  assert.equal(note('PE_12M_WITH_PROFIT', 11.5, { ref: '2026-09-30' }), 'sim · 12 meses até set/2026: P/L 11,5');
  assert.equal(
    P.answerNote(q({ rule: { indicator: 'PE_12M_WITH_PROFIT', op: '<', limit: 15 }, yes: false, origin: 'AUTO', auto: auto({ yes: false, ref: '2026-09-30', basis: 'loss' }) })),
    'não · 12 meses até set/2026: prejuízo nos últimos 12 meses',
  );
});

check('why a question of stocks stays pending', () => {
  const pending = (missing: string, ref: string | null = '2025') =>
    P.answerNote(q({ rule: { indicator: 'NET_MARGIN_12M', op: '>', limit: 10 }, auto: auto({ yes: null, ref, missing }) }));
  assert.equal(pending('not_applicable'), 'sem resposta · a demonstração desta empresa não tem essa conta (modelo diferente, como o de bancos)');
  assert.equal(pending('missing_years'), 'sem resposta · faltam demonstrações dos últimos anos');
  assert.equal(pending('not_filled', '2026-09-30'), 'sem resposta · a empresa não preencheu esse dado (12 meses até set/2026)');
  assert.equal(pending('no_data', null), 'sem resposta · sem dados públicos desta empresa');
});

check('ruleText of stocks', () => {
  assert.equal(P.ruleText({ indicator: 'PE_12M_WITH_PROFIT', op: '<', limit: 15 }), 'P/L de 12 meses com lucro < 15');
});
