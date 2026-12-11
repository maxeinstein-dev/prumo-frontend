import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc, summary } from './harness.mts';

// A budget that repeats month after month (src/utils/budgetPeriod.ts). Invented data only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc(process.env.BUDGET_PERIOD_MODULE ?? 'utils/budgetPeriod.ts')).href);

check('BP-a: month keys: local YYYY-MM, the month before across a year, and the MM/YYYY label', () => {
  assert.equal(P.monthKeyOfDate(new Date(2026, 11, 31)), '2026-12');
  assert.equal(P.previousMonthKey('2027-01'), '2026-12');
  assert.equal(P.previousMonthKey('2026-12'), '2026-11');
  assert.equal(P.monthLabel('2026-11'), '11/2026');
});

check('BP-d: removing in its own month deletes; inherited, it ends in the month before the one shown', () => {
  assert.deepEqual(P.removalFor('2026-12', '2026-12'), { kind: 'delete' });
  assert.deepEqual(P.removalFor('2026-11', '2027-01'), { kind: 'end', endMonth: '2026-12-01' });
  assert.deepEqual(P.removalFor(undefined, '2027-01'), { kind: 'delete' });
});

summary();
