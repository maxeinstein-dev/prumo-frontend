/**
 * Spending review ("Revisão de gastos", P26 L3): pure helpers of the page. Every number comes from GET /review already
 * computed by the server, in cents; this only groups, picks words and decides which actions a suggestion offers.
 * No React, so tests/t77_review.mts runs it under tsx (REVIEW_MODULE points it at a mutated copy).
 */
import { dayMonth } from './locale';

export type SuggestionKind = 'INCREASE' | 'FIXED' | 'ANT' | 'DUPLICATE' | 'NEW';
export type DecisionStatus = 'PENDING' | 'CONFIRMED' | 'RETURNED';

export interface ReviewSuggestion {
  kind: SuggestionKind;
  key: string;
  label: string;
  categoryName: string | null;
  monthlyCents: number | null;
  yearlyCents: number | null;
  oneOffCents: number | null;
  transactionIds: string[];
  detail: Record<string, unknown>;
  /** P39 L2: the category is essential (housing, health...): nothing to cancel, only to renegotiate; not in the yearly total. */
  essential?: boolean;
}

export interface ReviewDecision {
  kind: string;
  key: string;
  label: string;
  categoryName: string | null;
  decidedMonth: string;
  monthlyCents: number;
  recurrenceId: string | null;
  status: DecisionStatus;
  confirmedMonths: number;
  realizedCents: number;
  returnedMonth: string | null;
}

export interface ReviewResponse {
  month: string;
  partial: boolean;
  suggestions: ReviewSuggestion[];
  hiddenCount: number;
  decisions: ReviewDecision[];
  totals: { yearlyCents: number; oneOffCents: number; realizedCents: number };
}

type Text = (key: never, vars?: Record<string, string | number>) => string;
type Money = (cents: number) => string;

export const KIND_ORDER: readonly SuggestionKind[] = ['INCREASE', 'FIXED', 'ANT', 'DUPLICATE', 'NEW'];

/** The suggestions grouped by kind, in the page order; empty kinds are left out. */
export function reviewGroups(suggestions: readonly ReviewSuggestion[] | null | undefined): Array<{ kind: SuggestionKind; items: ReviewSuggestion[] }> {
  const list = suggestions ?? [];
  return KIND_ORDER.map((kind) => ({ kind, items: list.filter((s) => s.kind === kind) })).filter((g) => g.items.length > 0);
}

/** The amount a suggestion shows: per year for the recurring kinds (with the month beside), once for the others. */
export function suggestionAmount(s: ReviewSuggestion): { cents: number; period: 'year' | 'once'; monthlyCents: number | null } {
  if (s.yearlyCents !== null && s.yearlyCents !== undefined) return { cents: s.yearlyCents, period: 'year', monthlyCents: s.monthlyCents ?? null };
  return { cents: s.oneOffCents ?? 0, period: 'once', monthlyCents: null };
}

/** The title: an increase is its category; the others are the place, or the category when the place has no name. */
export function suggestionTitle(s: ReviewSuggestion, categoryLabel: (name: string) => string): string {
  if (s.kind === 'INCREASE') return categoryLabel(s.categoryName ?? s.label);
  return decisionTitle(s, categoryLabel);
}

/**
 * The name of a charge: its place; a charge without a description carries the category's system name as its label
 * (e.g. "SUBSCRIPTIONS"), which is shown as the category instead.
 */
export function decisionTitle(d: Pick<ReviewSuggestion, 'label' | 'categoryName'>, categoryLabel: (name: string) => string): string {
  if (!d.label || (d.categoryName && d.label === d.categoryName)) return d.categoryName ? categoryLabel(d.categoryName) : d.label;
  return d.label;
}

/** "Cancelei" is offered on what a person can stop: a fixed charge or an ant habit that costs something, never an essential one. */
export function canDecide(s: ReviewSuggestion): boolean {
  if (s.essential === true) return false;
  return (s.kind === 'FIXED' || s.kind === 'ANT') && (s.yearlyCents ?? 0) > 0;
}

/** The "end the recurrence too" option only makes sense for a charge registered as a recurrence. */
export function offersEndRecurrence(s: ReviewSuggestion): boolean {
  return s.kind === 'FIXED' && s.detail?.source === 'recurrence';
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const monthYear = (month: string): string => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

/** The second line of a suggestion: where its number comes from. */
export function suggestionDetail(s: ReviewSuggestion, text: Text, money: Money): string {
  const t = text as (key: string, vars?: Record<string, string | number>) => string;
  const d = s.detail ?? {};
  switch (s.kind) {
    case 'INCREASE':
      return t('reviewDetailIncrease', {
        current: money(num(d.currentCents)),
        baseline: money(num(d.baselineCents)),
        months: Array.isArray(d.baselineMonths) ? d.baselineMonths.length : 0,
      });
    case 'FIXED':
      return d.source === 'recurrence'
        ? t('reviewDetailFixedRecurrence', { monthly: money(s.monthlyCents ?? 0), account: String(d.accountName ?? '') })
        : t('reviewDetailFixedDetected', { monthly: money(s.monthlyCents ?? 0), months: num(d.monthsSeen) });
    case 'ANT':
      return t('reviewDetailAnt', { count: num(d.count), total: money(num(d.totalCents)) });
    case 'DUPLICATE': {
      const dates = Array.isArray(d.dates) ? (d.dates as string[]).map(dayMonth) : [];
      return t('reviewDetailDuplicate', { amount: money(num(d.amountCents)), dates: dates.join(t('reviewDatesJoin')) });
    }
    case 'NEW':
      return num(d.count) === 1 ? t('reviewDetailNewOne') : t('reviewDetailNew', { count: num(d.count) });
    default:
      return '';
  }
}

/** The line of a "Cancelei" under "O que você cancelou". */
export function decisionLine(d: Pick<ReviewDecision, 'status' | 'confirmedMonths' | 'realizedCents' | 'returnedMonth'>, text: Text, money: Money): string {
  const t = text as (key: string, vars?: Record<string, string | number>) => string;
  if (d.status === 'CONFIRMED') {
    return d.confirmedMonths === 1
      ? t('reviewStatusConfirmedOne', { amount: money(d.realizedCents) })
      : t('reviewStatusConfirmed', { months: d.confirmedMonths, amount: money(d.realizedCents) });
  }
  if (d.status === 'RETURNED') {
    return d.returnedMonth
      ? t('reviewStatusReturned', { month: monthYear(d.returnedMonth), amount: money(d.realizedCents) })
      : t('reviewStatusReturnedNoMonth', { amount: money(d.realizedCents) });
  }
  return t('reviewStatusPending');
}

export function decisionTone(status: DecisionStatus): 'good' | 'bad' | 'neutral' {
  return status === 'CONFIRMED' ? 'good' : status === 'RETURNED' ? 'bad' : 'neutral';
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function addMonths(month: string, n: number): string {
  const idx = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(idx / 12)).padStart(4, '0')}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** The reviewed month from the URL: a valid month up to the current one; anything else is the current month. */
export function reviewMonthFromParam(param: string | null | undefined, today: string): string {
  const current = today.slice(0, 7);
  return param && MONTH_RE.test(param) && param <= current ? param : current;
}

/** Link from the month close to the "Onde cortar" block of Gastos, for a month (P32 L1: the review screen left the app). */
export function reviewHref(month: string): string {
  return `/app/spending?month=${month}#spending-cut`;
}

/** The server takes "Cancelei" only from a month of the last 12. */
export function decisionAllowed(month: string, today: string): boolean {
  const current = today.slice(0, 7);
  return month <= current && month >= addMonths(current, -12);
}

export { addMonths as shiftReviewMonth };

/** Query string of the DELETE routes: kind and key encoded (a key may carry '+', '#', ':' or '@'). */
export function kindKeyQuery(input: { householdId?: string; kind: string; key: string }): string {
  const q = new URLSearchParams({ kind: input.kind, key: input.key });
  if (input.householdId) q.set('householdId', input.householdId);
  return q.toString();
}

/** formatCurrency takes reais. */
export function reais(cents: number): number {
  return cents / 100;
}

// ---------------------------------------------------------------------------
// P26 L4: reduce a category through its budget
// ---------------------------------------------------------------------------

/** Preview (GET /review/reductions) and answer (POST) of a reduction, in cents. */
export interface ReductionPreview {
  categoryName: string;
  percent: number;
  baselineCents: number;
  baselineMonths: string[];
  limitCents: number;
  /** First month the budget holds ('YYYY-MM'). */
  startMonth: string;
  /** Limit of the budget in force now; null when there is none. */
  currentLimitCents: number | null;
  /** The new limit is above the one in force. */
  higherThanCurrent: boolean;
  /** A budget of the category already set for a later month ('YYYY-MM'): it would take over, so saving is refused. */
  laterBudgetMonth?: string | null;
  /** P39 L1: the category had no spending in the months before: there is no average to start from (nothing is written). */
  noBaseline?: boolean;
  budgetId: string | null;
}

export const REDUCE_PERCENTS: readonly number[] = [0, 10, 20, 30];
export const REDUCE_DEFAULT_PERCENT = 10;

/** Only a category above its normal offers "Reduzir". */
export function canReduce(s: ReviewSuggestion): boolean {
  return s.kind === 'INCREASE' && !!s.categoryName;
}

function monthsText(months: readonly string[]): string {
  if (months.length === 0) return '';
  if (months.length === 1) return monthYear(months[0]);
  return `${monthYear(months[0])} a ${monthYear(months[months.length - 1])}`;
}

/** "Teto de R$ 180,00 por mês a partir de 12/2026: 10% abaixo da média de R$ 200,00 (08/2026 a 10/2026)." */
export function reductionSummary(p: ReductionPreview, text: Text, money: Money): string {
  const t = text as (key: string, vars?: Record<string, string | number>) => string;
  if (p.noBaseline) return t('reviewReduceNoBaseline');
  const vars = { limit: money(p.limitCents), start: monthYear(p.startMonth), percent: p.percent, baseline: money(p.baselineCents), months: monthsText(p.baselineMonths) };
  return t(p.percent === 0 ? 'reviewReduceSummaryZero' : 'reviewReduceSummary', vars);
}

/** A later budget blocks the reduction (the server refuses it too), and so does a category with no average (P39 L1). */
export function reductionBlocked(p: ReductionPreview): boolean {
  return !!p.laterBudgetMonth || !!p.noBaseline;
}

/**
 * What the dialog says about the budget already there, before saving: a later budget blocks; a lower limit in force is
 * a warning (saving would RAISE it); a higher one is a note. Nothing when the category has no budget.
 */
export function reductionWarning(p: ReductionPreview, text: Text, money: Money): { tone: 'blocked' | 'warning' | 'note'; text: string } | null {
  const t = text as (key: string, vars?: Record<string, string | number>) => string;
  if (p.laterBudgetMonth) return { tone: 'blocked', text: t('reviewReduceLater', { month: monthYear(p.laterBudgetMonth) }) };
  if (p.currentLimitCents === null) return null;
  const vars = { current: money(p.currentLimitCents), limit: money(p.limitCents) };
  if (p.higherThanCurrent) return { tone: 'warning', text: t('reviewReduceHigher', vars) };
  return { tone: 'note', text: t('reviewReduceCurrent', vars) };
}

/** The confirm button: create, replace, or raise (only after the warning). */
export function reductionConfirmLabel(p: ReductionPreview, text: Text): string {
  const t = text as (key: string) => string;
  if (p.higherThanCurrent) return t('reviewReduceRaise');
  return t(p.currentLimitCents === null ? 'reviewReduceCreate' : 'reviewReduceReplace');
}

/** Body of POST /review/reductions: confirmHigher only when the preview warned that the limit goes up. */
export function reductionBody(householdId: string | undefined, s: ReviewSuggestion, month: string, percent: number, p: ReductionPreview) {
  return { ...(householdId ? { householdId } : {}), categoryName: s.categoryName as string, month, percent, confirmHigher: p.higherThanCurrent };
}

/**
 * The budget screen: how far the limit is from the average a reduced budget started from ("10% abaixo do que era
 * (R$ 200,00)"). Amounts in reais, as the budget summary sends them; null for a budget set by hand.
 */
export function belowReferenceText(limit: number, reference: number | null | undefined, text: Text, money: Money): string | null {
  const t = text as (key: string, vars?: Record<string, string | number>) => string;
  if (!reference || reference <= 0 || !Number.isFinite(limit)) return null;
  const pct = Math.round((1 - limit / reference) * 100);
  const amount = money(Math.round(reference * 100));
  if (pct > 0) return t('reviewReferenceBelow', { percent: pct, amount });
  if (pct < 0) return t('reviewReferenceAbove', { percent: -pct, amount });
  return t('reviewReferenceSame', { amount });
}
