import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { check, frontSrc } from './harness.mts';

// P49 ticket 19 (erros por código): as recusas da casa e dos membros (casa compartilhada, convidar, papel, remover,
// transferir, sair, contas pessoais compartilhadas), dos convites (aceitar, recusar, cancelar), do cadastro local e do
// aparelho cujo dono saiu da casa chegam com código próprio e a tela mostra o texto do app. O limite de membros manda
// os números em `params`. O login local continua decidindo pelo status (a frase não revela mais do que já revelava), e
// o status de cada código do login no catálogo leva à mesma mensagem. Dados inventados.
console.log('\n[erros por código] casa, convites e login (P49 ticket 19)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/localSession.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const here = path.dirname(fileURLToPath(import.meta.url));
const catalog: { code: string; status: number; params: string[] }[] = JSON.parse(readFileSync(path.join(here, 'backend-error-codes.json'), 'utf8'));
const statusOf = (code: string): number => {
  const entry = catalog.find((c) => c.code === code);
  assert.ok(entry, `${code} fora da cópia do catálogo (tests/backend-error-codes.json)`);
  return entry.status;
};
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>, message = 'Qualquer frase do servidor') =>
  A.toApiError(status, { success: false, error: { code, message, ...(params ? { params } : {}) } });
const FALLBACK = 'Frase da tela';

const CODES = ['HOUSEHOLD_SHARED_LIMIT', 'HOUSEHOLD_ALREADY_MEMBER', 'HOUSEHOLD_INVITE_PENDING', 'HOUSEHOLD_OWNER_ROLE_FIXED',
  'HOUSEHOLD_ROLE_OWNER_BY_TRANSFER', 'HOUSEHOLD_MEMBER_SETTING_NOT_YOURS', 'HOUSEHOLD_PERSONAL_MISSING',
  'HOUSEHOLD_SHARED_ACCOUNTS_INVALID', 'HOUSEHOLD_OWNER_CANNOT_BE_REMOVED', 'HOUSEHOLD_ALREADY_OWNER', 'HOUSEHOLD_NOT_OWNER',
  'HOUSEHOLD_OWNER_CANNOT_LEAVE', 'INVITE_NOT_YOURS', 'INVITE_NOT_PENDING', 'INVITE_EXPIRED', 'AUTH_EMAIL_TAKEN', 'DEVICE_OWNER_LEFT'];

check('cada recusa da casa, dos convites, do cadastro e do aparelho tem o texto do app, em português e em inglês', () => {
  for (const code of CODES) {
    const status = statusOf(code);
    assert.equal(inPt(() => A.getErrorMessage(refusal(status, code), FALLBACK)), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => A.getErrorMessage(refusal(status, code), FALLBACK)), enUS[`err_${code}`], code);
    assert.ok(!/[áàâãéêíóôõúç]/i.test(enUS[`err_${code}`]), `${code}: inglês com acento`);
  }
});

check('limite de membros: os números vêm de params, não da frase em português do servidor (pt e en)', () => {
  const sentence = 'O limite é de 9 membros por household. Esta household já possui 9 membros ativos.';
  const pt = inPt(() => A.getErrorMessage(refusal(400, 'HOUSEHOLD_MEMBER_LIMIT', { max: 2, current: 2 }, sentence), FALLBACK));
  assert.equal(pt, 'Uma casa pode ter no máximo 2 membros, e esta já tem 2.');
  const en = inEn(() => A.getErrorMessage(refusal(400, 'HOUSEHOLD_MEMBER_LIMIT', { max: 2, current: 2 }, sentence), FALLBACK));
  assert.equal(en, 'A household can have at most 2 members, and this one already has 2.');
  assert.equal(statusOf('HOUSEHOLD_MEMBER_LIMIT'), 400);
  assert.deepEqual(catalog.find((c) => c.code === 'HOUSEHOLD_MEMBER_LIMIT')?.params, ['max', 'current']);
});

check('convite nos dois papéis: o texto de "não é seu" serve a quem enviou (cancelar) e a quem recebeu (aceitar, recusar)', () => {
  assert.match(ptBR.err_INVITE_NOT_YOURS, /quem enviou/);
  assert.match(ptBR.err_INVITE_NOT_YOURS, /quem recebeu/);
  assert.match(enUS.err_INVITE_NOT_YOURS, /sent it/);
  assert.match(enUS.err_INVITE_NOT_YOURS, /received it/);
});

check('login local: o status de cada código do catálogo leva à mesma mensagem de hoje (o nativo e a tela decidem por status)', () => {
  const expected: [string, string][] = [
    ['AUTH_EMAIL_TAKEN', 'email-taken'],
    ['REGISTRATION_DISABLED', 'registration-closed'],
    ['TOO_MANY_REQUESTS', 'rate-limited'],
    ['RATE_LIMIT_EXCEEDED', 'rate-limited'],
    ['UNAUTHORIZED', 'invalid-credentials'],
    ['VALIDATION_ERROR', 'invalid-input'],
  ];
  for (const [code, local] of expected) assert.equal(S.localAuthErrorCode(statusOf(code)), local, code);
});

check('cadastro com e-mail existente: o texto do código é o mesmo da tela de login (uma frase só, sem revelar mais)', () => {
  assert.equal(ptBR.err_AUTH_EMAIL_TAKEN, ptBR.localAuthEmailTaken);
  assert.equal(enUS.err_AUTH_EMAIL_TAKEN, enUS.localAuthEmailTaken);
  // a senha errada e o e-mail que não existe continuam numa frase só (401 UNAUTHORIZED, sem código próprio)
  assert.equal(S.localAuthErrorCode(401), 'invalid-credentials');
});

check('Onboarding e Ajustes mostram a falha por getErrorMessage com a frase da tela (nada montado à mão)', () => {
  const onboarding = readFileSync(frontSrc('components/OnboardingModal.tsx'), 'utf8');
  assert.doesNotMatch(onboarding, /instanceof Error\s*\?\s*\w+\.message/, 'OnboardingModal ainda monta a mensagem à mão');
  for (const key of ['errorSavingCountry', 'errorSavingName', 'errorCreatingAccount', 'errorCreatingRecurring', 'errorCreatingBudget', 'errorFinishingOnboarding']) {
    assert.match(onboarding, new RegExp(`getErrorMessage\\(\\w+, t\\.${key}\\)`), key);
  }
  const settings = readFileSync(frontSrc('pages/Settings.tsx'), 'utf8');
  assert.doesNotMatch(settings, /instanceof Error\s*\?\s*\w+\.message|error\?\.message \|\|/, 'Settings ainda monta a mensagem à mão');
  for (const key of ['settingsProfileError', 'settingsDeleteError', 'settingsResetError']) {
    assert.match(settings, new RegExp(`getErrorMessage\\(\\w+, hx\\('${key}'\\)\\)`), key);
  }
});
