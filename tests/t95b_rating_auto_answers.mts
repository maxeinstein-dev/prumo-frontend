import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L19 (specs/investimentos-carteira-fase2.md section 8d): the yes/no questions of the rating answered from public
// data. The user links a question to an indicator, a comparison and a limit; the answer says where it came from
// ("sim · informe de out/2026: PL R$ 1,3 bi"), and what has no exact data stays pending. Invented values only.
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L19] respostas automáticas das perguntas');

const auto = (o: Record<string, unknown>) => ({ yes: true, value: null, ref: '2026-10', missing: null, ...o });
const q = (o: Record<string, unknown>) => ({ id: 'q', text: 'Pergunta?', rule: null, yes: null, origin: null, auto: null, ...o });

check('the origin of an automatic answer: the answer, the informe and the value', () => {
  const note = (indicator: string, value: number, ref = '2026-10') =>
    P.answerNote(q({ rule: { indicator, op: '>', limit: 1 }, yes: true, origin: 'AUTO', auto: auto({ value, ref }) }));
  assert.equal(note('NET_WORTH', 1_300_000_000), 'sim · informe de out/2026: PL R$ 1,3 bi');
  assert.equal(note('NET_WORTH', 850_000_000), 'sim · informe de out/2026: PL R$ 850 mi');
  assert.equal(note('AVG_DAILY_LIQUIDITY', 1_520_000, '2026-11'), 'sim · B3, nov/2026: R$ 1,52 mi por dia');
  assert.equal(note('MONTHS_WITH_INCOME_12M', 12), 'sim · informe de out/2026: rendimento em 12 de 12 meses');
  assert.equal(note('PRICE_TO_BOOK', 0.9512), 'sim · informe de out/2026: P/VP 0,95');
  assert.equal(note('FUND_AGE_YEARS', 16.6), 'sim · informe de out/2026: 16,6 anos de funcionamento');
  assert.equal(note('HOLDERS', 523456), 'sim · informe de out/2026: 523.456 cotistas');
  assert.equal(note('EQUITY_RETURN_12M', -1.234), 'sim · informe de out/2026: rentabilidade patrimonial de -1,23% em 12 meses');
  assert.equal(note('TOP_PROPERTY_REVENUE', 40, '2026-09-30'), 'sim · informe trimestral de set/2026: maior imóvel com 40,0% da receita');
  // L19b
  assert.equal(note('ADMIN_FEE_12M', 0.8512), 'sim · informe de out/2026: despesa de administração de 0,85% do patrimônio em 12 meses');
  assert.equal(note('DY_MIN_OVER_AVG_12M', 91.234), 'sim · informe de out/2026: menor yield do período em 91,2% da média');
  // L20: DY sobre o preço (rendimento por cota dos informes ÷ cotação)
  assert.equal(note('DY_12M_ON_PRICE', 7.4321), 'sim · informe de out/2026: DY de 7,43% em 12 meses sobre a cotação');
});

check('concentração conforme o tipo: the note says which measure answered', () => {
  const rule = { indicator: 'CONCENTRATION_BY_TYPE', op: '<=', limit: 30 };
  const by = (basis: string, value: number) => P.answerNote(q({ rule, yes: true, origin: 'AUTO', auto: auto({ value, ref: '2026-09-30', basis }) }));
  assert.equal(by('asset_share', 12.34), 'sim · informe trimestral de set/2026: fundo sem imóveis, maior ativo com 12,3% dos ativos');
  assert.equal(by('property_revenue', 40), 'sim · informe trimestral de set/2026: fundo com imóveis, maior imóvel com 40,0% da receita');
  const blank = P.answerNote(q({ rule, auto: auto({ yes: null, ref: '2026-09-30', missing: 'not_filled', basis: 'property_revenue' }) }));
  assert.equal(blank, 'sem resposta · o fundo não preencheu esse dado (informe trimestral de set/2026)');
});

check('a rule without exact data stays pending and says why', () => {
  const pending = (missing: string, ref: string | null = '2026-10') =>
    P.answerNote(q({ rule: { indicator: 'HOLDERS', op: '>', limit: 1 }, auto: auto({ yes: null, ref, missing }) }));
  assert.equal(pending('not_filled'), 'sem resposta · o fundo não preencheu esse dado (informe de out/2026)');
  assert.equal(pending('no_data', null), 'sem resposta · sem dados públicos deste fundo');
  assert.equal(pending('missing_months'), 'sem resposta · faltam informes dos últimos 12 meses');
  assert.equal(pending('no_quote'), 'sem resposta · sem cotação do ativo');
  assert.equal(pending('split'), 'sem resposta · cotas desdobradas ou agrupadas no período: a conta não fecha exata');
});

check('a change by the user says it lasts until the next informe; a manual question has no note', () => {
  const changed = q({ rule: { indicator: 'HOLDERS', op: '>', limit: 20000 }, yes: true, origin: 'MANUAL', auto: auto({ yes: false, value: 12000 }) });
  assert.equal(P.answerNote(changed), 'você respondeu sim · os dados dizem não (informe de out/2026: 12.000 cotistas); vale até o próximo informe');
  assert.equal(P.answerNote(q({ yes: true, origin: 'MANUAL' })), null);
  // A user answer kept because the data is missing.
  assert.equal(P.answerNote(q({ rule: { indicator: 'HOLDERS', op: '>', limit: 1 }, yes: false, origin: 'MANUAL', auto: auto({ yes: null, ref: null, missing: 'no_data' }) })), 'você respondeu · sem dados públicos deste fundo');
});

check('ratingView: an automatic answer counts as answered, and the source says how many came from the data', () => {
  const v = P.ratingView({
    positionId: 'p', assetClass: 'REAL_ESTATE_FUND', typed: null, rating: 5, yesCount: 2, questionsCount: 4, pending: 1,
    questions: [
      q({ id: 'a', rule: { indicator: 'NET_WORTH', op: '>', limit: 1e9 }, yes: true, origin: 'AUTO', auto: auto({ value: 1.3e9 }) }),
      q({ id: 'b', rule: { indicator: 'PRICE_TO_BOOK', op: '<=', limit: 1.05 }, yes: true, origin: 'AUTO', auto: auto({ value: 0.95 }) }),
      q({ id: 'c' }),
      q({ id: 'd', yes: false, origin: 'MANUAL' }),
    ],
  });
  assert.equal(v.source, '2 de 4 "sim" nas suas perguntas (2 pelos dados públicos)');
  assert.deepEqual(v.questions.map((x: { auto: boolean; missing: boolean }) => [x.auto, x.missing]), [[true, false], [true, false], [false, true], [false, false]]);
  assert.equal(v.questions[0].note, 'sim · informe de out/2026: PL R$ 1,3 bi');
});

check('ruleText and the indicators the user can pick (only what the data answers exactly)', () => {
  assert.deepEqual(P.RULE_INDICATORS.map((i: { value: string }) => i.value), [
    'NET_WORTH', 'AVG_DAILY_LIQUIDITY', 'MONTHS_WITH_INCOME_12M', 'PRICE_TO_BOOK', 'FUND_AGE_YEARS', 'HOLDERS', 'EQUITY_RETURN_12M', 'TOP_PROPERTY_REVENUE',
    'ADMIN_FEE_12M', 'DY_MIN_OVER_AVG_12M', 'CONCENTRATION_BY_TYPE', 'DY_12M_ON_PRICE', 'DY_MINUS_IPCA', 'VACANCY',
  ]);
  assert.equal(P.ruleText({ indicator: 'NET_WORTH', op: '>', limit: 1_000_000_000 }), 'Patrimônio líquido (R$) > 1.000.000.000');
  assert.equal(P.ruleText({ indicator: 'PRICE_TO_BOOK', op: '<=', limit: 1.05 }), 'P/VP ≤ 1,05');
});

check('questionsBody: a line with a rule sends it (limit typed in Brazilian numbers); without one, as before', () => {
  const ok = P.questionsBody('REAL_ESTATE_FUND', [
    { id: 'q1', text: 'Patrimônio acima de R$ 1 bi?', rule: { indicator: 'NET_WORTH', op: '>', limit: '1.000.000.000' } },
    { text: 'P/VP até 1,05?', rule: { indicator: 'PRICE_TO_BOOK', op: '<=', limit: '1,05' } },
    { text: 'Taxa até 1%?' },
  ]);
  assert.deepEqual(ok, {
    ok: true,
    body: {
      assetClass: 'REAL_ESTATE_FUND',
      questions: [
        { id: 'q1', text: 'Patrimônio acima de R$ 1 bi?', rule: { indicator: 'NET_WORTH', op: '>', limit: 1_000_000_000 } },
        { text: 'P/VP até 1,05?', rule: { indicator: 'PRICE_TO_BOOK', op: '<=', limit: 1.05 } },
        { text: 'Taxa até 1%?' },
      ],
    },
  });
  const bad = P.questionsBody('REAL_ESTATE_FUND', [{ text: 'Cotistas?', rule: { indicator: 'HOLDERS', op: '>', limit: 'muitos' } }]);
  assert.deepEqual(bad, { ok: false, error: 'Escreva o limite da pergunta 1 em número.' });
});
