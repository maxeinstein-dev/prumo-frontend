import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc, summary } from './harness.mts';

// Own share of a budget (src/utils/budgetOwnShare.ts). Invented data only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const O: any = await import(pathToFileURL(frontSrc(process.env.OWN_SHARE_MODULE ?? 'utils/budgetOwnShare.ts')).href);

check('O-e: percentage of the limit, zero without a limit; the summary month is the local YYYY-MM', () => {
  assert.equal(O.ownSharePercentage(250, 1000), 25);
  assert.equal(O.ownSharePercentage(250, 0), 0);
  assert.equal(O.summaryMonthOf(new Date(2026, 0, 31)), '2026-01');
  assert.equal(O.summaryMonthOf(new Date(2026, 11, 1)), '2026-12');
});

check('O-m: the form value of the mode: an income budget is always sent as WHOLE; an expense budget keeps the choice, WHOLE by default', () => {
  assert.equal(O.measureForSave('OWN_SHARE', true), 'OWN_SHARE');
  assert.equal(O.measureForSave('OWN_SHARE', false), 'WHOLE');
  assert.equal(O.measureForSave(undefined, true), 'WHOLE');
  assert.equal(O.measureForSave('anything', true), 'WHOLE');
});

summary();
