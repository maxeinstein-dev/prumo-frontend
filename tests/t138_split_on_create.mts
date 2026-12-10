import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P37 L3: the split chosen in the quick sheet ("Metade com <pessoa>") goes to the full form and is sent with the
// purchase, on every installment. Pure part: the prefill the sheet hands over and the PUT body of the split.
// DEFAULT_SPLIT_MODULE / ADD_SHEET_MODULE point at mutated copies. Invented data only.
const splitPath = process.env.DEFAULT_SPLIT_MODULE || frontSrc('utils/defaultSplit.ts');
const sheetPath = process.env.ADD_SHEET_MODULE || frontSrc('utils/addSheet.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(splitPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(sheetPath).href);

console.log('\n[split on create] P37 L3');

const ANA = { id: 'p-ana', name: 'Ana Teste', isActive: true };
const sheet = { type: 'EXPENSE', amountCents: 9000, description: 'Mercado', category: 'GROCERIES', accountId: 'acc-1', date: new Date(2026, 11, 8, 10, 0) };
const now = new Date(2026, 11, 8, 12, 0);

check('SC-a "Metade com Ana" in the sheet goes in the prefill of the full form', () => {
  const split = D.quickSplitPrefill('half', ANA, 'EXPENSE');
  assert.deepEqual(split, { choice: 'half', personId: 'p-ana' });
  assert.deepEqual(S.toFullFormPrefill(sheet, now, split).split, { choice: 'half', personId: 'p-ana' });
});

check('SC-b "É de Ana" goes too; "Só meu", no person and an income carry nothing', () => {
  assert.deepEqual(D.quickSplitPrefill('theirs', ANA, 'EXPENSE'), { choice: 'theirs', personId: 'p-ana' });
  assert.equal(D.quickSplitPrefill('mine', ANA, 'EXPENSE'), undefined);
  assert.equal(D.quickSplitPrefill('half', null, 'EXPENSE'), undefined);
  assert.equal(D.quickSplitPrefill('half', ANA, 'INCOME'), undefined);
});

check('SC-c without a split the prefill has no split field (the rest of it is as before)', () => {
  const plain = S.toFullFormPrefill(sheet, now);
  assert.equal('split' in plain, false);
  assert.equal(plain.amount, 90);
  assert.equal(plain.category, 'GROCERIES');
});

check('SC-d the split of a simple purchase is the same PUT the sheet sends, with no repeat on installments', () => {
  const body = D.quickSplitBody('half', ANA, 'EXPENSE');
  assert.deepEqual(D.sharesInputForPurchase(body, 1), { direction: 'THEY_OWE_ME', strategy: 'equal', entries: [{ personId: 'p-ana' }] });
});

check('SC-e on a purchase in installments the PUT asks the server to repeat the split on the later installments', () => {
  const body = D.quickSplitBody('theirs', ANA, 'EXPENSE');
  assert.deepEqual(D.sharesInputForPurchase(body, 3), {
    direction: 'THEY_OWE_ME', strategy: 'percent', entries: [{ personId: 'p-ana', percent: 100 }], nextInstallments: true,
  });
});
