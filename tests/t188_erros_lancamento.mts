import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 04 (erros por código): as recusas de lançar, editar e apagar lançamento (estorno, parcelas, transferência,
// mês de referência, categoria que sumiu, lançamento alterado em outra tela) chegam com código próprio e a tela mostra
// o texto do app. O aviso de lançamento alterado em outro lugar continua decidido pelo status 409, mas passa a mostrar o
// texto do código quando o servidor manda um (TRANSACTION_CHANGED_ELSEWHERE, TRANSACTION_BUSY); o 409 genérico segue
// com a frase de sempre. As telas da área usam getErrorMessage com a frase delas, nunca `err.message` à mão.
// CONFLICT_MODULE aponta para uma cópia alterada do módulo (sabotagem). Todos os valores são inventados.
console.log('\n[erros por código] lançamento, parcelas e travas (P49 ticket 04)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let T: any = null;
try {
  T = await import(pathToFileURL(process.env.CONFLICT_MODULE || frontSrc('utils/transactionConflict.ts')).href);
} catch (e) {
  console.log(`       utils/transactionConflict.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

check('o 409 de lançamento alterado em outra tela mostra o texto do código (pt e en), não a frase genérica', () => {
  assert.ok(T && typeof T.updateFailureMessage === 'function', 'utils/transactionConflict.ts não exporta updateFailureMessage');
  const pt = inPt(() => T.updateFailureMessage(refusal(409, 'TRANSACTION_CHANGED_ELSEWHERE')));
  assert.equal(pt, ptBR.err_TRANSACTION_CHANGED_ELSEWHERE);
  const en = inEn(() => T.updateFailureMessage(refusal(409, 'TRANSACTION_CHANGED_ELSEWHERE')));
  assert.equal(en, enUS.err_TRANSACTION_CHANGED_ELSEWHERE);
  assert.equal(inPt(() => T.updateFailureMessage(refusal(409, 'TRANSACTION_BUSY'))), ptBR.err_TRANSACTION_BUSY);
});

check('o 409 genérico (sem código próprio) continua com a frase de conflito de sempre', () => {
  assert.ok(T && typeof T.conflictMessage === 'function', 'utils/transactionConflict.ts não exporta conflictMessage');
  assert.equal(inPt(() => T.updateFailureMessage(refusal(409, 'CONFLICT'))), T.CONFLICT_MESSAGE);
  assert.equal(inPt(() => T.conflictMessage(Object.assign(new Error('x'), { status: 409 }))), T.CONFLICT_MESSAGE);
  assert.equal(inPt(() => T.conflictMessage(refusal(409, 'TRANSACTION_CHANGED_ELSEWHERE'))), ptBR.err_TRANSACTION_CHANGED_ELSEWHERE);
});

check('uma recusa da área fora do 409 mostra o texto do código; código desconhecido, a frase da tela com o código', () => {
  assert.equal(inPt(() => T.updateFailureMessage(refusal(400, 'TRANSACTION_TYPE_CHANGE_NOT_ALLOWED'))), ptBR.err_TRANSACTION_TYPE_CHANGE_NOT_ALLOWED);
  assert.equal(inPt(() => T.updateFailureMessage(refusal(400, 'TRANSACTION_SOMETHING_NEW'))), 'Não foi possível atualizar a transação. (código TRANSACTION_SOMETHING_NEW)');
});

check('o mês de referência longe demais mostra o limite que veio em params', () => {
  const msg = inPt(() => refusal(400, 'TRANSACTION_COMPETENCE_OUT_OF_RANGE', { months: 24 }).message);
  assert.match(msg, /24 meses/);
  assert.ok(!msg.includes('{months}'), msg);
  assert.match(inEn(() => refusal(400, 'TRANSACTION_COMPETENCE_OUT_OF_RANGE', { months: 24 }).message), /24 months/);
});

// As telas da área não montam a mensagem da falha à mão: getErrorMessage(err, <frase da tela>) devolve o texto do código
// e, para código que o app ainda não conhece, a frase da tela com o código.
const AREA_FILES = ['components/TransactionModal.tsx', 'components/mobile/AddTransactionSheet.tsx', 'hooks/useInstallmentDelete.ts'];
check('as telas de lançamento usam getErrorMessage, sem `err instanceof Error ? err.message :` à mão', () => {
  const offenders = AREA_FILES.flatMap((file) => {
    const text = readFileSync(frontSrc(file), 'utf8');
    return [...text.matchAll(/instanceof Error[^\n]{0,40}\?\s*\w+\.message\s*:/g)].map((m) => `${file}: ${m[0]}`);
  });
  assert.deepEqual(offenders, []);
});
