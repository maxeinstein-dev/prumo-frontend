import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P49 ticket 05 (erros por código): as recusas da Caixa de capturas e da confirmação pelo Extrato (confirmar, ligar,
// transferência, descartar, voltar) chegam com código próprio. A tela mostra o texto do código no idioma do app, com o
// estado da captura traduzido (params.status) e o nome da pessoa (params.name); as decisões por status (409 fecha a
// janela e atualiza a lista) continuam. Recusa ainda genérica (CONFLICT, BAD_REQUEST, de outro ticket) mantém a frase
// da tela. Todos os valores são inventados.

console.log('\n[erros por código] capturas: confirmar, ligar, descartar (P49 ticket 05)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let F: any = null;
try {
  F = await import(pathToFileURL(frontSrc('utils/captureFailure.ts')).href);
} catch (e) {
  console.log(`       utils/captureFailure.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const inPt = <T,>(fn: () => T): T => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, string>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

check('CAPTURE_NOT_PENDING: o estado da captura vem traduzido, nos dois idiomas', () => {
  const pt = inPt(() => refusal(409, 'CAPTURE_NOT_PENDING', { status: 'confirmed' }));
  assert.equal(pt.specific, true);
  assert.match(pt.message, /confirmada/);
  assert.doesNotMatch(pt.message, /confirmed|SERVER_SENTENCE|\{status\}/);
  const en = inEn(() => refusal(409, 'CAPTURE_NOT_PENDING', { status: 'dismissed' }));
  assert.match(en.message, /dismissed/);
  assert.doesNotMatch(en.message, /descartada|\{status\}/);
  const study = inPt(() => refusal(409, 'CAPTURE_NOT_PENDING', { status: 'study' }));
  assert.match(study.message, /em estudo/);
  const restore = inPt(() => refusal(409, 'CAPTURE_NOT_DISMISSED', { status: 'pending' }));
  assert.match(restore.message, /pendente/);
});

check('um estado que o app não conhece aparece como veio (nunca o marcador {status})', () => {
  const e = inPt(() => refusal(409, 'CAPTURE_NOT_PENDING', { status: 'archived' }));
  assert.match(e.message, /archived/);
});

check('CAPTURE_SETTLEMENT_PERSON_INACTIVE: o nome da pessoa entra no texto', () => {
  const e = inPt(() => refusal(400, 'CAPTURE_SETTLEMENT_PERSON_INACTIVE', { name: 'Pessoa Inventada' }));
  assert.match(e.message, /Pessoa Inventada/);
  assert.match(e.message, /inativa/);
});

check('captureFailureText: o texto do código, ou a frase da tela quando a recusa ainda é genérica', () => {
  assert.ok(F && typeof F.captureFailureText === 'function', 'utils/captureFailure.ts não exporta captureFailureText');
  const fallback = 'FRASE_DA_TELA';
  inPt(() => {
    assert.match(F.captureFailureText(refusal(409, 'CAPTURE_LINK_MISMATCH'), fallback), /não parece a captura/);
    assert.match(F.captureFailureText(refusal(400, 'INSTALLMENT_ONLY_CARD'), fallback), /cartão de crédito/);
    assert.match(F.captureFailureText(refusal(400, 'PERSON_IS_SELF'), fallback), /você mesmo/);
    // ainda genéricas (pagamento de contas, ticket 06): a frase da tela, como hoje
    assert.equal(F.captureFailureText(refusal(409, 'CONFLICT'), fallback), fallback);
    assert.equal(F.captureFailureText(refusal(400, 'BAD_REQUEST'), fallback), fallback);
    // um código que o app ainda não conhece: a frase da tela com o código, para poder reportar
    assert.equal(F.captureFailureText(refusal(409, 'CAPTURE_SOMETHING_NEW'), fallback), 'FRASE_DA_TELA. (código CAPTURE_SOMETHING_NEW)');
  });
});

const screens = ['pages/Captures.tsx', 'components/transactions/MobileCaptureBox.tsx', 'components/captures/CaptureConfirmModal.tsx'];

check('as telas da captura mostram o texto do código: nenhuma frase fixa de falha fora de captureFailureText (ou shareFailureMessage, da divisão)', () => {
  const problems: string[] = [];
  for (const file of screens) {
    const lines = readFileSync(frontSrc(file), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/tx\('capture(ActionFailed|ChangedElsewhere)'\)/.test(line) && !/(captureFailureText|shareFailureMessage)\(error, tx\('capture(ActionFailed|ChangedElsewhere)'\)\)/.test(line)) {
        problems.push(`${file}:${i + 1}`);
      }
    });
    if (!/captureFailureText/.test(lines.join('\n'))) problems.push(`${file}: não usa captureFailureText`);
  }
  assert.deepEqual(problems, [], problems.join(' | '));
});

check('as decisões por status continuam: 409 fecha a janela e atualiza a lista', () => {
  const modal = readFileSync(frontSrc('components/captures/CaptureConfirmModal.tsx'), 'utf8');
  assert.equal((modal.match(/status === 409/g) ?? []).length, 3, 'CaptureConfirmModal: as três decisões por 409');
  const page = readFileSync(frontSrc('pages/Captures.tsx'), 'utf8');
  assert.match(page, /isConflict\(error\)/);
  const box = readFileSync(frontSrc('components/transactions/MobileCaptureBox.tsx'), 'utf8');
  assert.match(box, /status === 409/);
});

await checkAsync('todo código CAPTURE_ do ticket 05 está na cópia do catálogo com o status de antes', async () => {
  const catalog = JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf8')) as Array<{ code: string; status: number; params: string[] }>;
  const byCode = new Map(catalog.map((c) => [c.code, c]));
  const expected: Array<[string, number, string[]]> = [
    ['CAPTURE_NOT_PENDING', 409, ['status']], ['CAPTURE_NOT_DISMISSED', 409, ['status']], ['CAPTURE_CHANGED_ELSEWHERE', 409, []],
    ['CAPTURE_CONFIRMED_AS_OTHER', 409, []], ['CAPTURE_TRANSACTION_REMOVED', 409, []], ['CAPTURE_IS_XP', 400, []],
    ['CAPTURE_REFUND_NOT_SETTLEMENT', 400, []], ['CAPTURE_SETTLEMENT_PERSON_INACTIVE', 400, ['name']],
    ['CAPTURE_INSTALLMENTS_ONLY_EXPENSE', 400, []], ['CAPTURE_INSTALLMENTS_NO_REFERENCE_MONTH', 400, []],
    // the installments of a capture reuse the codes of ticket 04 (same sentences, same reason)
    ['INSTALLMENT_ONLY_CARD', 400, []], ['INSTALLMENT_AMOUNT_TOO_SMALL', 400, []],
    ['CAPTURE_LINK_ONLY_INCOME_OR_EXPENSE', 400, []], ['CAPTURE_LINK_INSTALLMENT_OR_REFUND', 400, []],
    ['CAPTURE_LINK_MISMATCH', 409, []], ['CAPTURE_LINK_TAKEN', 409, []], ['CAPTURE_TRANSFER_NOT_PENDING', 409, []],
    ['CAPTURE_TRANSFER_PAIR_INVALID', 400, []],
  ];
  for (const [code, status, params] of expected) {
    assert.deepEqual(byCode.get(code), { code, status, params }, code);
  }
});
