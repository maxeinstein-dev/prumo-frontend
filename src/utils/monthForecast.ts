/**
 * P45 L4/L5: the month forecast (GET /dashboard/month-forecast) shaped for the screens. Pure: no React. The numbers come
 * from the route (the same events as the cash flow); nothing here recalculates a month. Sums are done in whole cents.
 */
import { toCents } from './cashFlow';

export type ForecastLineKind = 'posted' | 'settlement' | 'salary' | 'benefit' | 'thirteenth' | 'vacation' | 'fgts' | 'income' | 'recurrence' | 'invoice' | 'pending' | 'reserve';

export interface ForecastLine {
  kind: ForecastLineKind;
  description: string;
  date: string | null;
  /** Positive, in money units. */
  amount: number;
  certainty: 'confirmed' | 'expected' | 'estimated';
  sourceId: string | null;
  invoiceMonth: string | null;
  /** False for a line shown but left out of the total (a benefit that is not available cash). */
  inTotal: boolean;
}

export interface ForecastBlock {
  total: number;
  lines: ForecastLine[];
}

export interface MonthForecast {
  month: string;
  receive: ForecastBlock;
  pay: ForecastBlock;
  save: ForecastBlock;
  leftover: number;
  afterSaving: number;
  posted: { income: number; expense: number };
  paidByOthers: ForecastBlock;
  unassignedInvoices: Array<{ accountName: string; dueDate: string; invoiceMonth: string; amount: number; reason: string }>;
}

export interface MonthForecastResponse {
  currency: string | null;
  from: string;
  months: MonthForecast[];
}

/** The most months the route answers in one call. */
export const MONTH_FORECAST_MAX = 12;

export type ForecastRowId = 'salary' | 'benefit' | 'thirteenth' | 'vacation' | 'fgts' | 'income' | 'posted' | 'settlementReceived' | 'settlementPaid' | 'recurrence' | 'invoice' | 'pending';

export interface ForecastRow {
  id: ForecastRowId;
  cents: number;
  /** Shown but not in the total (a benefit that is not available cash). */
  outside: boolean;
}

export interface MonthForecastView {
  month: string;
  receiveCents: number;
  payCents: number;
  /** Receive minus pay. */
  leftoverCents: number;
  tone: 'positive' | 'negative' | 'zero';
  receiveRows: ForecastRow[];
  payRows: ForecastRow[];
  /** What another person pays (P44): informative, never part of the totals. */
  paidByOthersCents: number;
}

const RECEIVE_ORDER: readonly ForecastRowId[] = ['salary', 'benefit', 'thirteenth', 'vacation', 'fgts', 'income', 'settlementReceived', 'posted'];
const PAY_ORDER: readonly ForecastRowId[] = ['recurrence', 'invoice', 'pending', 'settlementPaid', 'posted'];

const safeCents = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? toCents(value) : 0);

function linesOf(block: unknown): ForecastLine[] {
  const lines = (block as { lines?: unknown } | null | undefined)?.lines;
  return Array.isArray(lines) ? (lines as ForecastLine[]) : [];
}

/** The rows of a block, one per kind in the given order; a kind with nothing is left out, and a line outside the total gets a row of its own. */
function rowsOf(block: unknown, order: readonly ForecastRowId[], settlementId: ForecastRowId): ForecastRow[] {
  const inside = new Map<string, number>();
  const outside = new Map<string, number>();
  for (const line of linesOf(block)) {
    const target = line.inTotal === false ? outside : inside;
    // the same kind of the route means money in on one side and money out on the other: each has its own row and label
    const id = line.kind === 'settlement' ? settlementId : line.kind;
    target.set(id, (target.get(id) ?? 0) + safeCents(line.amount));
  }
  const rows: ForecastRow[] = [];
  for (const id of order) {
    const cents = inside.get(id) ?? 0;
    if (cents !== 0) rows.push({ id, cents, outside: false });
  }
  for (const id of order) {
    const cents = outside.get(id) ?? 0;
    if (cents !== 0) rows.push({ id, cents, outside: true });
  }
  return rows;
}

/** One month of the answer as the screen shows it; a missing or bad month is an empty one, never a crash. */
export function monthForecastView(month: MonthForecast | null | undefined): MonthForecastView {
  const receiveCents = safeCents(month?.receive?.total);
  const payCents = safeCents(month?.pay?.total);
  const leftoverCents = receiveCents - payCents;
  return {
    month: typeof month?.month === 'string' ? month.month : '',
    receiveCents,
    payCents,
    leftoverCents,
    tone: leftoverCents > 0 ? 'positive' : leftoverCents < 0 ? 'negative' : 'zero',
    receiveRows: rowsOf(month?.receive, RECEIVE_ORDER, 'settlementReceived'),
    payRows: rowsOf(month?.pay, PAY_ORDER, 'settlementPaid'),
    paidByOthersCents: safeCents(month?.paidByOthers?.total),
  };
}

/** The month 'YYYY-MM' of the answer, or null when the answer does not have it. */
export function monthForecastOf(data: MonthForecastResponse | null | undefined, month: string): MonthForecast | null {
  return data?.months?.find((m) => m.month === month) ?? null;
}

/** The months the Fluxo lists, month by month. */
export const MONTH_BY_MONTH_COUNT = 6;

/** The months of the answer as the screen lists them: in the order of the route, at most MONTH_BY_MONTH_COUNT. */
export function monthByMonth(data: MonthForecastResponse | null | undefined): MonthForecastView[] {
  const months = Array.isArray(data?.months) ? data.months : [];
  return months.slice(0, MONTH_BY_MONTH_COUNT).map((m) => monthForecastView(m));
}
