import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P49 ticket 17 (erros por código): as recusas da importação da fatura do cartão por OFX (pré-visualizar, confirmar), da
// revisão da fatura e da importação de extrato por OFX ou CSV chegam com código próprio e a tela mostra o texto do app, em
// português e em inglês. O que vai em `params` (quantidade de lançamentos, limite, nome da pessoa, descrição e o motivo de
// o valor não poder mudar) aparece com as palavras do app. Os diálogos de importação deixam de ter um getErrorMessage
// próprio (que mostrava a frase genérica com o código em vez da frase da tela). Valores inventados.
console.log('\n[erros por código] importação: fatura OFX e extrato (P49 ticket 17)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const IS: any = await import(pathToFileURL(frontSrc('utils/importStatement.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Q: any = await import(pathToFileURL(frontSrc('utils/importQueue.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/cardOfxReview.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

const AREA: Array<[code: string, status: number, params?: Record<string, unknown>]> = [
  ['IMPORT_FILE_MISSING', 400], ['IMPORT_FILE_NOT_OFX', 400], ['IMPORT_FILE_TYPE_UNSUPPORTED', 400], ['IMPORT_FILE_EMPTY', 400],
  ['IMPORT_FILE_NOT_CARD_OFX', 400], ['IMPORT_FILE_IS_CARD_INVOICE', 400], ['IMPORT_FILE_MIXED_OFX', 400], ['IMPORT_ALREADY_RUNNING', 409],
  ['IMPORT_CSV_MAPPING_INVALID', 400], ['IMPORT_CSV_COLUMNS_REPEATED', 400], ['IMPORT_CSV_HEADER_MISSING', 400],
  ['CARD_OFX_TOO_MANY_LINES', 400, { count: 1234, max: 1000 }], ['CARD_OFX_PREVIEW_STALE', 400], ['CARD_OFX_SELECTION_INVALID', 400],
  ['CARD_OFX_OTHER_PERSON_KIND', 400], ['CARD_OFX_PERSON_INACTIVE', 400, { name: 'Pessoa Teste' }], ['CARD_OFX_PAYMENT_ACCOUNT_REQUIRED', 400],
  ['CARD_OFX_AMOUNT_UPDATE_BLOCKED', 400, { description: 'Loja Inventada', block: 'split' }],
  ['CARD_OFX_REVIEW_TOO_MANY', 400, { max: 200 }], ['CARD_OFX_REVIEW_ACTION_REPEATED', 400], ['CARD_OFX_REVIEW_MOVE_NEEDS_ACCOUNT', 400],
  ['CARD_OFX_REVIEW_MOVE_TO_CARD', 400],
];

check('cada recusa da importação tem o texto do app, em português e em inglês, nunca a frase do servidor', () => {
  for (const [code, status, params] of AREA) {
    const pt = inPt(() => refusal(status, code, params));
    assert.equal(pt.specific, true, `${code} sem texto próprio`);
    assert.ok(typeof ptBR[`err_${code}`] === 'string' && typeof enUS[`err_${code}`] === 'string', `${code} sem texto no pt-BR.json ou no en-US.json`);
    assert.doesNotMatch(pt.message, /SERVER_SENTENCE|\{|\}/, code);
    const en = inEn(() => refusal(status, code, params).message);
    assert.doesNotMatch(en, /SERVER_SENTENCE|\{|\}|[áàâãéêíóôõúç]/, `${code}: ${en}`);
  }
});

check('o dado de params aparece: quantidade e limite da fatura, nome da pessoa, descrição e o motivo nas palavras do app', () => {
  assert.match(inPt(() => refusal(400, 'CARD_OFX_TOO_MANY_LINES', { count: 1234, max: 1000 }).message), /1234.*1000/);
  assert.match(inEn(() => refusal(400, 'CARD_OFX_TOO_MANY_LINES', { count: 1234, max: 1000 }).message), /1234.*1000/);
  assert.match(inPt(() => refusal(400, 'CARD_OFX_PERSON_INACTIVE', { name: 'Pessoa Teste' }).message), /Pessoa Teste/);
  assert.match(inPt(() => refusal(400, 'CARD_OFX_REVIEW_TOO_MANY', { max: 200 }).message), /200/);
  const blocks: Record<string, [RegExp, RegExp]> = {
    split: [/dividid/, /split/], installment: [/parcela/, /installment/], recurrence: [/recorr[eê]ncia/, /recurrence/],
  };
  for (const [block, [pt, en]] of Object.entries(blocks)) {
    const p = inPt(() => refusal(400, 'CARD_OFX_AMOUNT_UPDATE_BLOCKED', { description: 'Loja Inventada', block }).message);
    assert.match(p, /"Loja Inventada"/, p);
    assert.match(p, pt, p);
    assert.doesNotMatch(p, new RegExp(`\\b${block}\\b`), `o valor cru de params aparece: ${p}`);
    const e = inEn(() => refusal(400, 'CARD_OFX_AMOUNT_UPDATE_BLOCKED', { description: 'Loja Inventada', block }).message);
    assert.match(e, en, e);
    assert.doesNotMatch(e, /[áàâãéêíóôõúç]/, e);
  }
});

check('confirmar o extrato: 409 continua "importação em andamento" (texto movido para err_IMPORT_ALREADY_RUNNING), o resto pelo código', () => {
  const busy = inPt(() => IS.confirmFailureMessage(refusal(409, 'IMPORT_ALREADY_RUNNING')));
  assert.equal(busy, ptBR.err_IMPORT_ALREADY_RUNNING);
  assert.equal(IS.IMPORT_BUSY_MESSAGE, ptBR.err_IMPORT_ALREADY_RUNNING);
  assert.equal(ptBR.impStatementBusy, undefined, 'o texto foi movido, não duplicado');
  assert.equal(inPt(() => IS.confirmFailureMessage(refusal(400, 'IMPORT_FILE_EMPTY'))), ptBR.err_IMPORT_FILE_EMPTY);
  // a code the app does not know yet: the screen's sentence with the code (not the generic sentence)
  assert.equal(inPt(() => IS.confirmFailureMessage(refusal(400, 'IMPORT_SOMETHING_NEW'))), 'Não foi possível confirmar a importação. (código IMPORT_SOMETHING_NEW)');
});

await checkAsync('fila de arquivos: um arquivo recusado guarda o motivo dele (texto do app) e a fila para nele, como hoje', async () => {
  const state = Q.createQueue(['extrato-1.ofx', 'extrato-2.ofx']);
  const run = await Q.applyDefaultsToRemaining(state, async () => { throw refusal(400, 'IMPORT_FILE_IS_CARD_INVOICE'); });
  assert.equal(run.stop?.name, 'extrato-1.ofx');
  assert.equal(inPt(() => run.stop?.reason), ptBR.err_IMPORT_FILE_IS_CARD_INVOICE);
  const unknown = await Q.applyDefaultsToRemaining(state, async () => { throw refusal(400, 'IMPORT_SOMETHING_NEW'); });
  assert.match(unknown.stop?.reason ?? '', /\(código IMPORT_SOMETHING_NEW\)$/);
});

check('revisão da fatura: a recusa (4xx) diz que nada foi aplicado, com o texto do código', () => {
  const message = inPt(() => R.reviewFailureMessage(A.getErrorMessage(refusal(400, 'CARD_OFX_REVIEW_MOVE_TO_CARD'), 'Padrão'), 400));
  assert.ok(message.includes(ptBR.err_CARD_OFX_REVIEW_MOVE_TO_CARD.replace(/\.$/, '')), message);
});

check('os diálogos de importação usam o getErrorMessage do app (sem cópia local que lê err.message)', () => {
  for (const file of ['components/ImportCardOfxDialog.tsx', 'components/ImportTransactionsDialog.tsx']) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.doesNotMatch(src, /const getErrorMessage\s*=/, `${file} ainda define um getErrorMessage próprio`);
    assert.match(src, /getErrorMessage/, file);
  }
  const queue = readFileSync(frontSrc('utils/importQueue.ts'), 'utf8');
  assert.doesNotMatch(queue, /err instanceof Error && err\.message \? err\.message/, 'importQueue.ts ainda lê err.message à mão');
});
