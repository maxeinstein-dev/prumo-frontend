/**
 * Budget measure and two small helpers of the budget screens. The numbers of a budget (spent, own share, status) come
 * from GET /budgets/summary; nothing here computes them. No React: tests/t34_budget_own_share.mts runs it under tsx.
 */

/** WHOLE: the full spending (a budget kept together). OWN_SHARE: only the own share (kept separately). */
export type BudgetMeasure = 'WHOLE' | 'OWN_SHARE';

/** Own share as a percentage of the limit (0 when there is no limit). */
export function ownSharePercentage(ownSpent: number, limit: number): number {
  return limit > 0 ? (ownSpent / limit) * 100 : 0;
}

/** 'YYYY-MM' of a local date: the planning month the summary is asked for. */
export function summaryMonthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** The mode a budget is saved with: only an expense budget can be measured separately; anything else is WHOLE. */
export function measureForSave(choice: string | undefined, isExpense: boolean): BudgetMeasure {
  return isExpense && choice === 'OWN_SHARE' ? 'OWN_SHARE' : 'WHOLE';
}
