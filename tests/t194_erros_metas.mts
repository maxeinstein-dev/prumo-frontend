import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 12 (erros por código): as recusas de Metas (criar e editar meta e provisão, guardar o aporte do mês) chegam
// com código próprio e a tela mostra o texto do app. O máximo que ainda cabe na meta vem em `params.max` e aparece
// formatado como dinheiro ({max:money}); ninguém lê a frase em inglês do servidor (saíram contributionErrorKey e
// maxAllowedOf, que liam "Maximum allowed: N" por regex). Valores inventados.
console.log('\n[erros por código] metas (P49 ticket 12)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/savingsGoalsPlan.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = await import(pathToFileURL(frontSrc('utils/savingsGoalsTexts.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>, message = 'Qualquer frase do servidor') =>
  A.toApiError(status, { success: false, error: { code, message, ...(params ? { params } : {}) } });
const FALLBACK = 'Frase da tela';

check('aporte acima do que falta: o máximo vem de params.max, formatado como dinheiro, com qualquer frase (pt e en)', () => {
  const pt = inPt(() => A.getErrorMessage(refusal(400, 'GOAL_CONTRIBUTION_EXCEEDS_TARGET', { max: 23.75 }), FALLBACK));
  assert.equal(pt, 'O valor passa da meta. O máximo é R$ 23,75.');
  const en = inEn(() => A.getErrorMessage(refusal(400, 'GOAL_CONTRIBUTION_EXCEEDS_TARGET', { max: 23.75 }), FALLBACK));
  assert.ok(en.includes('R$23.75'), en);
  assert.ok(!/[áàâãéêíóôõúç{}]/.test(en), en);
  // a frase do servidor com outro número não muda nada: o número é o de params
  const other = inPt(() => A.getErrorMessage(refusal(400, 'GOAL_CONTRIBUTION_EXCEEDS_TARGET', { max: 23.75 }, 'Maximum allowed: 999'), FALLBACK));
  assert.ok(other.includes('R$ 23,75') && !other.includes('999'), other);
});

check('cada recusa de Metas tem o texto do app, em português e em inglês', () => {
  const codes = ['REQUEST_INCOMPLETE', 'GOAL_PROVISION_NEEDS_DUE_MONTH', 'GOAL_NO_ACCOUNT', 'GOAL_NEEDS_CONTRIBUTION_DAY',
    'GOAL_DUE_MONTH_ONLY_PROVISION', 'GOAL_CURRENT_OVER_TARGET', 'GOAL_HELD_IN_POSITIONS', 'GOAL_CONTRIBUTION_DATE_INVALID',
    'GOAL_CONTRIBUTION_DUPLICATE', 'GOAL_NOTHING_PLANNED'];
  for (const code of codes) {
    const status = code === 'GOAL_CONTRIBUTION_DUPLICATE' ? 409 : 400;
    assert.equal(inPt(() => A.getErrorMessage(refusal(status, code), FALLBACK)), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => A.getErrorMessage(refusal(status, code), FALLBACK)), enUS[`err_${code}`], code);
  }
});

check('o 409 do mês que já tem aporte continua sendo a pergunta (decidido pelo status)', () => {
  assert.equal(P.isDuplicateContribution(refusal(409, 'GOAL_CONTRIBUTION_DUPLICATE')), true);
  assert.equal(P.isDuplicateContribution(refusal(400, 'GOAL_NOTHING_PLANNED')), false);
});

check('ninguém lê a frase do servidor em Metas: saíram contributionErrorKey e maxAllowedOf', () => {
  assert.equal(P.contributionErrorKey, undefined, 'contributionErrorKey ainda existe');
  assert.equal(P.maxAllowedOf, undefined, 'maxAllowedOf ainda existe');
  for (const file of ['utils/savingsGoalsPlan.ts', 'components/goals/KeepNow.tsx', 'pages/SavingsGoals.tsx']) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.doesNotMatch(src, /serverMessage|Maximum allowed|\/exceed\/|\/nothing planned\//i, file);
  }
});

check('"Guardar agora" e o salvar da meta mostram a falha por getErrorMessage com a frase da tela', () => {
  const keep = readFileSync(frontSrc('components/goals/KeepNow.tsx'), 'utf8');
  assert.match(keep, /getErrorMessage\(err, tx\('goalsErrContribute'\)\)/);
  const page = readFileSync(frontSrc('pages/SavingsGoals.tsx'), 'utf8');
  assert.doesNotMatch(page, /err instanceof Error \? err\.message/, 'SavingsGoals ainda monta a mensagem à mão');
  assert.match(page, /getErrorMessage\(err, homeText\(t, 'savingsGoalsSaveError'\)\)/);
});

check('os textos que liam a frase foram movidos para err_ (não duplicados)', () => {
  for (const key of ['goalsErrNoAccount', 'goalsErrNothingPlanned']) {
    assert.equal(key in G.GOALS_TEXTS_PT, false, `${key} ainda em savingsGoalsTexts`);
    assert.equal(key in ptBR, false, `${key} ainda em pt-BR.json`);
    assert.equal(key in enUS, false, `${key} ainda em en-US.json`);
  }
  assert.equal(ptBR.err_GOAL_NOTHING_PLANNED, 'Nada planejado para este mês: informe o valor.');
});
