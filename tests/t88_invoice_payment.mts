import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P30 L2: the "Pagar fatura" modal pays the invoice on screen, never the debt of the whole card; the value field
// selects all on focus; undoing offers one payment at a time (the most recent first); an open invoice can be paid.
// Invented values only. INVOICE_PAYMENT_MODULE points at a mutated copy (bite-checks).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(process.env.INVOICE_PAYMENT_MODULE || frontSrc('utils/invoicePayment.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

console.log('\n[P30 L2] utils/invoicePayment.ts');

// The invoice of the bug: this invoice is 764.90, the debt of the whole card is 1979.70.
const base = { statementTotal: 764.9, invoiceAmount: 764.9, total: 1979.7, previousOpenAmount: 1214.8, previousBalance: 1214.8, currentExpenses: 764.9 };

check('P30-a: an invoice of 764.90 with a card debt of 1979.70 suggests 764.90 (no remainingToPay: the invoice itself)', () => {
  const s = P.paymentSuggestion(base);
  assert.equal(s.amount, 764.9);
});

check('P30-b: with remainingToPay of 300.00 the suggestion is 300.00 and the earlier open invoices are shown apart', () => {
  const s = P.paymentSuggestion({ ...base, remainingToPay: 300 });
  assert.equal(s.amount, 300);
  assert.equal(s.previousOpen, 1214.8);
});

check('P30-c: without remainingToPay it is never the card debt, even when the debt is the only total sent', () => {
  assert.notEqual(P.paymentSuggestion(base).amount, 1979.7);
  assert.equal(P.paymentSuggestion({ currentExpenses: 764.9, total: 1979.7 }).amount, 764.9);
});

check('P30-d: remainingToPay of 0 or negative is nothing to pay; a one-cent drift is rounded to cents', () => {
  assert.equal(P.paymentSuggestion({ ...base, remainingToPay: 0 }).amount, 0);
  assert.equal(P.paymentSuggestion({ ...base, remainingToPay: -5 }).amount, 0);
  assert.equal(P.paymentSuggestion({ ...base, remainingToPay: 300.00000000012 }).amount, 300);
});

check('P30-e: an invoice of 764.90 with 1.214,80 of earlier open invoices suggests 764.90 and shows the earlier line', () => {
  const s = P.paymentSuggestion({ ...base, remainingToPay: 764.9 });
  assert.equal(s.amount, 764.9);
  assert.equal(s.previousOpen, 1214.8);
  assert.equal(P.previousOpenLine(1214.8), 'Faturas anteriores em aberto');
});

check('P30-m: with previousOpenAmount 0 (or absent, or a one-cent drift) there is no earlier line', () => {
  assert.equal(P.paymentSuggestion({ ...base, remainingToPay: 764.9, previousOpenAmount: 0 }).previousOpen, 0);
  assert.equal(P.paymentSuggestion({ remainingToPay: 764.9 }).previousOpen, 0);
  assert.equal(P.paymentSuggestion({ remainingToPay: 764.9, previousOpenAmount: -3 }).previousOpen, 0);
});

check('P30-n: the earlier open invoices line sits in the modal, the desktop invoice and the phone, and a tap goes to the previous month', () => {
  assert.match(read('components/credit-cards/PayInvoiceDialog.tsx'), /previousOpenAmount/);
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /previousOpenAmount/);
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /goToPreviousOpen/);
  assert.match(page, /previousOpenAmount={paymentInfo.previousOpen}/);
  assert.doesNotMatch(read('components/credit-cards/PayInvoiceDialog.tsx'), /Dívida total do cartão/, 'redundant with the earlier line');
});

check('P30-f: the value field: focusing selects all, so typing 50000 over "1.214,80" gives 500,00 (the shared money field)', () => {
  // The field is free text parsed as an amount (the old mask read "1.214,80" + 5 as 12.148,05).
  assert.equal(P.parsePaymentField('1.214,80'), 1214.8);
  assert.equal(P.parsePaymentField('500'), 500);
  assert.equal(P.parsePaymentField('500,5'), 500.5);
  assert.equal(P.parsePaymentField(''), 0);
  assert.equal(P.parsePaymentField('abc'), 0);
  assert.equal(P.paymentFieldText(1214.8), '1.214,80');
  // P33 L3: the field is the shared money field, which selects all on focus (utils/moneyField.ts, t112).
  const src = read('components/credit-cards/PayInvoiceDialog.tsx');
  assert.match(src, /<MoneyInput/, 'the field is the shared money field');
  assert.match(read('components/MoneyInput.tsx'), /selectAllOnFocus\(/, 'which selects all on focus');
});

const two = [
  { id: 'p-old', amount: 300, date: '2026-11-05', createdAt: '2026-11-05T10:00:00.000Z', accountId: 'acc-1' },
  { id: 'p-new', amount: 464.9, date: '2026-11-09', createdAt: '2026-11-09T10:00:00.000Z', accountId: 'acc-1' },
];

check('P30-g: with two payments the default undo is the most recent and its id goes to the route', () => {
  const rows = P.invoicePaymentRows({ paymentTransactions: two });
  assert.deepEqual(rows.map((r: { id: string }) => r.id), ['p-new', 'p-old']);
  assert.equal(P.defaultUndoPayment(rows).id, 'p-new');
  assert.equal(rows[0].dateLabel, '09/11/2026');
  assert.equal(rows[0].amount, 464.9);
});

check('P30-h: the most recent wins on the same day by creation time, and the list order does not matter', () => {
  const rows = P.invoicePaymentRows({
    paymentTransactions: [
      { id: 'b', amount: 1, date: '2026-11-09', createdAt: '2026-11-09T12:00:00.000Z' },
      { id: 'a', amount: 2, date: '2026-11-09', createdAt: '2026-11-09T08:00:00.000Z' },
    ],
  });
  assert.equal(P.defaultUndoPayment(rows).id, 'b');
  assert.equal(P.defaultUndoPayment([]), null);
});

check('P30-i: the undo modal lists each payment with amount and date and confirms the chosen id', () => {
  const src = read('components/credit-cards/UndoPaymentDialog.tsx');
  assert.match(src, /defaultUndoPayment/);
  assert.match(src, /onConfirm\(selectedId\)/);
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /<UndoPaymentDialog/);
  assert.doesNotMatch(page, /paymentTransactions\?\.\[0\]\?*\.id/, 'the page no longer undoes "the first" payment');
});

check('P30-j: the open invoice shows the "Pagar fatura" action on the phone; closed too; paid shows undo; nothing owed hides it', () => {
  assert.deepEqual(P.mobileInvoiceAction({ state: 'open', isPaid: false, amountToPay: 500 }), { kind: 'pay', label: 'Pagar fatura' });
  assert.equal(P.mobileInvoiceAction({ state: 'closed', isPaid: false, amountToPay: 500 }).label, 'Pagar fatura');
  assert.equal(P.mobileInvoiceAction({ state: 'paid', isPaid: true, amountToPay: 0 }).kind, 'undo');
  assert.equal(P.mobileInvoiceAction({ state: 'open', isPaid: false, amountToPay: 0 }).kind, 'none');
  const mobile = read('components/credit-cards/MobileCreditCards.tsx');
  assert.match(mobile, /mobileInvoiceAction/);
  assert.doesNotMatch(mobile, /Marcar como paga/);
});

check('P30-k: the toast after paying says "Pagamento registrado"; the action is "Pagar fatura" in the phone and desktop texts', () => {
  const pt = JSON.parse(read('i18n/pt-BR.json'));
  assert.equal(pt.invoicePaymentRecorded, 'Pagamento registrado');
  assert.equal(pt.payInvoice, 'Pagar fatura');
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /success\(t\.invoicePaymentRecorded\)/);
  assert.doesNotMatch(page, /success\(t\.confirmInvoicePayment\)/);
});

check('P30-l: the page opens the modal with the suggestion of the selected invoice, not invoiceStats.total', () => {
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /paymentSuggestion\(/);
  assert.doesNotMatch(page, /Math\.max\(0, invoiceStats\.total\)/);
  assert.doesNotMatch(page, /formatCurrency\(invoiceStats\.total, baseCurrency\)\}\n\s*<\/span>/);
});

// ---- P49 ticket 09 (erros por código): as recusas de cartões, faturas e do simulador de compra chegam com código próprio
// e a tela mostra o texto do app, em português e em inglês. Valores inventados.
console.log('\n[erros por código] cartões e faturas (P49 ticket 09)');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/captureFailure.ts')).href);
const ptBR = JSON.parse(read('i18n/pt-BR.json'));
const enUS = JSON.parse(read('i18n/en-US.json'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: 'SERVER_SENTENCE_NEVER_SHOWN', ...(params ? { params } : {}) } });
const INVOICE_CODES = ['REQUEST_INCOMPLETE', 'INVOICE_PAYMENT_DATE_FUTURE', 'INVOICE_PAY_FROM_CARD', 'INVOICE_PAYMENT_ZERO',
  'INVOICE_NOT_A_PAYMENT', 'INVOICE_PAYMENT_KEEPS_TYPE', 'PURCHASE_SIM_AMOUNT_INVALID', 'PURCHASE_SIM_FIRST_MONTH_PAST'];

check('P49-09a: cada recusa de cartões e faturas tem o texto do app, em português e em inglês, e nunca a frase do servidor', () => {
  for (const code of INVOICE_CODES) {
    const pt = inPt(() => refusal(400, code));
    assert.equal(pt.specific, true, `${code} sem texto próprio`);
    assert.equal(pt.message, ptBR[`err_${code}`], code);
    assert.equal(inEn(() => refusal(400, code).message), enUS[`err_${code}`], code);
    assert.ok(!/SERVER_SENTENCE|código|code /.test(pt.message), pt.message);
  }
});

check('P49-09b: o limite do simulador vem de params ({max}) e aparece no texto, nos dois idiomas', () => {
  const pt = inPt(() => refusal(400, 'PURCHASE_SIM_INSTALLMENTS_OUT_OF_RANGE', { max: 24 }).message);
  assert.ok(pt.includes('24') && !pt.includes('{'), pt);
  const far = inEn(() => refusal(400, 'PURCHASE_SIM_FIRST_MONTH_TOO_FAR', { max: 24 }).message);
  assert.ok(far.includes('24') && !far.includes('{'), far);
  assert.ok(!/[áàâãéêíóôõúç]/.test(far), far);
});

check('P49-09c: pagar contas pela captura mostra o motivo da fatura (código próprio), não a frase genérica da tela', () => {
  const text = inPt(() => F.captureFailureText(refusal(400, 'INVOICE_PAY_FROM_CARD'), 'Frase da tela'));
  assert.equal(text, ptBR.err_INVOICE_PAY_FROM_CARD);
});

check('P49-09d: Cartões, a janela do cartão, "quem paga o cartão" e o simulador mostram a falha por getErrorMessage com a frase da tela', () => {
  const page = read('pages/CreditCards.tsx');
  assert.doesNotMatch(page, /err instanceof Error \? err\.message/, 'CreditCards ainda monta a mensagem à mão');
  for (const phrase of ['t.errorDeletingAccount', 't.errorDeletingTransaction', 't.errorPayingInvoice', 't.errorUndoingPayment']) {
    assert.ok(page.includes(`getErrorMessage(err, ${phrase})`), `CreditCards sem getErrorMessage(err, ${phrase})`);
  }
  assert.match(read('components/CreditCardModal.tsx'), /getErrorMessage\(err, appTx\('appCcmSaveError'\)\)/);
  assert.match(read('hooks/usePayerChoice.ts'), /getErrorMessage\(err, tx\('pplPayerErr'\)\)/);
  assert.match(read('components/cashflow/PurchaseSimulator.tsx'), /getErrorMessage\(simulation\.error, tx\('statementSimServerError'\)\)/);
});
