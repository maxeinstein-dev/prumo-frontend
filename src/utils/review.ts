/**
 * Spending review ("Revisão de gastos", P26 L3): pure helpers of the page. Every number comes from GET /review already
 * computed by the server, in cents; this only groups, picks words and decides which actions a suggestion offers.
 * No React, so tests/t77_review.mts runs it under tsx (REVIEW_MODULE points it at a mutated copy).
 */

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

/** "Cancelei" is offered on what a person can stop: a fixed charge or an ant habit that costs something. */
export function canDecide(s: ReviewSuggestion): boolean {
  return (s.kind === 'FIXED' || s.kind === 'ANT') && (s.yearlyCents ?? 0) > 0;
}

/** The "end the recurrence too" option only makes sense for a charge registered as a recurrence. */
export function offersEndRecurrence(s: ReviewSuggestion): boolean {
  return s.kind === 'FIXED' && s.detail?.source === 'recurrence';
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const dayMonth = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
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

/** Link to the review of a month (the month close page points here). */
export function reviewHref(month: string): string {
  return `/app/review?month=${month}`;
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
