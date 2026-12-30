import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Graham e Gordon: the industry in full next to the ticker, the notice of repetition, what to look at first by the
// analysis type, the new indicators of the questions and the range of Gordon. Invented values only.
console.log('\n[carteira] ramo por extenso, tipo de análise e indicadores novos');

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = async (f: string): Promise<any> => { try { return await import(pathToFileURL(frontSrc(f)).href); } catch (e) { console.log(`       ${f}: ${(e as Error).message.split('\n')[0]}`); return {}; } };
const I = await load('utils/industry.ts');
const A = await load('utils/analysis.ts');
const P = await load('utils/portfolio.ts');
const L = await load('utils/locale.ts');
/* eslint-enable @typescript-eslint/no-explicit-any */
const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const inEnglish = (fn: () => void) => { L.setActiveLocale('en-US'); try { fn(); } finally { L.setActiveLocale('pt-BR'); } };

const base = {
  positionId: 'p1', assetClass: 'REAL_ESTATE_FUND', industry: { name: 'Logística', source: 'USER' }, sameIndustry: { held: 1, studied: 3 },
  type: { type: 'FII_PROPERTY', source: 'SUGGESTED' }, types: ['FII_PROPERTY', 'FII_CREDIT'],
  focus: [{ indicator: 'DY_MINUS_IPCA', value: 3.2, ref: '2026-10', missing: null }], profitFalling: null, gordon: null, premises: null, ownerUserId: 'u1',
};
const stock = { ...base, assetClass: 'STOCK', industry: { name: 'Bancos', source: 'B3' }, types: ['CYCLICAL', 'UTILITY', 'HOLDING', 'INSURER', 'BANK'] };

check('ramo por extenso: nome da B3 sem abreviação, nome digitado intacto, inglês, e "não informado"', () => {
  assert.equal(I.industryText('Logística'), 'Logística (galpões)');
  assert.equal(I.industryText('Energia Elétrica'), 'Energia elétrica');
  assert.equal(I.industryText('Serv.Méd.Hospit.,Análises e Diagnósticos'), 'Serviços médicos, hospitais e diagnósticos');
  assert.equal(I.industryText('Ramo Que Eu Escrevi'), 'Ramo Que Eu Escrevi');
  assert.equal(I.industryLabel({ industry: null }, 'STOCK'), 'Ramo não informado');
  assert.equal(I.industryLabel({}, 'STOCK'), null, 'an older server sends no industry: nothing is said');
  assert.equal(I.industryLabel({ industry: null }, 'CRYPTO'), null);
  inEnglish(() => {
    assert.equal(I.industryText('Bancos'), 'Banks');
    assert.equal(I.industryLabel({ industry: null }, 'STOCK'), 'Industry not set');
  });
});

check('ramo na carteira, na lista de estudo e em "Quanto comprar"', () => {
  const industry = { name: 'Logística', source: 'USER' };
  const study = P.studyListView({ ownerUserId: 'u1', accounts: [], assets: [{ positionId: 'p1', accountId: 'a', ticker: 'TEST11', name: 'TEST11', assetClass: 'REAL_ESTATE_FUND', rating: null, pending: 0, priceCents: null, quoteDate: null, industry }] }, money);
  assert.equal(study.rows[0].industry, 'Logística (galpões)');
  const buy = P.contributionView({ hasPlan: true, budgetCents: null, amountCents: 0, unplacedCents: 0, classes: [
    { assetClass: 'STOCK', plannedPct: 10, beforePct: 0, afterPct: 0, buyCents: 0, toChoose: false, byRating: true, roundingLeftoverCents: 0,
      assets: [{ positionId: 'p2', ticker: 'TEST3', name: 'x', rating: 5, priceCents: 100, quotas: 0, buyCents: 0, industry: null }] }] }, money);
  assert.equal(buy.rows[0].assets[0].industry, 'Ramo não informado');
});

check('aviso de repetição: conta os outros do mesmo ramo; só informa', () => {
  assert.equal(A.analysisView(base).repeat, 'Você já tem 1 e estuda 3 de Logística (galpões).');
  assert.equal(A.analysisView({ ...base, sameIndustry: { held: 2, studied: 0 } }).repeat, 'Você já tem 2 de Logística (galpões).');
  assert.equal(A.analysisView({ ...base, sameIndustry: { held: 0, studied: 1 } }).repeat, 'Você já estuda 1 de Logística (galpões).');
  assert.equal(A.analysisView({ ...base, sameIndustry: { held: 0, studied: 0 } }).repeat, null);
});

check('"Olhe primeiro": o indicador do tipo, o resultado, o motivo e o cuidado', () => {
  const v = A.analysisView(base);
  assert.equal(v.first.title, 'DY menos IPCA+');
  assert.deepEqual(v.first.results, ['DY 3,20 pontos acima do IPCA+ · informe de out/2026']);
  assert.ok(v.first.why.length > 20 && v.cautions.length === 1);
  const below = A.analysisView({ ...base, focus: [{ ...base.focus[0], value: -1.5 }] });
  assert.match(below.first.results[0], /^DY 1,50 pontos abaixo do IPCA\+/);
  const bank = A.analysisView({ ...stock, type: { type: 'BANK', source: 'SUGGESTED' }, focus: [
    { indicator: 'ROE_12M', value: 14, ref: '2026-09-30', missing: null }, { indicator: 'STOCK_PRICE_TO_BOOK', value: 1.5, ref: '2026-09-30', missing: null }],
    profitFalling: { year: 2025, periodEnd: '2026-09-30', changePct: -20 } }, money);
  assert.equal(bank.first.title, 'ROE com P/VP');
  assert.equal(bank.first.results.length, 2);
  assert.equal(bank.cautions[0], 'O lucro dos 12 meses até set/2026 está 20,0% menor que o de 2025.');
});

check('sem dado é dito, sem trocar de indicador; sem tipo, o app pede o tipo', () => {
  const holding = A.analysisView({ ...stock, type: { type: 'HOLDING', source: 'SUGGESTED' }, focus: [{ indicator: 'HOLDING_DISCOUNT', value: null, ref: null, missing: 'no_source' }] });
  assert.equal(holding.first.title, 'Desconto sobre as participações');
  assert.match(holding.first.results[0], /^Sem dado/);
  const late = A.analysisView({ ...base, focus: [{ indicator: 'DY_MINUS_IPCA', value: null, ref: '2026-10', missing: 'no_rate' }] });
  assert.match(late.first.results[0], /^Sem dado.*IPCA\+/);
  const none = A.analysisView({ ...stock, type: null, focus: [] });
  assert.equal(none.first, null);
  assert.ok(none.askType);
  assert.equal(none.types.length, 5);
});

check('nenhum texto diz barato, caro, compre ou venda; as siglas têm uma frase, nas duas línguas', () => {
  const all = () => [...stock.types, ...base.types].flatMap((type) => {
    const v = A.analysisView({ ...stock, type: { type, source: 'USER' }, focus: [] });
    return [v.first.title, v.first.why, ...v.cautions, v.type.label];
  }).concat(A.glossary('STOCK').map((g: { text: string }) => g.text), A.glossary('REAL_ESTATE_FUND').map((g: { text: string }) => g.text));
  const pt = all();
  assert.doesNotMatch(pt.join(' '), /barat|\bcar[oa]s?\b|\bcompre|\bvend[ae]\b/i);
  for (const term of ['P/L', 'P/VP', 'ROE', 'DY', 'EBIT', 'Graham', 'Gordon']) assert.ok([...A.glossary('STOCK'), ...A.glossary('REAL_ESTATE_FUND')].some((g: { term: string }) => g.term === term), term);
  inEnglish(() => {
    const en = all();
    assert.doesNotMatch(en.join(' '), /cheap|expensive|\bbuy\b|\bsell\b/i);
    en.forEach((s: string, i: number) => assert.ok(s !== pt[i] || s.length < 8, `not translated: ${s}`));
  });
});

check('perguntas: indicadores novos nas opções, com valor e motivo da falta', () => {
  const stocks = P.ruleIndicatorsFor('STOCK').map((o: { value: string }) => o.value);
  for (const i of ['PE_AVG_5Y', 'PRICE_TO_GRAHAM', 'STOCK_PRICE_TO_BOOK']) assert.ok(stocks.includes(i), i);
  assert.ok(P.ruleIndicatorsFor('REAL_ESTATE_FUND').some((o: { value: string }) => o.value === 'DY_MINUS_IPCA'));
  const note = (indicator: string, auto: object) => P.answerNote({ id: 'q', text: 't', yes: null, rule: { indicator, op: '<=', limit: 1 }, origin: 'AUTO', auto: { yes: true, value: null, ref: '2026-09-30', missing: null, ...auto } });
  assert.match(note('PRICE_TO_GRAHAM', { value: 0.85 }), /preço ÷ Graham 0,85/);
  assert.match(note('PE_AVG_5Y', { value: 9.1, ref: '2025-12-31' }), /DFP de 2025.*9,1/);
  assert.match(note('PE_AVG_5Y', { yes: false, basis: 'loss', ref: '2025-12-31' }), /prejuízo na média de 5 anos/);
  assert.match(note('PRICE_TO_GRAHAM', { yes: null, missing: 'not_applicable' }), /prejuízo ou patrimônio negativo/);
  assert.match(note('PE_AVG_5Y', { yes: null, missing: 'split' }), /ações desdobradas/);
  assert.match(note('DY_MINUS_IPCA', { yes: null, missing: 'no_rate', ref: '2026-10' }), /Tesouro/);
  assert.match(P.ruleText({ indicator: 'PRICE_TO_GRAHAM', op: '<=', limit: 1 }), /Graham ≤ 1$/);
});

check('pergunta que não vale para o tipo: não fica pendente, não conta e diz o motivo', () => {
  const v = P.ratingView({ positionId: 'p', assetClass: 'STOCK', typed: 7, rating: 7, yesCount: 0, questionsCount: 0, pending: 0, questions: [
    { id: 'q', text: 'Dívida?', yes: null, rule: { indicator: 'NET_DEBT_TO_EBIT_12M', op: '<=', limit: 3 }, origin: null, auto: { yes: null, value: null, ref: null, missing: 'not_for_type' } }] });
  assert.equal(v.questions[0].missing, false);
  assert.equal(v.questions[0].applies, false);
  assert.equal(v.questions[0].note, 'não se aplica a este tipo de ativo; não conta na nota');
  assert.equal(v.byAnswers, false);
});

check('Gordon: faixa com as premissas; sem premissas, só o caminho; conta que não serve é dita', () => {
  assert.equal(A.gordonView({ ...stock, type: null }, money), null, 'stocks have no source of dividends');
  assert.equal(A.gordonView(base, money).state, 'ask');
  assert.equal(A.gordonView({ ...base, premises: { riskPoints: 2, growthPct: 1 } }, money).state, 'none');
  const v = A.gordonView({ ...base, premises: { riskPoints: 2, growthPct: 1 }, gordon: { requiredPct: 9.4, riskPoints: 2, growthPct: 1, realRatePct: 7.4, ipcaPct: null, lowCents: 9000, highCents: 11000 } }, money);
  assert.equal(v.state, 'range');
  assert.equal(v.range, 'R$ 90,00 a R$ 110,00 por cota');
  assert.match(v.premises, /9,4%.*7,4%.*2.*1%/);
  const credit = A.gordonView({ ...base, type: { type: 'FII_CREDIT', source: 'USER' }, premises: { riskPoints: 2, growthPct: 0 }, gordon: { requiredPct: 14, riskPoints: 2, growthPct: 0, realRatePct: 7.4, ipcaPct: 4.6, lowCents: 9000, highCents: 11000 } }, money);
  assert.match(credit.premises, /4,6%/);
});

check('premissas digitadas: limites do servidor, vírgula e sinal', () => {
  assert.deepEqual(A.premisesBody('2,5', '-1'), { ok: true, body: { riskPoints: 2.5, growthPct: -1 } });
  assert.equal(A.premisesBody('', '1').ok, false);
  assert.equal(A.premisesBody('31', '1').ok, false);
  assert.equal(A.premisesBody('2', '21').ok, false);
});
