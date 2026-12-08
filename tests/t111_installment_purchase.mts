import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P31 L1: the form sends the TOTAL of a purchase in installments and the server divides it. The client no longer divides
// the amount, no longer dates the installments and no longer pushes the first one a month ahead after the closing day.
// INSTALLMENT_PURCHASE_MODULE points at a mutated copy. Only invented data.
const modPath = process.env.INSTALLMENT_PURCHASE_MODULE || frontSrc('utils/installmentPurchase.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[installment purchase] utils/installmentPurchase.ts, context/TransactionsContext.tsx, hooks/api/useTransactions.ts');

const base = { accountId: 'acc-1', categoryName: 'GROCERIES', total: 100, installments: 3, date: new Date(2026, 11, 7), description: 'Loja Teste' };

check('the body carries the total, the count and the purchase day, never the installments', () => {
  const body = M.installmentPurchaseBody(base);
  assert.equal(body.amount, 100);
  assert.equal(body.installments, 3);
  assert.equal(body.date, '2026-12-07');
  assert.equal(body.accountId, 'acc-1');
  assert.equal(body.categoryName, 'GROCERIES');
  assert.equal(body.description, 'Loja Teste');
  assert.equal(body.transactions, undefined);
  assert.equal(body.installmentId, undefined);
  assert.equal(body.installmentNumber, undefined);
});

check('a purchase after the closing day keeps its own date (the card window decides the invoice, the date is not pushed)', () => {
  for (const day of [2, 3, 7, 28]) {
    assert.equal(M.installmentPurchaseBody({ ...base, date: new Date(2026, 11, day) }).date, `2026-12-${String(day).padStart(2, '0')}`);
  }
});

check('the total is sent as typed to the cent, not divided: 100,00 in 3 stays 100', () => {
  assert.equal(M.installmentPurchaseBody({ ...base, total: 100, installments: 3 }).amount, 100);
  assert.equal(M.installmentPurchaseBody({ ...base, total: 250.05, installments: 10 }).amount, 250.05);
  assert.equal(M.installmentPurchaseBody({ ...base, total: 0.1 + 0.2, installments: 3 }).amount, 0.3);
});

check('householdId, notes and paid only go when they exist', () => {
  const plain = M.installmentPurchaseBody(base);
  assert.deepEqual(Object.keys(plain).sort(), ['accountId', 'amount', 'categoryName', 'date', 'description', 'installments']);
  const full = M.installmentPurchaseBody({ ...base, householdId: 'hh-1', notes: 'n', paid: true });
  assert.equal(full.householdId, 'hh-1');
  assert.equal(full.notes, 'n');
  assert.equal(full.paid, true);
});

const context = read('context/TransactionsContext.tsx');
const start = context.indexOf('const createInstallments = useCallback');
const end = context.indexOf('// Process recurring transactions', start);
const createInstallments = context.slice(start, end);

check('createInstallments sends the body to the installments route and does not split, date or push', () => {
  assert.ok(start > 0 && end > start, 'createInstallments not found');
  assert.match(createInstallments, /createInstallmentPurchase\.mutateAsync\(/);
  assert.match(createInstallments, /installmentPurchaseBody\(/);
  assert.doesNotMatch(createInstallments, /transaction\.amount\s*\/\s*installments/, 'divides the amount on the client');
  assert.doesNotMatch(createInstallments, /addMonths\(/, 'moves dates on the client');
  assert.doesNotMatch(createInstallments, /effectiveClosingDay/, 'looks at the closing day on the client');
  assert.doesNotMatch(createInstallments, /batchCreateTransactions/, 'still writes the installments through the batch route');
  assert.doesNotMatch(createInstallments, /installmentNumber/, 'numbers the installments on the client');
});

check('the hook posts to /transactions/installments and refreshes transactions, accounts and the dashboard', () => {
  const hooks = read('hooks/api/useTransactions.ts');
  const from = hooks.indexOf('export function useCreateInstallmentPurchase');
  assert.ok(from > 0, 'useCreateInstallmentPurchase not found');
  const body = hooks.slice(from, hooks.indexOf('\nexport function', from + 10));
  assert.match(body, /apiClient\.post</);
  assert.ok(body.includes("'/transactions/installments'"), 'does not post to /transactions/installments');
  for (const key of ["'transactions'", "'accounts'", "'dashboard'"]) assert.ok(body.includes(`queryKey: [${key}`), `does not invalidate ${key}`);
});
