import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// A notificação do débito que paga a fatura do cartão: a captura vira o próprio pagamento, ou é casada com o pagamento
// que o "Pagar fatura" já lançou. Nunca uma segunda despesa. Lógica pura de utils/captureInvoicePayment.ts. Dados
// inventados. CAPTURE_INVOICE_PAYMENT_MODULE aponta para uma cópia alterada (sabotagem).
const modPath = process.env.CAPTURE_INVOICE_PAYMENT_MODULE || frontSrc('utils/captureInvoicePayment.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);

console.log('\n[pagamento de fatura] utils/captureInvoicePayment.ts');

const CARD_A = 'card-a';
const CARD_B = 'card-b';
const BANK = 'bank-1';
const invoice = (cardAccountId: string, cardName: string, month: string, remaining: number, matchesAmount = false) =>
  ({ cardAccountId, cardName, month, dueDate: `${month}-25`, remaining, statementTotal: remaining, matchesAmount });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const options = (o: any = {}): any => ({
  eligible: true,
  day: '2026-12-02',
  amount: 543.21,
  existing: [],
  invoices: [
    invoice(CARD_A, 'Cartão Azul', '2026-11', 0),
    invoice(CARD_A, 'Cartão Azul', '2026-12', 543.21, true),
    invoice(CARD_A, 'Cartão Azul', '2027-01', 80),
    invoice(CARD_B, 'Cartão Verde', '2026-12', 12),
  ],
  suggestion: { kind: 'open', cardAccountId: CARD_A, month: '2026-12' },
  ...o,
});
const written = { transactionId: 'pay-1', cardAccountId: CARD_B, cardName: 'Cartão Verde', month: '2026-12', amount: 543.21, date: '2026-12-02T00:00:00.000Z', description: 'Pagamento de fatura - 2026-12' };

check('monthLabel: the invoice month the way the screen says it', () => {
  assert.equal(S.monthLabel('2026-12'), 'dez/2026');
  assert.equal(S.monthLabel('2027-01'), 'jan/2027');
  assert.equal(S.monthLabel('nada'), 'nada');
});

check('invoiceCards: each card once, in the order the server sent', () => {
  assert.deepEqual(S.invoiceCards(options()), [{ id: CARD_A, name: 'Cartão Azul' }, { id: CARD_B, name: 'Cartão Verde' }]);
  // a card that only has a written payment still shows
  assert.deepEqual(S.invoiceCards(options({ invoices: [], existing: [written] })), [{ id: CARD_B, name: 'Cartão Verde' }]);
});

check('invoiceMonths: the months of a card, a written payment marked as such', () => {
  const months = S.invoiceMonths(options({ existing: [written] }), CARD_B);
  assert.deepEqual(months.map((m: { month: string; transactionId: string | null }) => [m.month, m.transactionId]), [['2026-12', 'pay-1']]);
  assert.match(months[0].label, /dez\/2026/);
  assert.match(months[0].label, /já lançado/);
  const open = S.invoiceMonths(options(), CARD_A);
  assert.deepEqual(open.map((m: { month: string }) => m.month), ['2026-11', '2026-12', '2027-01']);
  assert.match(open[1].label, /falta R\$\s?543,21/);
});

check('initialChoice: the suggestion picks card and month but never turns the option on (one tap does, decided 03/12/2026)', () => {
  assert.deepEqual(S.initialChoice(options()), { on: false, cardAccountId: CARD_A, month: '2026-12' });
  assert.deepEqual(
    S.initialChoice(options({ existing: [written], suggestion: { kind: 'existing', transactionId: 'pay-1', cardAccountId: CARD_B, month: '2026-12' } })),
    { on: false, cardAccountId: CARD_B, month: '2026-12' },
  );
  assert.deepEqual(S.initialChoice(options({ suggestion: null })), { on: false, cardAccountId: '', month: '' });
  assert.deepEqual(S.initialChoice(options({ eligible: false, suggestion: null })), { on: false, cardAccountId: '', month: '' });
  assert.deepEqual(S.initialChoice(undefined), { on: false, cardAccountId: '', month: '' });
});

check('suggestionText: says which invoice and whether the payment is already written', () => {
  assert.match(S.suggestionText(options()), /Cartão Azul/);
  assert.match(S.suggestionText(options()), /dez\/2026/);
  const existing = options({ existing: [written], suggestion: { kind: 'existing', transactionId: 'pay-1', cardAccountId: CARD_B, month: '2026-12' } });
  assert.match(S.suggestionText(existing), /já lançado/);
  assert.equal(S.suggestionText(options({ suggestion: null })), null);
});

check('invoicePaymentBody: a month with a written payment matches it (nothing new is created)', () => {
  const r = S.invoicePaymentBody(options({ existing: [written] }), { cardAccountId: CARD_B, month: '2026-12' }, { sourceAccountId: BANK, amount: 543.21, date: '2026-12-02' });
  assert.deepEqual(r, { ok: true, body: { mode: 'match', transactionId: 'pay-1' } });
});

check('invoicePaymentBody: an open invoice is paid from the account of the capture, exactly the keys the server takes', () => {
  const r = S.invoicePaymentBody(options(), { cardAccountId: CARD_A, month: '2026-12' }, { sourceAccountId: BANK, amount: 543.21, date: '2026-12-02', description: 'Banco Emissor' });
  assert.deepEqual(r, { ok: true, body: { mode: 'pay', cardAccountId: CARD_A, month: '2026-12', sourceAccountId: BANK, amount: 543.21, date: '2026-12-02', description: 'Banco Emissor' } });
  const noDescription = S.invoicePaymentBody(options(), { cardAccountId: CARD_A, month: '2026-12' }, { sourceAccountId: BANK, amount: 543.21, date: '2026-12-02', description: '  ' });
  assert.equal('description' in noDescription.body, false);
});

check('invoicePaymentBody: says what is missing', () => {
  const ctx = { sourceAccountId: BANK, amount: 543.21, date: '2026-12-02' };
  assert.deepEqual(S.invoicePaymentBody(options(), { cardAccountId: '', month: '' }, ctx), { ok: false, missing: ['card', 'month'] });
  assert.deepEqual(S.invoicePaymentBody(options(), { cardAccountId: CARD_A, month: '2026-12' }, { ...ctx, sourceAccountId: '' }), { ok: false, missing: ['account'] });
  assert.deepEqual(S.invoicePaymentBody(options(), { cardAccountId: CARD_A, month: '2026-12' }, { ...ctx, amount: null, date: '' }), { ok: false, missing: ['amount', 'date'] });
  // paying from a credit card is refused by the server: the screen does not offer it either
  assert.deepEqual(S.invoicePaymentBody(options(), { cardAccountId: CARD_A, month: '2026-12' }, { ...ctx, sourceAccountId: CARD_A }), { ok: false, missing: ['account'] });
});

check('needsInvoiceCheck: a capture the server marked may be an invoice payment already written: one tap opens the form', () => {
  assert.equal(S.needsInvoiceCheck({ mayBeInvoicePayment: true }), true);
  assert.equal(S.needsInvoiceCheck({ mayBeInvoicePayment: false }), false);
  assert.equal(S.needsInvoiceCheck({}), false);
  assert.equal(S.needsInvoiceCheck({ mayBeInvoicePayment: 'yes' }), false);
});
