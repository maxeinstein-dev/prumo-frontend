import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 15 (erros por código): as recusas da Carteira (plano por tipo, perguntas e notas de FIIs e ações,
// "Registrar compras" e lista de estudo) chegam com código próprio e a tela mostra o texto do app pelo código, nunca a
// frase em inglês do servidor. As janelas da área passam a mostrar o motivo (getErrorMessage com a frase da tela).
// Tickers e valores inventados.
console.log('\n[erros por código] carteira: plano, notas e lista de estudo (P49 ticket 15)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const SENTENCE = 'SERVER_SENTENCE_NEVER_SHOWN';
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: SENTENCE, ...(params ? { params } : {}) } });
const FALLBACK = 'Frase da tela.';
const shown = (status: number, code: string, params?: Record<string, unknown>) => A.getErrorMessage(refusal(status, code, params), FALLBACK);

const AREA_CODES: Array<[number, string]> = [
  [400, 'ALLOCATION_SHARE_OUT_OF_RANGE'], [400, 'ALLOCATION_SHARE_TOO_MANY_DECIMALS'], [400, 'ALLOCATION_SUM_NOT_100'],
  [400, 'PORTFOLIO_OWNER_NOT_MEMBER'], [403, 'PORTFOLIO_OWNER_ONLY'], [400, 'RATING_QUESTIONS_TYPE_UNSUPPORTED'],
  [400, 'RATING_QUESTION_EMPTY'], [400, 'RATING_QUESTION_OTHER_TYPE'], [400, 'RATING_RULE_TYPE_UNSUPPORTED'],
  [400, 'RATING_RULE_INVALID'], [400, 'RATING_ASSET_CLASS_UNSUPPORTED'], [400, 'RATING_OUT_OF_RANGE'],
  [400, 'CONTRIBUTION_AMOUNT_INVALID'], [400, 'CONTRIBUTION_PURCHASE_AMOUNT_INVALID'], [400, 'CONTRIBUTION_PURCHASE_WHOLE_QUOTAS'],
  [400, 'CONTRIBUTION_PURCHASE_REPEATED'], [400, 'STUDY_TICKER_INVALID'], [400, 'STUDY_TYPE_UNSUPPORTED'],
  [400, 'STUDY_NEEDS_INVESTMENT_ACCOUNT'], [400, 'STUDY_CHOOSE_ACCOUNT'], [409, 'STUDY_ALREADY_IN_LIST'], [409, 'STUDY_ALREADY_HELD'],
  [400, 'STUDY_REMOVE_NOT_STUDY'],
];

check('cada recusa da área sem dado dá o texto do app pelo código, com uma frase qualquer do servidor (pt e en)', () => {
  for (const [status, code] of AREA_CODES) {
    assert.ok(typeof ptBR[`err_${code}`] === 'string' && typeof enUS[`err_${code}`] === 'string', `${code}: sem texto`);
    assert.equal(inPt(() => shown(status, code)), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => shown(status, code)), enUS[`err_${code}`], code);
  }
});

check('o tipo do plano vem de params, nas palavras do app', () => {
  const twice = inPt(() => shown(400, 'ALLOCATION_TYPE_REPEATED', { assetClass: 'STOCK' }));
  assert.match(twice, /Ações/);
  assert.ok(!/STOCK|[{}]/.test(twice), twice);
  const other = inPt(() => shown(400, 'ALLOCATION_TYPE_NOT_PLANNABLE', { assetClass: 'OTHER' }));
  assert.match(other, /Outros/);
  assert.match(inEn(() => shown(400, 'ALLOCATION_TYPE_REPEATED', { assetClass: 'ETF' })), /ETFs/);
});

check('os limites e a pergunta repetida vêm de params, sem marcador sobrando', () => {
  const cases: Array<[string, Record<string, unknown>, RegExp]> = [
    ['RATING_QUESTIONS_TOO_MANY', { max: 17 }, /\b17\b/],
    ['RATING_QUESTION_TOO_LONG', { max: 150 }, /\b150\b/],
    ['RATING_QUESTION_REPEATED', { question: 'Paga todo mês?' }, /Paga todo mês\?/],
    ['STUDY_NAME_TOO_LONG', { max: 90 }, /\b90\b/],
    ['STUDY_LIST_FULL', { max: 15 }, /\b15\b/],
  ];
  for (const [code, params, expected] of cases) {
    for (const text of [inPt(() => shown(400, code, params)), inEn(() => shown(400, code, params))]) {
      assert.match(text, expected, code);
      assert.ok(!/[{}]/.test(text) && !text.includes(SENTENCE), `${code}: ${text}`);
    }
  }
});

check('as janelas da Carteira mostram o motivo da recusa (getErrorMessage com a frase da tela)', () => {
  const windows: Array<[string, string]> = [
    ['components/investments/AllocationPlanDialog.tsx', 'invPlanSaveFail'],
    ['components/investments/RatingQuestionsDialog.tsx', 'invPlanSaveFail'],
    ['components/investments/PositionRating.tsx', 'invRatingSaveFail'],
    ['components/investments/RegisterContributionDialog.tsx', 'invRegSaveFail'],
    ['components/investments/StudyListDialog.tsx', 'invStudyRemoveFail'],
  ];
  for (const [file, phrase] of windows) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.ok(new RegExp(`getErrorMessage\\(\\w+, tx\\('${phrase}'\\)\\)`).test(src), `${file}: a falha não passa por getErrorMessage com ${phrase}`);
    assert.ok(!/catch \{/.test(src), `${file}: ainda há catch que joga fora o motivo`);
  }
});
