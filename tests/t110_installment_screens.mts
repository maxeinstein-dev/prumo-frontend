import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P31 L4: what the screens say about an installment. "2/3" in the row, the three ways of deleting a series, the
// preview before saving (same division as the server: cents, the rest on the first). INSTALLMENT_SCREENS_MODULE points
// at a mutated copy. Only invented data.
const modPath = process.env.INSTALLMENT_SCREENS_MODULE || frontSrc('utils/installmentScreens.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);

console.log('\n[installment screens] utils/installmentScreens.ts');

const _series = (n: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, installmentId: 'inst:a', installmentNumber: i + 1, totalInstallments: n, date: `2026-0${i + 1}-10`, ...extra }));

check('installmentTag: "2/3" for an installment, nothing for a single purchase or a broken number', () => {
  assert.equal(M.installmentTag(2, 3), '2/3');
  assert.equal(M.installmentTag(1, 12), '1/12');
  assert.equal(M.installmentTag(undefined, undefined), null);
  assert.equal(M.installmentTag(1, 1), null);
  assert.equal(M.installmentTag(4, 3), null);
  assert.equal(M.installmentTag(0, 3), null);
});

check('describeInstallment: the description with its number, once', () => {
  assert.equal(M.describeInstallment('Loja Teste', 2, 3), 'Loja Teste (2/3)');
  assert.equal(M.describeInstallment('Loja Teste 2/3', 2, 3), 'Loja Teste 2/3');
  assert.equal(M.describeInstallment('Loja Teste (2/3)', 2, 3), 'Loja Teste (2/3)');
  assert.equal(M.describeInstallment('Loja Teste', undefined, undefined), 'Loja Teste');
  assert.equal(M.describeInstallment('', 2, 3), '(2/3)');
});

check('deleteScopes: the options the dialog offers (no "following" on the first or the last, it would repeat another one)', () => {
  assert.deepEqual(M.deleteScopes(1, 3), ['one', 'all']);
  assert.deepEqual(M.deleteScopes(2, 3), ['one', 'following', 'all']);
  assert.deepEqual(M.deleteScopes(3, 3), ['one', 'all']);
  assert.deepEqual(M.deleteScopes(undefined, undefined), ['one']);
});

check('installmentAmountsCents: the same division as the server (cents, the rest on the first)', () => {
  assert.deepEqual(M.installmentAmountsCents(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(M.installmentAmountsCents(25005, 10), [2505, 2500, 2500, 2500, 2500, 2500, 2500, 2500, 2500, 2500]);
  assert.deepEqual(M.installmentAmountsCents(50000, 6), [8335, 8333, 8333, 8333, 8333, 8333]);
  for (const [total, n] of [[10000, 3], [25005, 10], [50000, 6], [1, 3], [18836, 3]]) {
    assert.equal(M.installmentAmountsCents(total, n).reduce((a: number, b: number) => a + b, 0), total);
  }
});

check('invoiceMonthOf: the closing day starts the next invoice (closing 3: 02/12 is December, 03/12 and 07/12 are January)', () => {
  assert.equal(M.invoiceMonthOf('2026-12-02', 3), '2026-12');
  assert.equal(M.invoiceMonthOf('2026-12-03', 3), '2027-01');
  assert.equal(M.invoiceMonthOf('2026-12-07', 3), '2027-01');
  assert.equal(M.invoiceMonthOf('2026-12-31', 3), '2027-01');
  assert.equal(M.invoiceMonthOf('2026-12-07', null), '2026-12'); // no closing day: the calendar month
});

check('invoiceMonthOf: a closing day past the end of a short month closes on its last day', () => {
  assert.equal(M.invoiceMonthOf('2027-02-27', 30), '2027-02');
  assert.equal(M.invoiceMonthOf('2027-02-28', 30), '2027-03');
});

check('installmentPreview: "3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de janeiro" for 100,00 on 07/12 with closing day 3', () => {
  const p = M.installmentPreview({ total: 100, installments: 3, date: '2026-12-07', closingDay: 3 });
  assert.equal(p.text, '3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de janeiro');
  assert.deepEqual(p.amounts, [33.34, 33.33, 33.33]);
  assert.equal(p.firstInvoice, '2027-01');
});

check('installmentPreview: equal installments say it once; before the closing the first goes to the same month', () => {
  assert.equal(M.installmentPreview({ total: 300, installments: 3, date: '2026-12-02', closingDay: 3 }).text, '3x de R$ 100,00, primeira na fatura de dezembro');
});

check('installmentPreview: a long series does not list every amount', () => {
  assert.equal(M.installmentPreview({ total: 250.05, installments: 10, date: '2026-12-02', closingDay: 3 }).text,
    '10x: R$ 25,05 na primeira e R$ 25,00 nas outras 9, primeira na fatura de dezembro');
});

check('installmentPreview: without the invoice only the amounts (the card is unknown)', () => {
  const p = M.installmentPreview({ total: 100, installments: 3, date: '2026-12-07', closingDay: undefined, withInvoice: false });
  assert.equal(p.text, '3x de R$ 33,34 + 33,33 + 33,33');
  assert.equal(p.firstInvoice, null);
});

check('installmentPreview: nothing to say for one installment, an empty total or no date', () => {
  assert.equal(M.installmentPreview({ total: 100, installments: 1, date: '2026-12-07', closingDay: 3 }), null);
  assert.equal(M.installmentPreview({ total: 0, installments: 3, date: '2026-12-07', closingDay: 3 }), null);
  assert.equal(M.installmentPreview({ total: 100, installments: 3, date: '', closingDay: 3 }), null);
  assert.equal(M.installmentPreview({ total: 100, installments: Number.NaN, date: '2026-12-07', closingDay: 3 }), null);
});

// ---- the whole operation: ONE call to the server for a series (P31 L4b), the plain delete for one installment ---------------
// A fake server with the contract of DELETE /transactions/installments/:installmentId?fromNumber=N: all or from N on, atomic.
function fakeServer(amountsCents: number[], opts: { failSeries?: boolean } = {}) {
  const rows = amountsCents.map((cents, i) => ({ id: `q${i + 1}`, installmentId: 'inst:z', installmentNumber: i + 1, amountCents: cents }));
  rows.push({ id: 'other', installmentId: 'inst:y', installmentNumber: 1, amountCents: 5000 });
  const calls: Array<{ kind: 'one' | 'series'; id: string; from?: number }> = [];
  return {
    rows,
    calls,
    deleteOne: async (id: string) => {
      calls.push({ kind: 'one', id });
      rows.splice(rows.findIndex((r) => r.id === id), 1);
    },
    deleteSeries: async (installmentId: string, fromNumber?: number) => {
      calls.push({ kind: 'series', id: installmentId, from: fromNumber });
      if (opts.failSeries) throw new Error('rede caiu'); // atomic: nothing was deleted
      const gone = rows.filter((r) => r.installmentId === installmentId && (fromNumber === undefined || r.installmentNumber >= fromNumber));
      for (const row of gone) rows.splice(rows.indexOf(row), 1);
      return { installmentId, deletedIds: gone.map((r) => r.id) };
    },
  };
}
const target = (n: number, extra: Record<string, unknown> = {}) => ({ id: `q${n}`, installmentId: 'inst:z', installmentNumber: n, totalInstallments: 3, date: '2026-01-10', ...extra });

await checkAsync('deleteInstallmentScope "all": ONE call to the series route, no search, no delete per installment', async () => {
  const server = fakeServer([3334, 3333, 3333]);
  const result = await M.deleteInstallmentScope({ current: target(2), scope: 'all', deleteOne: server.deleteOne, deleteSeries: server.deleteSeries });
  assert.deepEqual(server.calls, [{ kind: 'series', id: 'inst:z', from: undefined }]);
  assert.deepEqual(result, { deleted: ['q1', 'q2', 'q3'], error: null });
  assert.deepEqual(server.rows.map((r) => r.id), ['other']);
});

await checkAsync('deleteInstallmentScope "following": ONE call with the number of this installment', async () => {
  const server = fakeServer([2000, 2000, 2000, 2000]);
  const result = await M.deleteInstallmentScope({ current: target(2, { totalInstallments: 4 }), scope: 'following', deleteOne: server.deleteOne, deleteSeries: server.deleteSeries });
  assert.deepEqual(server.calls, [{ kind: 'series', id: 'inst:z', from: 2 }]);
  assert.deepEqual(result.deleted, ['q2', 'q3', 'q4']);
  assert.deepEqual(server.rows.map((r) => r.id), ['q1', 'other']);
});

await checkAsync('deleteInstallmentScope "one": the plain delete of that row, the series route is not touched', async () => {
  const server = fakeServer([2000, 2000, 2000]);
  const result = await M.deleteInstallmentScope({ current: target(3), scope: 'one', deleteOne: server.deleteOne, deleteSeries: server.deleteSeries });
  assert.deepEqual(server.calls, [{ kind: 'one', id: 'q3' }]);
  assert.deepEqual(result.deleted, ['q3']);
});

await checkAsync('deleteInstallmentScope: a row with no installmentId can only go alone ("one"); "all" and "following" are an error and delete nothing', async () => {
  const server = fakeServer([2000]);
  const alone = await M.deleteInstallmentScope({ current: { id: 'q1', date: '2026-01-10' }, scope: 'one', deleteOne: server.deleteOne, deleteSeries: server.deleteSeries });
  assert.deepEqual(server.calls, [{ kind: 'one', id: 'q1' }]);
  assert.deepEqual(alone.deleted, ['q1']);
  for (const scope of ['all', 'following']) {
    const other = fakeServer([2000, 2000]);
    const result = await M.deleteInstallmentScope({ current: { id: 'q1', date: '2026-01-10' }, scope, deleteOne: other.deleteOne, deleteSeries: other.deleteSeries });
    assert.deepEqual(other.calls, [], `${scope}: no call of any kind`);
    assert.deepEqual(result.deleted, []);
    assert.ok(result.error instanceof Error, `${scope}: an error comes back`);
    assert.equal(other.rows.length, 3);
  }
  // "following" with the series id but no number cannot be placed in the series either
  const noNumber = fakeServer([2000, 2000]);
  const result = await M.deleteInstallmentScope({ current: { id: 'q2', installmentId: 'inst:z', date: '2026-01-10' }, scope: 'following', deleteOne: noNumber.deleteOne, deleteSeries: noNumber.deleteSeries });
  assert.deepEqual(noNumber.calls, []);
  assert.ok(result.error instanceof Error);
});

await checkAsync('deleteInstallmentScope: when the server fails nothing was deleted and the error comes back whole', async () => {
  const server = fakeServer([2000, 2000, 2000], { failSeries: true });
  const result = await M.deleteInstallmentScope({ current: target(1), scope: 'all', deleteOne: server.deleteOne, deleteSeries: server.deleteSeries });
  assert.equal(server.calls.length, 1, 'no second attempt, no delete per installment');
  assert.deepEqual(result.deleted, []);
  assert.equal(result.error.message, 'rede caiu');
  assert.equal(server.rows.length, 4);
});

// ---- installments of the series that sit in closed invoices (the warning of the delete dialog) --------------------------
check('closedInvoiceCounts: installment j sits in the invoice of this one + (j - n); the ones before the open invoice are closed', () => {
  // card closing on the 3rd, today 07/12/2026: the open invoice is January 2027. This is installment 2 of 4, bought in
  // October (invoice of November): installments 1, 2 and 3 are in October, November and December (closed), 4 is in January.
  const input = { date: '2026-10-10', number: 2, total: 4, closingDay: 3, today: '2026-12-07' };
  assert.deepEqual(M.closedInvoiceCounts(input), { following: 2, all: 3 });
  // everything still ahead: nothing to warn about
  assert.deepEqual(M.closedInvoiceCounts({ ...input, date: '2027-02-10', today: '2026-12-07' }), { following: 0, all: 0 });
  // the installment of the open invoice is not closed
  assert.deepEqual(M.closedInvoiceCounts({ date: '2027-01-10', number: 1, total: 3, closingDay: 3, today: '2026-12-07' }), { following: 0, all: 0 });
  // not an installment: nothing
  assert.deepEqual(M.closedInvoiceCounts({ date: '2026-10-10', number: null, total: null, closingDay: 3, today: '2026-12-07' }), { following: 0, all: 0 });
});

check('closedInvoiceWarning: "2 parcelas já estão em faturas fechadas" (one: "1 parcela já está em fatura fechada"), nothing for zero', () => {
  assert.equal(M.closedInvoiceWarning(2, { one: '{n} parcela já está em fatura fechada', many: '{n} parcelas já estão em faturas fechadas' }), '2 parcelas já estão em faturas fechadas');
  assert.equal(M.closedInvoiceWarning(1, { one: '{n} parcela já está em fatura fechada', many: '{n} parcelas já estão em faturas fechadas' }), '1 parcela já está em fatura fechada');
  assert.equal(M.closedInvoiceWarning(0, { one: 'x', many: 'y' }), null);
});

// ---- wiring guards: the screens use the rules above ---------------------------------------------------------------------
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

check('the Extrato row name carries the installment number (desktop list and mobile Extrato share the formatter)', () => {
  const page = read('pages/Transactions.tsx');
  const formatter = page.slice(page.indexOf('const formatTransactionDescription'), page.indexOf('const handleAdd'));
  assert.match(formatter, /return describeInstallment\(transaction\.description \|\| t\.noDescription \|\| '', transaction\.installmentNumber, transaction\.totalInstallments\)/);
  assert.match(page, /name: formatTransactionDescription\(tx\)/, 'the mobile Extrato row name comes from the same formatter');
});

check('the Extrato and the card screen ask what to delete for an installment, with the dialog that names it', () => {
  for (const rel of ['pages/Transactions.tsx', 'pages/CreditCards.tsx']) {
    const page = read(rel);
    assert.match(page, /useInstallmentDelete\(/, `${rel} uses the delete flow`);
    assert.match(page, /<InstallmentDeleteModal/, `${rel} renders the dialog`);
    assert.match(page, /askInstallmentDelete\(/, `${rel} opens it for an installment`);
    assert.doesNotMatch(page, /onDeleteOnly|handleDeleteSubsequent/, `${rel} no longer deletes only the rows it has loaded`);
  }
});

check('installmentSeriesPath: the route of the series carries the household, and fromNumber only when asked', () => {
  assert.equal(M.installmentSeriesPath('ofx:abc', { householdId: 'h1' }), '/transactions/installments/ofx%3Aabc?householdId=h1');
  assert.equal(M.installmentSeriesPath('inst:z', { householdId: 'h1', fromNumber: 2 }), '/transactions/installments/inst%3Az?householdId=h1&fromNumber=2');
  assert.equal(M.installmentSeriesPath('inst:z', { fromNumber: 3 }), '/transactions/installments/inst%3Az?fromNumber=3');
  assert.equal(M.installmentSeriesPath('inst:z', {}), '/transactions/installments/inst%3Az');
});

check('the delete flow makes one call to the series route: no window read, no loop of deletes', () => {
  const hook = read('hooks/useInstallmentDelete.ts');
  assert.match(hook, /useDeleteInstallmentSeries\(/);
  assert.doesNotMatch(hook, /apiClient\.get|getPage|seriesWindow|deleteInstallments/, 'the hook no longer reads the rows of the card');
  const api = read('hooks/api/useTransactions.ts');
  // P48 ticket 03: the choice about the linked refunds goes along too, once asked
  assert.match(api, /installmentSeriesPath\(installmentId, \{ householdId, fromNumber, refunds \}\)/);
  assert.match(hook, /deleteSeries\(\{ installmentId, householdId, fromNumber, refunds: choice \}\)/, 'the hook sends the household');
  const screens = read('utils/installmentScreens.ts');
  assert.doesNotMatch(screens, /seriesWindow|seriesToDelete|deleteInstallments\b/, 'the helpers of the loop are gone');
});

check('the transaction form shows the preview under the installments field, with the card closing day and not for a recurrence', () => {
  const form = read('components/TransactionModal.tsx');
  const at = form.indexOf('<InstallmentPreviewNote');
  assert.ok(at > form.indexOf('<InstallmentsField'), 'the note comes after the installments field');
  const block = form.slice(form.lastIndexOf('{!isRecurring', at), at + 400);
  assert.match(block, /!isRecurring/);
  assert.match(block, /effectiveClosingDay\(/);
  assert.match(block, /watch\('installments'\)/);
});

// ---- "Parcelar, repetir ou dividir": the button says only what the full form offers for the account (decision 3) -------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Sheet: any = await import(pathToFileURL(frontSrc('utils/addSheet.ts')).href);

check('fullFormOffers: installments only on a credit card; a recurrence on any account', () => {
  assert.deepEqual(Sheet.fullFormOffers('CREDIT'), { installments: true, recurring: true });
  for (const type of ['CHECKING', 'SAVINGS', 'CASH', undefined]) {
    assert.deepEqual(Sheet.fullFormOffers(type), { installments: false, recurring: true }, String(type));
  }
});

check('fullFormLabel: the card keeps "Parcelar, repetir ou dividir"; a bank account says only "Repetir"', () => {
  assert.equal(Sheet.fullFormLabel('CREDIT'), 'Parcelar, repetir ou dividir');
  assert.equal(Sheet.fullFormLabel('CHECKING'), 'Repetir');
  assert.equal(Sheet.fullFormLabel('CASH'), 'Repetir');
});

check('the sheet button and the form read the same rule, so the label cannot promise what the form does not show', () => {
  const sheet = read('components/mobile/AddTransactionSheet.tsx');
  assert.match(sheet, /fullFormLabel\(/);
  assert.doesNotMatch(sheet, /^\s*Parcelar, repetir ou dividir\s*$/m, 'no fixed text on the button');
  const form = read('components/TransactionModal.tsx');
  assert.match(form, /fullFormOffers\(/);
  assert.match(form, /offers\.installments/);
  assert.match(form, /offers\.recurring/);
});
