import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 10 (erros por código): as recusas de contas e saldo (criar e editar conta, transferir, saldo insuficiente,
// valor de mercado) chegam com código próprio e a tela mostra o texto do app. O dinheiro que vem em `params` (o saldo
// disponível, o reservado) aparece formatado pelo formatador do app ({available:money}), em português e em inglês. A
// janela de conta mostra a falha com getErrorMessage e a frase dela, nunca `err.message` à mão. Valores inventados.
console.log('\n[erros por código] contas e saldo (P49 ticket 10)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

check('saldo insuficiente mostra o disponível de params formatado como dinheiro (pt e en)', () => {
  const pt = inPt(() => refusal(400, 'ACCOUNT_INSUFFICIENT_BALANCE', { available: 1234.5 }));
  assert.equal(pt.specific, true);
  assert.ok(pt.message.includes('R$ 1.234,50'), pt.message);
  assert.ok(!/\{|\}|1234\.5\b/.test(pt.message), pt.message);
  const en = inEn(() => refusal(400, 'ACCOUNT_INSUFFICIENT_BALANCE', { available: 1234.5 }).message);
  assert.ok(en.includes('R$1,234.50'), en);
  assert.ok(!/[áàâãéêíóôõúç]/.test(en), en);
});

check('o reservado de params também sai formatado; dinheiro que não é número sai como veio', () => {
  assert.ok(inPt(() => refusal(400, 'ACCOUNT_INSUFFICIENT_ALLOCATED', { allocated: 4 }).message).includes('R$ 4,00'));
  assert.ok(inEn(() => refusal(400, 'ACCOUNT_INSUFFICIENT_ALLOCATED', { allocated: 4 }).message).includes('R$4.00'));
  assert.ok(inPt(() => refusal(400, 'ACCOUNT_INSUFFICIENT_BALANCE', { available: 'abc' }).message).includes('abc'));
});

check('cada recusa da área tem o texto do app, em português e em inglês', () => {
  const codes = ['ACCOUNT_HOUSEHOLD_REQUIRED', 'ACCOUNT_LINK_NOT_BANK', 'ACCOUNT_OWNER_ONLY_INVESTMENT', 'ACCOUNT_OWNER_NOT_MEMBER',
    'ACCOUNT_VALUATION_ONLY_INVESTMENT', 'ACCOUNT_UNAVAILABLE',
    'ACCOUNT_SOURCE_UNAVAILABLE', 'ACCOUNT_DESTINATION_UNAVAILABLE', 'ACCOUNT_CARD_UNAVAILABLE', 'ACCOUNT_NOT_CREDIT_CARD',
    'ACCOUNT_BALANCE_INCONSISTENT'];
  for (const code of codes) {
    assert.equal(inPt(() => refusal(400, code).message), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => refusal(400, code).message), enUS[`err_${code}`], code);
  }
});

check('a janela de conta mostra a falha por getErrorMessage com a frase dela (nunca err.message à mão)', () => {
  const src = readFileSync(frontSrc('components/AccountModal.tsx'), 'utf8');
  assert.doesNotMatch(src, /err instanceof Error \? err\.message/, 'AccountModal ainda monta a mensagem à mão');
  assert.match(src, /getErrorMessage\(err, t\.errorSavingAccount\)/);
});
