import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P36 L4: the screens read the one definition of money the server now sends (moneyInAccountsCents, cardDebt) and fall
// back to what they showed before when a route does not send it yet. Invented values only.
// MONEY_DEFINITIONS_MODULE points to a changed copy of utils/moneyDefinitions.ts (bite-checks).
const modPath = process.env.MONEY_DEFINITIONS_MODULE || frontSrc('utils/moneyDefinitions.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
const { homeTx } = await import(pathToFileURL(frontSrc('utils/homeTexts.ts')).href);

console.log('\n[uma conta so] utils/moneyDefinitions.ts');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;
const debt = (over: Record<string, unknown> = {}) => ({
  totalCents: 150_000,
  currentInvoiceCents: 30_000,
  currentInvoiceAmountCents: 40_000,
  previousOpenCents: 0,
  installmentInvoices: 4,
  lastMonth: '2027-03',
  cards: [
    { accountId: 'card-a', name: 'Cartão Alfa', totalCents: 100_000, currentInvoiceCents: 20_000, currentInvoiceMonth: '2026-12', dueDate: '2026-12-12', state: 'closed' },
    { accountId: 'card-b', name: 'Cartão Beta', totalCents: 50_000, currentInvoiceCents: 10_000, currentInvoiceMonth: '2027-01', dueDate: '2027-01-08', state: 'open' },
  ],
  ...over,
});
/** The contract before P36 L1 was reviewed: the cards carry no invoice month. */
const oldDebt = () => debt({ cards: [
  { accountId: 'card-a', name: 'Cartão Alfa', totalCents: 100_000, currentInvoiceCents: 20_000 },
  { accountId: 'card-b', name: 'Cartão Beta', totalCents: 50_000, currentInvoiceCents: 10_000 },
] });

// ---- dinheiro em conta ------------------------------------------------------------------------------------

check('moneyInAccounts: the number the server sends wins, even when it is zero or negative', () => {
  assert.equal(M.moneyInAccounts(1_484_400, 999), 1_484_400);
  assert.equal(M.moneyInAccounts(0, 999), 0);
  assert.equal(M.moneyInAccounts(-5_000, 999), -5_000);
});

check('moneyInAccounts: a route that does not send it yet (or sends junk) falls back to the old sum', () => {
  for (const missing of [undefined, null, Number.NaN, '123', {}]) assert.equal(M.moneyInAccounts(missing, 777), 777);
});

// ---- dívida do cartão ---------------------------------------------------------------------------------------

check('readCardDebt: a well-formed answer is kept; null, junk and a missing total are "not sent"', () => {
  assert.equal(M.readCardDebt(debt()).totalCents, 150_000);
  for (const bad of [null, undefined, 'x', 7, {}, { totalCents: 'a' }, { totalCents: Number.NaN }]) assert.equal(M.readCardDebt(bad), null);
});

check('readCardDebt: a partial answer is completed with zeros and no cards, never with undefined', () => {
  const d = M.readCardDebt({ totalCents: 10_000 });
  assert.equal(d.currentInvoiceCents, 0);
  assert.deepEqual(d.cards, []);
  assert.equal(d.lastMonth, null);
});

check('house line (new contract): "Faturas atuais R$ X · dívida total R$ Y", with no month name (the cards can be on different months)', () => {
  const tx = homeTx(null);
  const figures = M.debtFigures(M.readCardDebt(debt()), null);
  assert.equal(M.cardDebtLine(figures, '2026-12', money, tx), 'Faturas atuais R$ 300,00 · dívida total R$ 1500,00');
});

check('house line (old contract, cards without invoice month): the line it had, with the month of today', () => {
  const tx = homeTx(null);
  const figures = M.debtFigures(M.readCardDebt(oldDebt()), null);
  assert.equal(M.cardDebtLine(figures, '2026-12', money, tx), 'Fatura de dezembro R$ 300,00 · dívida total R$ 1500,00');
});

check('card line (new contract): the invoice of its own month and its due day; two cards, two months', () => {
  const tx = homeTx(null);
  const d = M.readCardDebt(debt());
  assert.equal(M.cardDebtLine(M.cardDebtOf(d, 'card-a'), '2026-12', money, tx), 'Fatura de dezembro R$ 200,00, vence 12/12 · dívida total R$ 1000,00');
  assert.equal(M.cardDebtLine(M.cardDebtOf(d, 'card-b'), '2026-12', money, tx), 'Fatura de janeiro R$ 100,00, vence 08/01 · dívida total R$ 500,00');
});

check('card line: when the invoice is the whole debt the total is not said twice; no due day, no "vence"', () => {
  const tx = homeTx(null);
  const d = M.readCardDebt(debt({ cards: [{ accountId: 'c', name: 'C', totalCents: 20_000, currentInvoiceCents: 20_000, currentInvoiceMonth: '2026-12', dueDate: null, state: 'open' }] }));
  assert.equal(M.cardDebtLine(M.cardDebtOf(d, 'c'), '2026-12', money, tx), 'Fatura de dezembro R$ 200,00');
});

check('card line: a card with no invoice to pay (month null) tells only its debt', () => {
  const tx = homeTx(null);
  const d = M.readCardDebt(debt({ cards: [{ accountId: 'c', name: 'C', totalCents: 30_000, currentInvoiceCents: 0, currentInvoiceMonth: null, dueDate: null, state: null }] }));
  assert.equal(M.cardDebtLine(M.cardDebtOf(d, 'c'), '2026-12', money, tx), 'Dívida total R$ 300,00');
});

check('card line (old contract): the line it had, with the month of today', () => {
  const tx = homeTx(null);
  const d = M.readCardDebt(oldDebt());
  assert.equal(M.cardDebtLine(M.cardDebtOf(d, 'card-a'), '2026-12', money, tx), 'Fatura de dezembro R$ 200,00 · dívida total R$ 1000,00');
});

check('cardDebtLine: a figure without scope (the old debt block of a route) keeps "fatura de <mes> ... · dívida total"', () => {
  const tx = homeTx(null);
  assert.equal(M.cardDebtLine({ invoiceCents: 30_000, totalCents: 150_000 }, '2026-12', money, tx), 'Fatura de dezembro R$ 300,00 · dívida total R$ 1500,00');
  assert.equal(M.cardDebtLine({ invoiceCents: 0, totalCents: 150_000 }, '2026-12', money, tx), 'Fatura de dezembro R$ 0,00 · dívida total R$ 1500,00');
});

check('cardDebtLine: without the invoice (old backend) only the total shows', () => {
  const tx = homeTx(null);
  assert.equal(M.cardDebtLine({ invoiceCents: null, totalCents: 150_000 }, '2026-12', money, tx), 'Dívida total R$ 1500,00');
});

check('cardDebtLine: nothing known is no line (the screen shows what it showed before)', () => {
  assert.equal(M.cardDebtLine(null, '2026-12', money, homeTx(null)), null);
});

check('debtFigures: cardDebt wins over the old number of the same route', () => {
  const f = M.debtFigures(M.readCardDebt(debt()), 99_999);
  assert.equal(f.totalCents, 150_000);
  assert.equal(f.invoiceCents, 30_000);
  assert.equal(f.scope, 'house');
});

check('debtFigures: without cardDebt the old number is the total and the invoice is unknown', () => {
  const f = M.debtFigures(null, 99_999);
  assert.equal(f.totalCents, 99_999);
  assert.equal(f.invoiceCents, null);
  assert.equal(M.debtFigures(null, null), null);
});

check('debtFigures: a zero old debt is a zero total, not "unknown"', () => {
  assert.equal(M.debtFigures(null, 0).totalCents, 0);
});

check('readCardDebt keeps the invoice month, due day and state of each card, and says whether the answer has them', () => {
  const d = M.readCardDebt(debt());
  assert.deepEqual([d.cards[0].currentInvoiceMonth, d.cards[0].dueDate, d.cards[0].state], ['2026-12', '2026-12-12', 'closed']);
  assert.equal(d.invoiceMonths, true);
  assert.equal(M.readCardDebt(oldDebt()).invoiceMonths, false);
  const junk = M.readCardDebt(debt({ cards: [{ accountId: 'c', name: 'C', totalCents: 1, currentInvoiceCents: 1, currentInvoiceMonth: 'x', dueDate: 5, state: 'weird' }] }));
  assert.deepEqual([junk.cards[0].currentInvoiceMonth, junk.cards[0].dueDate, junk.cards[0].state], [null, null, null]);
});

check('cardDebtOf: the figures of one card by its account id; unknown card or no cardDebt is null', () => {
  const d = M.readCardDebt(debt());
  const b = M.cardDebtOf(d, 'card-b');
  assert.deepEqual([b.totalCents, b.invoiceCents, b.scope, b.invoiceMonth, b.dueDate], [50_000, 10_000, 'card', '2027-01', '2027-01-08']);
  assert.equal(M.cardDebtOf(d, 'card-z'), null);
  assert.equal(M.cardDebtOf(null, 'card-a'), null);
});

check('the cards add up to the total of the household (the three screens show the same number)', () => {
  const d = M.readCardDebt(debt());
  assert.equal(d.cards.reduce((s: number, c: { totalCents: number }) => s + c.totalCents, 0), d.totalCents);
});

// ---- sobra do mês, a conta feita ------------------------------------------------------------------------------

const projected = (over: Record<string, unknown> = {}) => ({
  leftover: { incomeCents: 500_000, expenseCents: 300_000, cents: 200_000, percentOfIncome: 40, tone: 'positive' },
  reach: 'posted',
  postedIncomeCents: 400_000,
  postedExpenseCents: 250_000,
  addedIncomeCents: 100_000,
  addedExpenseCents: 50_000,
  ...over,
});

check('leftoverWorking: posted income and expense, what is still to come, and the result that adds up', () => {
  const rows = M.leftoverWorking(projected(), money, homeTx(null));
  assert.deepEqual(rows.map((r: { id: string }) => r.id), ['income', 'expense', 'incomeComing', 'expenseComing', 'result']);
  assert.deepEqual(rows.map((r: { cents: number }) => r.cents), [400_000, -250_000, 100_000, -50_000, 200_000]);
  assert.equal(rows.reduce((s: number, r: { id: string; cents: number }) => (r.id === 'result' ? s : s + r.cents), 0), rows[rows.length - 1].cents);
  assert.equal(rows[0].label, 'Receitas do mês');
  assert.equal(rows[4].label, 'Sobra do mês');
  assert.equal(rows[1].amount, '-R$ 2500,00');
});

check('leftoverWorking: lines for what is still to come only when there is something', () => {
  const rows = M.leftoverWorking(projected({ addedIncomeCents: 0, addedExpenseCents: 0, leftover: { incomeCents: 400_000, expenseCents: 250_000, cents: 150_000, percentOfIncome: 38, tone: 'positive' } }), money, homeTx(null));
  assert.deepEqual(rows.map((r: { id: string }) => r.id), ['income', 'expense', 'result']);
});

check('leftoverWorking: a negative leftover keeps its sign', () => {
  const rows = M.leftoverWorking(projected({ addedIncomeCents: 0, addedExpenseCents: 0, postedIncomeCents: 100_000, postedExpenseCents: 180_000, leftover: { incomeCents: 100_000, expenseCents: 180_000, cents: -80_000, percentOfIncome: -80, tone: 'negative' } }), money, homeTx(null));
  assert.equal(rows[rows.length - 1].cents, -80_000);
  assert.equal(rows[rows.length - 1].amount, '-R$ 800,00');
});

// ---- inglês -----------------------------------------------------------------------------------------------------

check('card and house lines in English', () => {
  const en = homeTx({ homeCardDebtLine: '{month} invoice {invoice} · total debt {total}', homeCardDebtHouse: 'Current bills {invoice} · total debt {total}', homeCardDebtInvoiceDue: '{month} invoice {invoice}, due {date}', homeCardDebtTotalSuffix: ' · total debt {total}' });
  const d = M.readCardDebt(debt());
  assert.equal(M.cardDebtLine(M.debtFigures(d, null), '2026-12', money, en), 'Current bills R$ 300,00 · total debt R$ 1500,00');
  assert.match(M.cardDebtLine(M.cardDebtOf(d, 'card-a'), '2026-12', money, en), /^.+ invoice R\$ 200,00, due .+ · total debt R\$ 1000,00$/);
  assert.match(M.cardDebtLine({ invoiceCents: 30_000, totalCents: 150_000 }, '2026-12', money, en), /^.+ invoice R\$ 300,00 · total debt R\$ 1500,00$/);
});

// ---- Cartões no computador ---------------------------------------------------------------------------------------

check('Cartões (one screen at every width, P47 #22): the debt lines read cardDebt from the summary of the accounts', () => {
  const page = readFileSync(frontSrc('pages/CreditCards.tsx'), 'utf8');
  assert.match(page, /useAccountsSummary\(householdId/);
  assert.match(page, /cardDebt=\{cardDebt\}/);
  assert.match(readFileSync(frontSrc('components/credit-cards/MobileCreditCards.tsx'), 'utf8'), /cardDebtOf\(cardDebt, selectedAccount\.id\)/);
});
