import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P40 L3: the salary recurrence of the onboarding starts this month when the pay day has not passed yet (today counts),
// and next month otherwise. A day missing from a short month falls back to its last day, like the backend does
// (recurring-dates.ts: the start date goes to the latest earlier month that has the anchor day).
// ONBOARDING_SALARY_MODULE points at a mutated copy for the bite-checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const M: Any = await import(pathToFileURL(process.env.ONBOARDING_SALARY_MODULE || frontSrc('utils/onboardingSalary.ts')).href);

console.log('\n[P40-L3] salario do onboarding');

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dates = (today: [number, number, number], payDay: number) => {
  const r = M.salaryDates(new Date(today[0], today[1] - 1, today[2]), payDay);
  return { start: ymd(r.startDate), next: ymd(r.nextDueDate) };
};

check('L3-a: onboarding on day 4 with pay day 5 puts the first run on day 5 of this month', () => {
  assert.deepEqual(dates([2026, 12, 4], 5), { start: '2026-12-05', next: '2026-12-05' });
});

check('L3-b: onboarding on the pay day itself keeps it this month (today counts)', () => {
  assert.deepEqual(dates([2026, 12, 5], 5), { start: '2026-12-05', next: '2026-12-05' });
});

check('L3-c: onboarding on day 6 with pay day 5 puts the first run next month', () => {
  assert.deepEqual(dates([2026, 12, 6], 5), { start: '2027-01-05', next: '2027-01-05' });
  assert.deepEqual(dates([2026, 5, 31], 5), { start: '2026-06-05', next: '2026-06-05' });
});

check('L3-d: day 31 in a short month runs on the last day, anchored on 31 (start goes to the last month that has it)', () => {
  assert.deepEqual(dates([2026, 11, 10], 31), { start: '2026-10-31', next: '2026-11-30' });
  assert.deepEqual(dates([2027, 2, 10], 31), { start: '2027-01-31', next: '2027-02-28' });
  assert.deepEqual(dates([2028, 2, 10], 31), { start: '2028-01-31', next: '2028-02-29' });
});

check('L3-e: day 31 after the last day of a short month, or pay day 30 after day 30, moves to the next month', () => {
  assert.deepEqual(dates([2026, 11, 30], 31), { start: '2026-10-31', next: '2026-11-30' }, 'the last day of November is the pay day');
  assert.deepEqual(dates([2026, 12, 31], 30), { start: '2027-01-30', next: '2027-01-30' });
  assert.deepEqual(dates([2026, 1, 31], 31), { start: '2026-01-31', next: '2026-01-31' });
  assert.deepEqual(dates([2026, 3, 31], 31).next, '2026-03-31');
  assert.deepEqual(dates([2027, 1, 31], 29), { start: '2027-01-29', next: '2027-02-28' }, 'day 29 passed in January: February has no 29');
});

check('L3-f: a day that is not 1 to 31 is read as today (never an invalid date)', () => {
  for (const bad of [0, 32, -3, 2.5, NaN]) assert.deepEqual(dates([2026, 12, 4], bad), { start: '2026-12-04', next: '2026-12-04' }, String(bad));
});

check('L3-g: the default pay day is today', () => {
  assert.equal(M.defaultPayDay(new Date(2026, 11, 4)), 4);
  assert.equal(M.defaultPayDay(new Date(2026, 0, 31)), 31);
});

check('L3-h: the onboarding modal builds the salary recurrence from the pay day, not from "today plus one month"', () => {
  const src = readFileSync(frontSrc('components/OnboardingModal.tsx'), 'utf8');
  assert.ok(/salaryDates\(\s*new Date\(\)\s*,\s*data\.payDay/.test(src), 'handleStep5Submit uses salaryDates(today, data.payDay)');
  assert.ok(!/addMonths\(today,\s*1\)/.test(src), 'no fixed "next month" first run');
  assert.ok(/payDay:\s*defaultPayDay\(/.test(src), 'the form starts with today as the pay day');
});
