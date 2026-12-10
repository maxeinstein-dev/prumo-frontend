import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P36 L4b: "Saldo desde" of an account (openingBalanceDate) and the signed amount of a statement row (accountAmount).
// Invented values only. ACCOUNT_OPENING_MODULE / STATEMENT_AMOUNT_MODULE point to changed copies (bite-checks).
const open: any = await import(pathToFileURL(process.env.ACCOUNT_OPENING_MODULE || frontSrc('utils/accountOpeningDate.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const amt: any = await import(pathToFileURL(process.env.STATEMENT_AMOUNT_MODULE || frontSrc('utils/statementAmount.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any

console.log('\n[saldo desde e extrato] utils/accountOpeningDate.ts, utils/statementAmount.ts');

// ---- Saldo desde -------------------------------------------------------------------------------------------

check('readOpeningDate: the server sends an ISO at midnight UTC; the screen uses its first 10 characters', () => {
  assert.equal(open.readOpeningDate('2026-11-05T00:00:00.000Z'), '2026-11-05');
  assert.equal(open.readOpeningDate('2026-11-05'), '2026-11-05');
});

check('readOpeningDate: absent, null or junk is "no date"', () => {
  for (const v of [undefined, null, '', 'ontem', 20261105, '2026-13-45x']) assert.equal(open.readOpeningDate(v), null);
});

check('openingDatePayload (create): a date is sent as openingBalanceDate; none sends nothing', () => {
  assert.deepEqual(open.openingDatePayload({ mode: 'create', isCredit: false, value: '2026-11-05', current: null }), { openingBalanceDate: '2026-11-05' });
  assert.deepEqual(open.openingDatePayload({ mode: 'create', isCredit: false, value: null, current: null }), {});
});

check('openingDatePayload: a card has no "saldo desde"', () => {
  assert.deepEqual(open.openingDatePayload({ mode: 'create', isCredit: true, value: '2026-11-05', current: null }), {});
  assert.deepEqual(open.openingDatePayload({ mode: 'edit', isCredit: true, value: null, current: '2026-11-05' }), {});
});

check('openingDatePayload (edit): a changed date is sent, a cleared one is null, an unchanged one is not sent', () => {
  assert.deepEqual(open.openingDatePayload({ mode: 'edit', isCredit: false, value: '2026-12-01', current: '2026-11-05' }), { openingBalanceDate: '2026-12-01' });
  assert.deepEqual(open.openingDatePayload({ mode: 'edit', isCredit: false, value: null, current: '2026-11-05' }), { openingBalanceDate: null });
  assert.deepEqual(open.openingDatePayload({ mode: 'edit', isCredit: false, value: '2026-11-05', current: '2026-11-05' }), {});
  assert.deepEqual(open.openingDatePayload({ mode: 'edit', isCredit: false, value: null, current: null }), {});
});

check('the account form chain forwards openingBalanceDate to the API (create and update)', () => {
  const ctx = readFileSync(frontSrc('context/TransactionsContext.tsx'), 'utf8');
  assert.match(ctx, /openingBalanceDate: account\.openingBalanceDate/);
  assert.match(readFileSync(frontSrc('hooks/api/useAccounts.ts'), 'utf8'), /openingBalanceDate\?: string/);
  assert.match(readFileSync(frontSrc('components/AccountModal.tsx'), 'utf8'), /openingDatePayload\(/);
});

// ---- extrato com transferência ---------------------------------------------------------------------------

check('statementAmount: a row with accountAmount shows its sign and the colour of the money leaving or entering that account', () => {
  assert.deepEqual(amt.statementAmount({ type: 'TRANSFER', amount: 100, accountAmount: -100 }), { sign: '-', tone: 'out', value: 100 });
  assert.deepEqual(amt.statementAmount({ type: 'TRANSFER', amount: 25, accountAmount: 25 }), { sign: '+', tone: 'in', value: 25 });
});

check('statementAmount: a row without accountAmount stays as it was (income +, expense -, transfer neutral)', () => {
  assert.deepEqual(amt.statementAmount({ type: 'INCOME', amount: 10 }), { sign: '+', tone: 'in', value: 10 });
  assert.deepEqual(amt.statementAmount({ type: 'EXPENSE', amount: 10 }), { sign: '-', tone: 'out', value: 10 });
  assert.deepEqual(amt.statementAmount({ type: 'TRANSFER', amount: 10 }), { sign: '', tone: 'transfer', value: 10 });
  assert.deepEqual(amt.statementAmount({ type: 'ALLOCATION', amount: -10 }), { sign: '', tone: 'transfer', value: 10 });
});

check('statementAmount: a junk accountAmount is ignored; zero is neutral', () => {
  assert.equal(amt.statementAmount({ type: 'TRANSFER', amount: 10, accountAmount: Number.NaN }).tone, 'transfer');
  assert.equal(amt.statementAmount({ type: 'TRANSFER', amount: 0, accountAmount: 0 }).tone, 'transfer');
});

check('the statement of the account reads accountAmount from the API and the row shows it', () => {
  assert.match(readFileSync(frontSrc('pages/Accounts.tsx'), 'utf8'), /accountAmount/);
  assert.match(readFileSync(frontSrc('components/transactions/TransactionItem.tsx'), 'utf8'), /statementAmount\(/);
});
