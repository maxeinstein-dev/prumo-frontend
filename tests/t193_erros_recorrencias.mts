import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 11 (erros por código): as recusas das recorrências (Recorrentes, "Já paguei", "Lançar agora", pular,
// desfazer o pulo, vincular um lançamento, o desconto por pagar antes e a divisão padrão) chegam com código próprio e a
// tela mostra o texto do app. Um código genérico (CONFLICT/BAD_REQUEST, de outra área ainda sem código) deixa a frase da
// tela, como antes; o "Pagar agora" do Fluxo segue escolhendo a frase pelo status quando o código é genérico. Valores
// inventados.
console.log('\n[erros por código] recorrências (P49 ticket 11)');

const modPath = process.env.RECURRING_FAILURE_MODULE || frontSrc('utils/recurringFailure.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let F: any = null;
try {
  F = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/recurringFailure.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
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
const need = () => assert.ok(F && typeof F.recurringFailureText === 'function', 'utils/recurringFailure.ts não exporta recurringFailureText');

const AREA_CODES: Array<[number, string]> = [
  [400, 'REQUEST_INCOMPLETE'], [400, 'RECURRING_INACTIVE'], [400, 'RECURRING_ENDED'], [409, 'RECURRING_NEXT_TOO_FAR'],
  [409, 'RECURRING_SKIP_NOT_LATEST'], [409, 'RECURRING_LINK_TAKEN'], [400, 'RECURRING_LINK_KIND_MISMATCH'],
  [400, 'RECURRING_LINK_NOT_ALLOWED'], [409, 'RECURRING_LINK_PAYER_MISMATCH'], [400, 'RECURRING_LINK_TOO_FAR'],
  [400, 'RECURRING_DISCOUNT_INCOMPLETE'], [400, 'RECURRING_DISCOUNT_DAY_INVALID'], [400, 'RECURRING_DISCOUNT_NEEDS_AMOUNT'],
  [400, 'RECURRING_DISCOUNT_PERCENT_INVALID'], [400, 'RECURRING_DISCOUNT_FIXED_INVALID'], [400, 'RECURRING_DISCOUNT_OVER_AMOUNT'],
  [400, 'RECURRING_DISCOUNT_NO_EFFECT'], [400, 'RECURRING_DAILY_RATE_REQUIRED'], [400, 'RECURRING_DAILY_RATE_MONTHLY_ONLY'],
  [400, 'RECURRING_SPLIT_MIXED_KINDS'],
];

check('cada recusa da área tem o texto do app, em português e em inglês, nunca a frase do servidor', () => {
  for (const [status, code] of AREA_CODES) {
    const pt = inPt(() => refusal(status, code));
    assert.equal(pt.specific, true, code);
    assert.equal(pt.message, ptBR[`err_${code}`], code);
    assert.equal(inEn(() => refusal(status, code).message), enUS[`err_${code}`], code);
    assert.ok(!pt.message.includes('SERVER_SENTENCE'), code);
  }
});

check('a divisão padrão cita a linha de params (position), em português e em inglês', () => {
  const pt = inPt(() => refusal(400, 'RECURRING_SPLIT_PERCENT_OR_AMOUNT', { position: 2, personId: 'pessoa-teste' }).message);
  assert.match(pt, /linha 2\b/);
  assert.ok(!/\{|\}|pessoa-teste/.test(pt), pt);
  const en = inEn(() => refusal(400, 'RECURRING_SPLIT_AMOUNT_INVALID', { position: 3, personId: 'pessoa-teste' }).message);
  assert.match(en, /row 3\b/);
});

check('recurringFailureText: código da área dá o texto do app; genérico deixa a frase da tela; desconhecido leva o código', () => {
  need();
  const fallback = 'Frase da tela.';
  assert.equal(inPt(() => F.recurringFailureText(refusal(409, 'RECURRING_OCCURRENCE_MOVED'), fallback)), ptBR.err_RECURRING_OCCURRENCE_MOVED);
  assert.equal(inPt(() => F.recurringFailureText(refusal(409, 'RECURRING_NEXT_TOO_FAR'), fallback)), ptBR.err_RECURRING_NEXT_TOO_FAR);
  assert.equal(inPt(() => F.recurringFailureText(refusal(400, 'RECURRING_INACTIVE'), fallback)), ptBR.err_RECURRING_INACTIVE);
  assert.equal(inPt(() => F.recurringFailureText(refusal(409, 'CONFLICT'), fallback)), fallback);
  assert.equal(inPt(() => F.recurringFailureText(refusal(400, 'BAD_REQUEST'), fallback)), fallback);
  assert.equal(inPt(() => F.recurringFailureText(refusal(409, 'RECURRING_SOMETHING_NEW'), fallback)), 'Frase da tela. (código RECURRING_SOMETHING_NEW)');
  assert.equal(F.recurringFailureText(new Error('Sem conexão.'), fallback), 'Sem conexão.');
  assert.equal(F.recurringFailureText(null, fallback), fallback);
});

check('as telas da área mostram a falha por recurringFailureText, nunca err.message à mão', () => {
  const files: Array<[string, RegExp]> = [
    ['components/recurring/OccurrenceActionDialog.tsx', /recurringFailureText\(err, tx\('appOccFailGeneric'\)\)/],
    ['pages/RecurringTransactions.tsx', /recurringFailureText\(err, tx\('appOccUndoSkipFail'\)\)/],
    ['hooks/useBillPayments.tsx', /recurringFailureText\(err, tx\('billsMarkError'\)\)/],
    ['components/cashflow/EarlyDiscountBits.tsx', /recurringFailureText\(err, text\(payNextErrorKey\(/],
  ];
  for (const [file, want] of files) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.doesNotMatch(src, /instanceof Error && err\.message \? err\.message/, `${file} ainda monta a mensagem à mão`);
    assert.match(src, want, `${file} não mostra a falha por recurringFailureText`);
  }
});

check('o "Pagar agora" do Fluxo: código genérico ainda escolhe a frase pelo status (409 já pago, 400 inativa)', () => {
  need();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const E: any = { 409: 'Esta conta já foi paga ou a recorrência já avançou. A lista foi atualizada.', 400: 'Esta recorrência está inativa ou encerrada, então não há conta para pagar.' };
  assert.equal(inPt(() => F.recurringFailureText(refusal(409, 'CONFLICT'), E[409])), E[409]);
  assert.equal(inPt(() => F.recurringFailureText(refusal(400, 'BAD_REQUEST'), E[400])), E[400]);
  assert.equal(inPt(() => F.recurringFailureText(refusal(400, 'RECURRING_ENDED'), E[400])), ptBR.err_RECURRING_ENDED);
});
