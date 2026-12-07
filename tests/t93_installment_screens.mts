import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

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

check('deleteInstallments: one call per id, in order, and the first failure stops the rest and says what was done', async () => {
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
