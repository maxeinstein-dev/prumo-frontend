import assert from 'node:assert/strict';
import { check, frontSrc } from './harness.mts';
import { pathToFileURL } from 'node:url';

// P33 L4: pure rules behind the add sheet (the screens are in tests/dialog-sim/entry-forms-scenarios.mjs). Invented data only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/addSheet.ts')).href);

console.log('\n[entry forms] utils/addSheet.ts');

const ACCOUNTS = [
  { id: 'main', type: 'CHECKING' },
  { id: 'card', type: 'CREDIT' },
  { id: 'cash', type: 'CASH' },
];

check('suggestedAccountId: an expense suggests the last account used for expenses, a card included', () => {
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'EXPENSE', ['card', 'main']), 'card');
});

check('suggestedAccountId: an income never suggests a card, even when the history holds one first', () => {
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'INCOME', ['card', 'cash']), 'cash');
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'INCOME', ['card']), 'main');
});

check('suggestedAccountId: a refund (income marked "É estorno") suggests like an expense, a card included; without the mark it does not', () => {
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'INCOME', ['card', 'main'], true), 'card', 'a refund on a card is the common case');
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'INCOME', ['card', 'main'], false), 'main');
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'EXPENSE', ['card', 'main'], true), 'card');
});

check('suggestedAccountId: without history, or with ids that no longer exist, the first fitting account', () => {
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'EXPENSE', []), 'main');
  assert.equal(S.suggestedAccountId(ACCOUNTS, 'EXPENSE', ['gone']), 'main');
  assert.equal(S.suggestedAccountId([{ id: 'card', type: 'CREDIT' }, { id: 'cash', type: 'CASH' }], 'INCOME', []), 'cash');
});

check('suggestedAccountId: only cards and an income gives no suggestion; no accounts gives none', () => {
  assert.equal(S.suggestedAccountId([{ id: 'card', type: 'CREDIT' }], 'INCOME', ['card']), '');
  assert.equal(S.suggestedAccountId([], 'EXPENSE', []), '');
});

check('sheetHasData: an amount, a description or a category counts; blanks do not', () => {
  assert.equal(S.sheetHasData({ amountCents: 0, description: '', category: '' }), false);
  assert.equal(S.sheetHasData({ amountCents: 0, description: '   ', category: '' }), false);
  assert.equal(S.sheetHasData({ amountCents: 1, description: '', category: '' }), true);
  assert.equal(S.sheetHasData({ amountCents: 0, description: 'x', category: '' }), true);
  assert.equal(S.sheetHasData({ amountCents: 0, description: '', category: 'GROCERIES' }), true);
});

check('summaryKind: Despesa, Receita, and an income marked "É estorno" reads Estorno', () => {
  assert.equal(S.summaryKind('EXPENSE', false), 'Despesa');
  assert.equal(S.summaryKind('INCOME', false), 'Receita');
  assert.equal(S.summaryKind('INCOME', true), 'Estorno');
});

check('summaryInvoiceLine: a card names the invoice by its closing day; another account has no invoice line', () => {
  const card = { type: 'CREDIT', closingDay: 25 };
  assert.equal(S.summaryInvoiceLine(card, new Date(2026, 11, 8)), 'Fatura de dezembro de 2026', 'before the closing day: this month');
  assert.equal(S.summaryInvoiceLine(card, new Date(2026, 11, 25)), 'Fatura de janeiro de 2027', 'the closing day starts the next invoice');
  assert.equal(S.summaryInvoiceLine(card, new Date(2026, 11, 31)), 'Fatura de janeiro de 2027');
  assert.equal(S.summaryInvoiceLine({ type: 'CREDIT' }, new Date(2026, 11, 8)), 'Fatura de dezembro de 2026', 'no closing day: the calendar month');
  assert.equal(S.summaryInvoiceLine({ type: 'CHECKING' }, new Date(2026, 11, 8)), null);
  assert.equal(S.summaryInvoiceLine(undefined, new Date(2026, 11, 8)), null);
});
