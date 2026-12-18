import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Uma captura (o débito de um Pix ou boleto) que paga contas: a fatura de um cartão, ocorrências de recorrências, ou
// lançamentos que o app já pagou. Ela não vira uma despesa a mais. Lógica pura de utils/captureBillPayment.ts. Dados
// inventados. CAPTURE_BILL_PAYMENT_MODULE aponta para uma cópia alterada (sabotagem).
const modPath = process.env.CAPTURE_BILL_PAYMENT_MODULE || frontSrc('utils/captureBillPayment.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);

console.log('\n[captura que paga contas] utils/captureBillPayment.ts');

const BANK = 'bank-1';
const CARD = 'card-1';
const condo = { key: 'recurrence:condo', kind: 'recurrence', description: 'Condomínio', date: '2026-12-10', amount: 800, recurringId: 'condo', accountId: BANK };
const extra = { key: 'tx:extra', kind: 'occurrence', description: 'Condomínio, taxa extra', date: '2026-12-10', amount: 180, transactionId: 'extra', recurringId: 'x', accountId: BANK };
const paid = { key: 'tx:paid', kind: 'existing', description: 'Academia', date: '2026-12-01', amount: 99.9, transactionId: 'paid', recurringId: 'gym' };
const invoice = { key: `invoice:${CARD}:2026-12`, kind: 'invoice', description: 'Fatura Cartão Azul', date: '2026-12-05', amount: 543.21, cardAccountId: CARD, cardName: 'Cartão Azul', month: '2026-12' };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const options = (o: any = {}): any => ({ eligible: true, day: '2026-12-02', amount: 980, candidates: [condo, extra, paid, invoice], suggestion: [condo.key, extra.key], ...o });
const ctx = { sourceAccountId: BANK, date: '2026-12-02', cardAccountIds: [CARD] };

check('monthLabel: the invoice month the way the screen says it', () => {
  assert.equal(S.monthLabel('2026-12'), 'dez/2026');
  assert.equal(S.monthLabel('nada'), 'nada');
});

check('candidateDetail: what each bill is, in a few words', () => {
  assert.match(S.candidateDetail(invoice), /dez\/2026/);
  assert.match(S.candidateDetail(condo), /vence 10\/12/);
  assert.match(S.candidateDetail(extra), /vence 10\/12/);
  assert.match(S.candidateDetail(paid), /já pago no app/);
});

check('initialSelection: the suggestion is picked but the option stays off (one tap turns it on, decided 03/12/2026)', () => {
  const start = S.initialSelection(options());
  assert.equal(start.on, false);
  assert.deepEqual(start.selected, [condo.key, extra.key]);
  assert.deepEqual(start.amounts, { [condo.key]: 800, [extra.key]: 180, [paid.key]: 99.9, [invoice.key]: 543.21 });
  assert.deepEqual(S.initialSelection(options({ suggestion: null })).selected, []);
  assert.deepEqual(S.initialSelection(undefined), { on: false, selected: [], amounts: {} });
});

check('differenceCents: chosen bills minus the debit, in whole cents (a paid row counts what was paid)', () => {
  const amounts = S.initialSelection(options()).amounts;
  assert.equal(S.differenceCents(options(), [condo.key, extra.key], amounts), 0);
  assert.equal(S.differenceCents(options(), [condo.key], amounts), -18000);
  assert.equal(S.differenceCents(options(), [condo.key, extra.key, paid.key], amounts), 9990);
  assert.equal(S.differenceCents(options(), [condo.key, extra.key], { ...amounts, [condo.key]: 760 }), -4000);
});

check('differenceText: says how much is missing or left over', () => {
  assert.equal(S.differenceText(0), null);
  assert.match(S.differenceText(-4000), /faltam R\$\s?40,00/);
  assert.match(S.differenceText(9990), /sobram R\$\s?99,90/);
});

check('paymentBody: the items of the chosen bills, exactly the keys the server takes', () => {
  const amounts = { ...S.initialSelection(options()).amounts, [condo.key]: 760 };
  const r = S.paymentBody(options({ amount: 940 }), [condo.key, extra.key], amounts, ctx);
  assert.deepEqual(r, { ok: true, body: { sourceAccountId: BANK, date: '2026-12-02', items: [
    { kind: 'recurrence', recurringId: 'condo', amount: 760 },
    { kind: 'occurrence', transactionId: 'extra', amount: 180 },
  ] } });
  const inv = S.paymentBody(options({ amount: 543.21 }), [invoice.key], amounts, ctx);
  assert.deepEqual(inv.body.items, [{ kind: 'invoice', cardAccountId: CARD, month: '2026-12', amount: 543.21 }]);
});

check('paymentBody: a row already paid is only linked, and needs no account', () => {
  const r = S.paymentBody(options({ amount: 99.9 }), [paid.key], {}, { ...ctx, sourceAccountId: '' });
  assert.deepEqual(r, { ok: true, body: { date: '2026-12-02', items: [{ kind: 'existing', transactionId: 'paid' }] } });
});

check('paymentBody: says what is missing', () => {
  const amounts = S.initialSelection(options()).amounts;
  assert.deepEqual(S.paymentBody(options(), [], amounts, ctx), { ok: false, missing: ['bills'] });
  assert.deepEqual(S.paymentBody(options(), [condo.key], amounts, ctx), { ok: false, missing: ['difference'] });
  assert.deepEqual(S.paymentBody(options(), [condo.key, extra.key], amounts, { ...ctx, sourceAccountId: '' }), { ok: false, missing: ['account'] });
  assert.deepEqual(S.paymentBody(options(), [condo.key, extra.key], amounts, { ...ctx, sourceAccountId: CARD }), { ok: false, missing: ['account'] });
  assert.deepEqual(S.paymentBody(options(), [condo.key, extra.key], { ...amounts, [extra.key]: 0 }, ctx), { ok: false, missing: ['amount', 'difference'] });
});

check('suggestionText: names the suggested bills', () => {
  assert.match(S.suggestionText(options()), /Condomínio \+ Condomínio, taxa extra/);
  assert.match(S.suggestionText(options()), /marque acima/);
  assert.equal(S.suggestionText(options({ suggestion: null })), null);
});

check('needsBillCheck: a capture the server marked may pay bills: one tap opens the form', () => {
  assert.equal(S.needsBillCheck({ mayPayBills: true }), true);
  assert.equal(S.needsBillCheck({ mayPayBills: false }), false);
  assert.equal(S.needsBillCheck({}), false);
  assert.equal(S.needsBillCheck({ mayPayBills: 'yes' }), false);
});

// ---- P49 ticket 06: the refusals of the payment of bills come with their own code; the screen shows the app's text ----
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/captureFailure.ts')).href);
const inPt = <T,>(fn: () => T): T => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, string | number>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });

check('CAPTURE_BILLS_SUM_MISMATCH: a diferença vem formatada como dinheiro do app, com o sentido, nos dois idiomas', () => {
  const more = inPt(() => refusal(400, 'CAPTURE_BILLS_SUM_MISMATCH', { difference: 1234.5, direction: 'more' }));
  assert.equal(more.specific, true);
  assert.match(more.message, /R\$\s1\.234,50 a mais/);
  assert.doesNotMatch(more.message, /SERVER_SENTENCE|\{|1234\.5|more/);
  const less = inPt(() => refusal(400, 'CAPTURE_BILLS_SUM_MISMATCH', { difference: 7.05, direction: 'less' }));
  assert.match(less.message, /R\$\s7,05 a menos/);
  const en = inEn(() => refusal(400, 'CAPTURE_BILLS_SUM_MISMATCH', { difference: 1234.5, direction: 'less' }));
  assert.match(en.message, /\$1,234\.50 less/);
  assert.doesNotMatch(en.message, /a menos|R\$\s1\.234|\{/);
});

check('captureFailureText: a recusa do pagamento de contas mostra o texto do código, não a frase da tela', () => {
  const fallback = 'FRASE_DA_TELA';
  inPt(() => {
    assert.match(F.captureFailureText(refusal(409, 'CAPTURE_BILL_ALREADY_PAID'), fallback), /já foi paga por outra captura/);
    assert.match(F.captureFailureText(refusal(400, 'CAPTURE_PAYMENT_FROM_CARD'), fallback), /cartão de crédito/);
    assert.match(F.captureFailureText(refusal(400, 'CAPTURE_PAYMENT_ACCOUNT_REQUIRED'), fallback), /de onde saiu/);
    assert.match(F.captureFailureText(refusal(400, 'CAPTURE_BILL_NOT_PAID_YET'), fallback), /ainda não foi paga/);
    assert.match(F.captureFailureText(refusal(400, 'CAPTURE_BILL_NOT_PAYABLE'), fallback), /fatura ou .*recorrência/);
    assert.match(F.captureFailureText(refusal(400, 'CAPTURE_PAYMENT_NOT_OUTFLOW'), fallback), /saída/);
  });
});
