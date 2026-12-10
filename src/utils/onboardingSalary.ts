/**
 * First run of the salary recurrence created by the onboarding (P40 L3).
 *
 * The salary lands this month when its pay day has not passed yet (today counts) and next month otherwise, so Home and
 * Cash flow already see the income of the current month. A day missing from a short month (31 in November) runs on the
 * last day of that month; the start date is anchored on the pay day like the backend does (recurring-dates.ts,
 * startDayFor): it goes to the latest earlier month that has the day, so the next months return to it.
 */

const daysIn = (year: number, monthIndex: number) => new Date(year, monthIndex + 1, 0).getDate();

/** A day of the month the field accepts: an integer from 1 to 31. */
export const isPayDay = (day: unknown): day is number => typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 31;

/** The pay day the field starts with: today's day of the month. */
export const defaultPayDay = (today: Date): number => today.getDate();

/** `payDay` moved to the month of (year, monthIndex), clamped to its last day. */
const inMonth = (year: number, monthIndex: number, payDay: number) => new Date(year, monthIndex, Math.min(payDay, daysIn(year, monthIndex)));

export function salaryDates(today: Date, payDay: number): { startDate: Date; nextDueDate: Date } {
  const day = isPayDay(payDay) ? payDay : defaultPayDay(today);
  const y = today.getFullYear();
  const m = today.getMonth();
  const midnight = new Date(y, m, today.getDate());

  const thisMonth = inMonth(y, m, day);
  const nextDueDate = thisMonth >= midnight ? thisMonth : inMonth(y, m + 1, day);

  // The anchor day must exist in the month of the start date: back up to the latest month that has it.
  let back = 0;
  while (daysIn(nextDueDate.getFullYear(), nextDueDate.getMonth() - back) < day) back += 1;
  const startDate = new Date(nextDueDate.getFullYear(), nextDueDate.getMonth() - back, day);
  return { startDate, nextDueDate };
}
