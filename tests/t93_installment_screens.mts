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

const series = (n: number, extra: Record<string, unknown> = {}) =>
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

check('seriesToDelete: "only this" is one id; "following" is this and the later numbers; "all" is every installment', () => {
  const rows = [...series(4), { id: 'x1', installmentId: 'inst:b', installmentNumber: 3, totalInstallments: 4 }, { id: 'solo' }];
  const current = rows[1]; // 2/4
  assert.deepEqual(M.seriesToDelete(rows, current, 'one'), ['p2']);
  assert.deepEqual(M.seriesToDelete(rows, current, 'following'), ['p2', 'p3', 'p4']);
  assert.deepEqual(M.seriesToDelete(rows, current, 'all'), ['p1', 'p2', 'p3', 'p4']);
});

check('seriesToDelete: rows in any order come back by installment number, never another purchase', () => {
  const s = series(3);
  const rows = [s[2], s[0], { id: 'other', installmentId: 'inst:b', installmentNumber: 2, totalInstallments: 3 }, s[1]];
  assert.deepEqual(M.seriesToDelete(rows, rows[1], 'all'), ['p1', 'p2', 'p3']);
});

check('seriesToDelete: a row with no installmentId can only be deleted alone', () => {
  const lone = { id: 'solo', installmentNumber: 1, totalInstallments: 3 };
  assert.deepEqual(M.seriesToDelete([lone, ...series(3)], lone, 'all'), ['solo']);
  assert.deepEqual(M.seriesToDelete([lone], lone, 'following'), ['solo']);
});

check('deleteScopes: the options the dialog offers (no "following" on the first or the last, it would repeat another one)', () => {
  assert.deepEqual(M.deleteScopes(1, 3), ['one', 'all']);
  assert.deepEqual(M.deleteScopes(2, 3), ['one', 'following', 'all']);
  assert.deepEqual(M.deleteScopes(3, 3), ['one', 'all']);
  assert.deepEqual(M.deleteScopes(undefined, undefined), ['one']);
});

check('seriesWindow: wide enough to reach every installment from any of them, in whole months', () => {
  const w = M.seriesWindow({ date: '2026-05-10', installmentNumber: 3, totalInstallments: 6 });
  assert.equal(w.startDate, '2026-02-01'); // 2 earlier installments, one month of margin
  assert.equal(w.endDate, '2026-09-30'); // 3 later installments, one month of margin
  const w2 = M.seriesWindow({ date: '2026-12-31', installmentNumber: 1, totalInstallments: 3 });
  assert.equal(w2.endDate, '2027-03-31');
});

await checkAsync('deleteInstallments: one call per id, in order, and the first failure stops the rest and says what was done', async () => {
  const calls: string[] = [];
  const ok = await M.deleteInstallments(['a', 'b', 'c'], async (id: string) => { calls.push(id); });
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.deepEqual(ok, { deleted: ['a', 'b', 'c'], failedId: null, error: null });
  const calls2: string[] = [];
  const bad = await M.deleteInstallments(['a', 'b', 'c'], async (id: string) => { calls2.push(id); if (id === 'b') throw new Error('falhou'); });
  assert.deepEqual(calls2, ['a', 'b']);
  assert.equal(bad.failedId, 'b');
  assert.deepEqual(bad.deleted, ['a']);
  assert.equal(bad.error.message, 'falhou');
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

// ---- the whole operation: fetch the series, delete each installment with the delete that already exists ----------------
// A fake card: limit in cents; every installment holds its amount of it; deleting one gives it back.
function fakeCard(amountsCents: number[]) {
  const rows = amountsCents.map((cents, i) => ({
    id: `q${i + 1}`, installmentId: 'inst:z', installmentNumber: i + 1, totalInstallments: amountsCents.length,
    amountCents: cents, date: `2026-${String(i + 1).padStart(2, '0')}-10`, accountId: 'card-1',
  }));
  // another purchase of the same card, which must survive
  rows.push({ id: 'other', installmentId: 'inst:y', installmentNumber: 1, totalInstallments: 2, amountCents: 5000, date: '2026-02-12', accountId: 'card-1' });
  const state = { rows, limitCents: 100000 - rows.reduce((a, r) => a + r.amountCents, 0), pageCalls: [] as Record<string, unknown>[], deleteCalls: [] as string[] };
  return {
    state,
    startLimit: state.limitCents + rows.reduce((a, r) => a + r.amountCents, 0),
    // pages of 2 rows, to prove the whole window is read
    getPage: async (params: Record<string, unknown>) => {
      state.pageCalls.push(params);
      const inWindow = state.rows.filter((r) => r.date >= String(params.startDate) && r.date <= String(params.endDate) && r.accountId === params.accountId);
      const from = params.cursor ? Number(params.cursor) : 0;
      const slice = inWindow.slice(from, from + 2);
      return { data: slice, pagination: { hasMore: from + 2 < inWindow.length, nextCursor: from + 2 < inWindow.length ? String(from + 2) : null } };
    },
    deleteOne: async (id: string) => {
      state.deleteCalls.push(id);
      const at = state.rows.findIndex((r) => r.id === id);
      assert.notEqual(at, -1, `delete of an unknown id ${id}`);
      state.limitCents += state.rows[at].amountCents;
      state.rows.splice(at, 1);
    },
  };
}

await checkAsync('deleteInstallmentScope "all" from the middle: every installment goes, the other purchase stays, the limit comes back exactly', async () => {
  const card = fakeCard([3334, 3333, 3333]);
  const total = 3334 + 3333 + 3333;
  const mid = card.state.rows[1];
  const result = await M.deleteInstallmentScope({ current: mid, scope: 'all', getPage: card.getPage, deleteOne: card.deleteOne, householdId: 'h1' });
  assert.deepEqual(card.state.deleteCalls, ['q1', 'q2', 'q3']);
  assert.deepEqual(result.deleted, ['q1', 'q2', 'q3']);
  assert.equal(card.state.limitCents, card.startLimit - 5000, 'only the other purchase still holds the limit');
  assert.deepEqual(card.state.rows.map((r) => r.id), ['other']);
  assert.equal(total, 10000);
  assert.equal(card.state.pageCalls[0].accountId, 'card-1');
  assert.equal(card.state.pageCalls[0].householdId, 'h1');
  assert.ok(card.state.pageCalls.length >= 2, 'the pages of the window were followed to the end');
});

await checkAsync('deleteInstallmentScope "following": this one and the later ones, the earlier ones stay', async () => {
  const card = fakeCard([2000, 2000, 2000, 2000]);
  const result = await M.deleteInstallmentScope({ current: card.state.rows[1], scope: 'following', getPage: card.getPage, deleteOne: card.deleteOne });
  assert.deepEqual(result.deleted, ['q2', 'q3', 'q4']);
  assert.deepEqual(card.state.rows.map((r) => r.id), ['q1', 'other']);
  assert.equal(card.state.limitCents, card.startLimit - 2000 - 5000);
});

await checkAsync('deleteInstallmentScope "one": a single delete and no search at all', async () => {
  const card = fakeCard([2000, 2000, 2000]);
  const result = await M.deleteInstallmentScope({ current: card.state.rows[2], scope: 'one', getPage: card.getPage, deleteOne: card.deleteOne });
  assert.deepEqual(result.deleted, ['q3']);
  assert.equal(card.state.pageCalls.length, 0);
});

await checkAsync('deleteInstallmentScope: a failure in the middle stops there and reports what was already deleted', async () => {
  const card = fakeCard([2000, 2000, 2000]);
  const failing = async (id: string) => { if (id === 'q2') throw new Error('rede caiu'); await card.deleteOne(id); };
  const result = await M.deleteInstallmentScope({ current: card.state.rows[0], scope: 'all', getPage: card.getPage, deleteOne: failing });
  assert.deepEqual(result.deleted, ['q1']);
  assert.equal(result.failedId, 'q2');
  assert.equal(result.error.message, 'rede caiu');
  assert.deepEqual(card.state.rows.map((r) => r.id), ['q2', 'q3', 'other']);
});

await checkAsync('deleteInstallmentScope: the row on screen is always deleted, even when the search does not return it', async () => {
  const card = fakeCard([2000, 2000]);
  const emptySearch = async () => ({ data: [], pagination: { hasMore: false, nextCursor: null } });
  const result = await M.deleteInstallmentScope({ current: card.state.rows[0], scope: 'all', getPage: emptySearch, deleteOne: card.deleteOne });
  assert.deepEqual(result.deleted, ['q1']);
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
