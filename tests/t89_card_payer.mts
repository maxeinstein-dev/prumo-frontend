import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P30 L3: the card's paying account (the "conta bancária vinculada" of the card, now visible and editable), the invoice of
// the month in "Contas a pagar", the way to the oldest open invoice, and the limit the server calculates.
// Invented values only. CARD_PAYER_MODULE, BILLS_CHECKLIST_MODULE and CARD_LIMIT_MODULE point at mutated copies (bite-checks).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// A module that does not exist yet makes each check fail on its own (not the whole file).
const P: any = await import(pathToFileURL(process.env.CARD_PAYER_MODULE || frontSrc('utils/cardPayer.ts')).href).catch(() => ({}));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B: any = await import(pathToFileURL(process.env.BILLS_CHECKLIST_MODULE || frontSrc('utils/billsChecklist.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const AT: any = await import(pathToFileURL(frontSrc('utils/appTexts.ts')).href);
const L: any = await import(pathToFileURL(process.env.CARD_LIMIT_MODULE || frontSrc('utils/cardLimit.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(process.env.INVOICE_STATEMENT_MODULE || frontSrc('utils/invoiceStatement.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const IP: any = await import(pathToFileURL(frontSrc('utils/invoicePayment.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

const TODAY = '2026-11-10';

console.log('\n[P30 L3] utils/cardPayer.ts');

check('P30L3-a: the paying account choices are the accounts that are not cards (nor investments, nor the card itself)', () => {
  const options = P.payingAccountOptions(
    [
      { id: 'chk', name: 'Conta Principal', type: 'CHECKING' },
      { id: 'sav', name: 'Reserva', type: 'SAVINGS' },
      { id: 'cash', name: 'Carteira', type: 'CASH' },
      { id: 'card', name: 'Cartao A', type: 'CREDIT' },
      { id: 'inv', name: 'Corretora', type: 'INVESTMENT' },
      { name: 'Sem id', type: 'CHECKING' },
    ],
    'card-self',
  );
  assert.deepEqual(options.map((o: { id: string }) => o.id), ['chk', 'sav', 'cash']);
});

check('P30L3-b: the modal starts with the card paying account; without it, the account of the last payment; else nothing', () => {
  const options = [{ id: 'chk' }, { id: 'sav' }];
  assert.equal(P.defaultPayingAccountId({ linkedAccountId: 'sav' }, [{ accountId: 'chk' }], options), 'sav');
  assert.equal(P.defaultPayingAccountId({}, [{ accountId: 'chk' }], options), 'chk');
  assert.equal(P.defaultPayingAccountId({ linkedAccountId: null }, [], options), '');
  // an account that is no longer a choice (inactive, deleted, now a card) is never preselected
  assert.equal(P.defaultPayingAccountId({ linkedAccountId: 'gone' }, [{ accountId: 'gone2' }], options), '');
});

check('P30L3-c: "Faturas anteriores em aberto" goes to the oldest open invoice; without it, to the previous month', () => {
  assert.equal(P.previousOpenMonthKey('2026-11', '2026-09'), '2026-09');
  assert.equal(P.previousOpenMonthKey('2026-11', null), '2026-10');
  assert.equal(P.previousOpenMonthKey('2026-11', undefined), '2026-10');
  assert.equal(P.previousOpenMonthKey('2026-01', null), '2025-12');
  // an answer that is not older than the month on screen is not a way back
  assert.equal(P.previousOpenMonthKey('2026-11', '2026-11'), '2026-10');
  assert.equal(P.previousOpenMonthKey('2026-11', '2027-01'), '2026-10');
  assert.equal(P.previousOpenMonthKey('2026-11', 'garbage'), '2026-10');
});

check('P30L3-d: the Fluxo asks for the account once per card, only for invoices that have no payer', () => {
  const cards = P.payerChoiceCards([
    { accountId: 'c1', accountName: 'Cartao A', month: '2026-10', dueDate: '2026-11-12', amount: 500, reason: 'no_payer_account' },
    { accountId: 'c1', accountName: 'Cartao A', month: '2026-11', dueDate: '2026-12-12', amount: 100, reason: 'no_payer_account' },
    { accountId: 'c2', accountName: 'Cartao B', month: '2026-11', dueDate: null, amount: 80, reason: 'no_due_date' },
  ]);
  assert.deepEqual(cards, [{ id: 'c1', name: 'Cartao A' }]);
});

console.log('\n[P30 L3] utils/billsChecklist.ts: the invoice without a payer is a bill');

const unassigned = (over: Record<string, unknown> = {}) => ({
  accountId: 'card-a', accountName: 'Cartao A', month: '2026-11', dueDate: '2026-11-18', amount: 500, reason: 'no_payer_account', ...over,
});

check('P30L3-e: an invoice of 500.00 due this month with no paying account is in "Contas a pagar" with its amount and due day', () => {
  const bills = B.buildBills([], TODAY, new Set(), [unassigned()]);
  assert.equal(bills.length, 1);
  assert.equal(bills[0].kind, 'invoice');
  assert.equal(bills[0].amountCents, 50000);
  assert.equal(bills[0].dueDate, '2026-11-18');
  assert.equal(bills[0].sourceId, 'card-a');
  assert.equal(bills[0].invoiceMonth, '2026-11');
  assert.equal(bills[0].overdue, false);
  assert.equal(B.billsTotalCents(bills), 50000);
});

check('P30L3-f: one already due is overdue and listed today; one due next month, with no due day or without an amount stays out', () => {
  const late = B.buildBills([], TODAY, new Set(), [unassigned({ dueDate: '2026-11-05' })]);
  assert.equal(late[0].overdue, true);
  assert.equal(late[0].date, TODAY);
  assert.equal(late[0].dueDate, '2026-11-05');
  assert.deepEqual(B.buildBills([], TODAY, new Set(), [unassigned({ dueDate: '2026-12-02' })]), []);
  assert.deepEqual(B.buildBills([], TODAY, new Set(), [unassigned({ dueDate: null, reason: 'no_due_date' })]), []);
  assert.deepEqual(B.buildBills([], TODAY, new Set(), [unassigned({ amount: 0 })]), []);
});

check('P30L3-g: a paid invoice is not in the answer, so it is not a bill; the old call (no list) is unchanged', () => {
  assert.deepEqual(B.buildBills([], TODAY, new Set(), []), []);
  const ev = { date: TODAY, description: 'Item', amount: -10, source: 'pending', certainty: 'confirmed', overdue: false, originalDate: null, sourceId: 'id-1', accountId: 'acc-main', invoiceMonth: null };
  assert.equal(B.buildBills([ev], TODAY).length, 1);
});

check('P30L3-h: the invoice bill keeps the same key with or without a paying account, and its action is the card payment flow', () => {
  const withoutPayer = B.buildBills([], TODAY, new Set(), [unassigned()])[0];
  const withPayer = B.buildBills([{ date: '2026-11-18', description: 'Fatura Cartao A', amount: -500, source: 'invoice', certainty: 'confirmed', overdue: false, originalDate: null, sourceId: 'card-a', accountId: 'chk', invoiceMonth: '2026-11' }], TODAY)[0];
  assert.equal(withoutPayer.key, withPayer.key);
  assert.deepEqual(B.billAction(withoutPayer), { type: 'invoice' });
  assert.equal(B.buildBills([], TODAY, new Set([withoutPayer.key]), [unassigned()]).length, 0);
});

check('P30L3-i: the Início and the checklist hand the unassigned invoices to buildBills', () => {
  assert.match(read('components/home/MobileHome.tsx'), /buildBills\([^;]*unassignedInvoices/);
  assert.match(read('components/bills/BillsChecklist.tsx'), /buildBills\([^;]*unassignedInvoices/);
});

console.log('\n[P30 L3] utils/cardLimit.ts: the limit is the server one');

const card = { balance: 2189.7, totalLimit: 5000, creditLimit: 5000, availableLimit: 2045.4 };
const pending = { accountId: 'card-a', type: 'EXPENSE', amount: 764.9, paid: false };

check('P30L3-j: the same card shows the same free limit whatever transactions the screen happens to have loaded', () => {
  const withPending = L.cardLimitFigures('card-a', card, [pending]);
  const withoutPending = L.cardLimitFigures('card-a', card, []);
  assert.equal(withPending.available, 2045.4);
  assert.equal(withoutPending.available, 2045.4);
  assert.deepEqual(withPending, withoutPending);
});

check('P30L3-k: the used limit and the percentage follow the server figure', () => {
  const f = L.cardLimitFigures('card-a', card, []);
  assert.equal(f.limit, 5000);
  assert.equal(f.totalDebt, 2954.6);
  assert.equal(Math.round(f.usagePercent * 100) / 100, 59.09);
});

check('P30L3-l: without the server figure (an older backend) the local calculation is the fallback', () => {
  const f = L.cardLimitFigures('card-a', { balance: 1000, totalLimit: 5000 }, [pending]);
  assert.equal(f.available, 3235.1);
});

check('P30L3-m: a card with no limit shows no free limit, and an overdrawn one shows zero, never negative', () => {
  assert.equal(L.cardLimitFigures('card-a', { balance: 100, availableLimit: 0 }, []).limit, 0);
  assert.equal(L.cardLimitFigures('card-a', { balance: 6000, totalLimit: 5000, availableLimit: 0 }, []).available, 0);
});

console.log('\n[P30 L3] screens and texts');

check('P30L3-n: the paying account field is on the card form (Cartões) and on the account form, under the same label', () => {
  assert.match(read('components/credit-cards/CreditCardFormFields.tsx'), /PayingAccountField/);
  const fields = read('components/accounts/CreditCardFields.tsx');
  assert.equal((fields.match(/<PayingAccountField/g) ?? []).length, 2, 'creation and edition');
  assert.doesNotMatch(fields, /Conta Bancária Vinculada/);
  const field = read('components/credit-cards/PayingAccountField.tsx');
  assert.match(field, /appPayingLabel/);
  assert.equal(AT.APP_TEXTS_PT.appPayingLabel, 'Conta que paga a fatura');
  const modal = read('components/CreditCardModal.tsx');
  assert.match(modal, /linkedAccountId/);
});

check('P30L3-o: the pay modal comes with the paying account, and the earlier-invoices line goes to the oldest open one', () => {
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /defaultAccountId=/);
  assert.match(page, /defaultPayingAccountId\(/);
  assert.match(page, /previousOpenMonthKey\(/);
  assert.match(page, /oldestOpenMonth/);
  assert.match(read('components/credit-cards/PayInvoiceDialog.tsx'), /defaultAccountId/);
});

check('P30L3-p: the Fluxo (one screen at every width, P47 #21) asks for the paying account of the cards that have none', () => {
  assert.match(read('pages/CashFlow.tsx'), /payerChoice=\{payerChoice\}/);
  assert.match(read('components/cashflow/MobileCashFlow.tsx'), /<PayerChoice/);
});

check('P30L3-q: the unused text "cardTotalDebt" is gone from the type and from every locale', () => {
  assert.doesNotMatch(read('context/I18nContext.tsx'), /cardTotalDebt/);
  for (const file of readdirSync(frontSrc('i18n')).filter((f) => f.endsWith('.json'))) {
    assert.doesNotMatch(read(`i18n/${file}`), /cardTotalDebt/, file);
  }
});

check('P30L3-r: over the limit the used limit is the real debt (the server balance), the percentage goes above 100 and the card is flagged', () => {
  const f = L.cardLimitFigures('card-a', { balance: 5600, totalLimit: 5000, availableLimit: 0 }, []);
  assert.equal(f.available, 0);
  assert.equal(f.totalDebt, 5600);
  assert.equal(f.usagePercent, 112);
  assert.equal(f.overLimit, true);
  // exactly at the limit is not above it; under it is not flagged
  assert.equal(L.cardLimitFigures('card-a', { balance: 5000, totalLimit: 5000, availableLimit: 0 }, []).overLimit, false);
  assert.equal(L.cardLimitFigures('card-a', card, []).overLimit, false);
  // loaded transactions never change it
  assert.deepEqual(L.cardLimitFigures('card-a', { balance: 5600, totalLimit: 5000, availableLimit: 0 }, [pending]), f);
});

check('P30L3-s: the screens warn "acima do limite" and do not cap the percentage', () => {
  assert.match(read('pages/CreditCards.tsx'), /overLimit/);
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /overLimit/);
  assert.equal(AT.APP_TEXTS_PT.appOverLimit, 'Acima do limite');
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /appOverLimit/);
});

console.log('\n[P30 L3] a paid invoice with earlier open ones: the card still owes');

// October 484.90 open, November 729.90 paid: looking at November
const paidNov = { state: 'paid', isPaid: true, statementTotal: 729.9, currentExpenses: 729.9, currentPayments: 729.9, invoiceAmount: 729.9, remainingToPay: 0, previousOpenAmount: 484.9, outstandingFromPrevious: 484.9, previousBalance: 484.9, debtTotal: 0, total: 484.9 };

check('P30L3-t: a paid invoice with 484.90 open in earlier ones shows a total debt of 484.90, not 0', () => {
  const v = S.buildInvoiceStatement(paidNov);
  assert.equal(v.debtTotal, 484.9);
  assert.equal(v.outstanding, 484.9);
});

check('P30L3-u: an open or closed invoice owes the earlier ones plus what is left of itself', () => {
  assert.equal(S.buildInvoiceStatement({ ...paidNov, state: 'closed', isPaid: false, currentPayments: 429.9, remainingToPay: 300, debtTotal: 784.9, total: 784.9 }).debtTotal, 784.9);
  assert.equal(S.buildInvoiceStatement({ ...paidNov, previousOpenAmount: 0, outstandingFromPrevious: 0, total: 0 }).debtTotal, 0);
});

check('P30L3-v: an older backend (no previousOpenAmount) keeps the old rule: paid owes nothing', () => {
  const { previousOpenAmount: _p, remainingToPay: _r, ...legacy } = paidNov;
  assert.equal(S.buildInvoiceStatement(legacy).debtTotal, 0);
});

check('P30L3-w: the big number of a paid invoice on the phone is the debt when earlier invoices are open, else the invoice amount', () => {
  assert.deepEqual(IP.paidInvoiceHeadline({ statementTotal: 729.9, debtTotal: 484.9 }), { amount: 484.9, caption: 'Dívida total do cartão' });
  assert.deepEqual(IP.paidInvoiceHeadline({ statementTotal: 729.9, debtTotal: 0 }), { amount: 729.9, caption: null });
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /paidInvoiceHeadline\(/);
});

console.log('\n[P30 L3] review: covered invoices, no undo without an own payment, paying above what is owed');

check('P30L3-x: an invoice paid by the payment of another month offers no undo and says which month paid it', () => {
  const covered = IP.mobileInvoiceAction({ state: 'paid', isPaid: true, amountToPay: 0, hasOwnPayment: false, coveredByMonths: ['2026-11'] });
  assert.deepEqual(covered, { kind: 'covered', label: 'Paga pelo pagamento da fatura de novembro/2026' });
  assert.deepEqual(IP.mobileInvoiceAction({ state: 'paid', isPaid: true, amountToPay: 0, hasOwnPayment: true }), { kind: 'undo' });
  // an older caller that does not say: the old behaviour
  assert.deepEqual(IP.mobileInvoiceAction({ state: 'paid', isPaid: true, amountToPay: 0 }), { kind: 'undo' });
  assert.equal(IP.coveredLabel(['2026-10', '2026-11']), 'Paga pelo pagamento da fatura de outubro/2026 e novembro/2026');
  assert.equal(IP.coveredLabel([]), 'Paga por um pagamento de outra fatura');
});

check('P30L3-y: paying above what the invoice and the earlier ones owe needs a confirmation that says how much becomes credit', () => {
  assert.equal(IP.excessOverOwed(1000, 700, 300), 0);
  assert.equal(IP.excessOverOwed(1000.01, 700, 300), 0.01);
  assert.equal(IP.excessOverOwed(1500, 700, 300), 500);
  assert.match(IP.excessLine(500), /R\$\s?500,00 a mais.*crédito no cartão/);
});

check('P30L3-z: the screens leave the pay and undo dialogs when the month or the card changes, and show the covered line', () => {
  const page = read('pages/CreditCards.tsx');
  assert.match(page, /setIsUndoModalOpen\(false\);[^}]*\}, \[selectedAccountId, selectedMonthKey\]/s);
  assert.match(page, /coveredByMonths/);
  assert.match(read('components/credit-cards/MobileCreditCards.tsx'), /coveredLabel|coveredByMonths/);
}); 
