import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P33 L2: "Pago/Recebido" of the full form follows the date: after today it starts unmarked. The day is the app's own
// "today" (the yyyy-MM-dd of useToday, the local day, São Paulo on the phone). PAID_BY_DATE_MODULE points at a mutated
// copy. Only invented data.
const modPath = process.env.PAID_BY_DATE_MODULE || frontSrc('utils/paidByDate.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[paid by date] utils/paidByDate.ts');

const TODAY = '2026-12-08';

check('paidForDay: today and the past are paid, a day after today is not (the last minute of today is still today)', () => {
  assert.equal(M.paidForDay(new Date(2026, 11, 8, 0, 0), TODAY), true);
  assert.equal(M.paidForDay(new Date(2026, 11, 8, 23, 59), TODAY), true);
  assert.equal(M.paidForDay(new Date(2026, 11, 7), TODAY), true);
  assert.equal(M.paidForDay(new Date(2026, 10, 30), TODAY), true);
  assert.equal(M.paidForDay(new Date(2026, 11, 9, 0, 0), TODAY), false);
  assert.equal(M.paidForDay(new Date(2027, 0, 1), TODAY), false);
});

check('paidAfterDateChange: the date decides until the user touches the box; after that the date never changes it', () => {
  assert.equal(M.paidAfterDateChange({ date: new Date(2026, 11, 20), todayKey: TODAY, userChose: false, current: true }), false);
  assert.equal(M.paidAfterDateChange({ date: new Date(2026, 11, 8), todayKey: TODAY, userChose: false, current: false }), true);
  assert.equal(M.paidAfterDateChange({ date: new Date(2026, 11, 20), todayKey: TODAY, userChose: true, current: true }), true);
  assert.equal(M.paidAfterDateChange({ date: new Date(2026, 11, 8), todayKey: TODAY, userChose: true, current: false }), false);
});

check('full form: the date picker and the paid box report to the modal, which uses the app\'s today', () => {
  const modal = read('components/TransactionModal.tsx');
  const fields = read('components/transactions/TransactionBasicFields.tsx');
  assert.ok(modal.includes('useToday()'), 'the day comes from useToday');
  assert.ok(modal.includes('paidAfterDateChange('), 'the date change goes through the helper');
  assert.ok(/onDateChange=\{/.test(modal) && /onPaidToggle=\{/.test(modal), 'the fields are wired');
  assert.ok(/onDateChange\?\.\(/.test(fields) && /onPaidToggle\?\.\(/.test(fields), 'the fields call back');
});
