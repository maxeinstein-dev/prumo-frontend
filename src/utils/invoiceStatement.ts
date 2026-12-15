/**
 * View model of a credit card statement (invoice) for the credit card page.
 *
 * The backend answers with the legacy fields (previousBalance, currentExpenses, currentPayments, total, isPaid) plus the
 * statement fields (statementTotal, outstandingFromPrevious, debtTotal, closingDate, dueDate, state, forecast). Every
 * new field is optional here: an older backend still renders a correct panel from the legacy ones.
 *
 * Money is compared in whole cents (sums of cents drift in binary) and dates are 'YYYY-MM-DD' strings that are
 * formatted by slicing, never through `new Date`, so the time zone of the browser cannot move a day.
 */
import { dayMonth } from './locale';

export type StatementState = 'open' | 'closed' | 'paid';

export interface ForecastItemDto {
  recurringTransactionId?: string;
  description: string;
  categoryName?: string;
  date: string;
  amount: number;
  followsLastAmount?: boolean;
}

export interface InvoiceForecastDto {
  applicable: boolean;
  items: ForecastItemDto[];
  total: number;
  expectedClosingTotal: number;
}

export interface InvoiceStatementDto {
  previousBalance?: number;
  currentExpenses?: number;
  currentPayments?: number;
  total?: number;
  isPaid?: boolean;
  statementTotal?: number;
  outstandingFromPrevious?: number;
  debtTotal?: number;
  /** P30: what is left to pay of this invoice and what the earlier ones still owe (the card debt is the sum). */
  remainingToPay?: number;
  previousOpenAmount?: number;
  closingDate?: string | null;
  dueDate?: string | null;
  state?: StatementState;
  forecast?: InvoiceForecastDto | null;
}

export interface StatementForecastItem {
  key: string;
  description: string;
  /** 'dd/MM' */
  dateLabel: string;
  amount: number;
  estimated: boolean;
}

export interface StatementView {
  /** Null when an older backend did not send it and it cannot be derived (hide the badge). */
  state: StatementState | null;
  /** What the bank charges for this statement. */
  statementTotal: number;
  /** Still owed from earlier statements. */
  outstanding: number;
  payments: number;
  /** previous + statement - payments, never negative. */
  debtTotal: number;
  /** 'dd/MM' or null. */
  closingLabel: string | null;
  dueLabel: string | null;
  forecast: {
    applicable: boolean;
    items: StatementForecastItem[];
    total: number;
    posted: number;
    expectedClosingTotal: number;
  } | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const cents = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const money = (c: number): number => c / 100;

/** 'dd/MM' of a 'YYYY-MM-DD' (also of an ISO timestamp, by its date part); '' when it is not a date. */
export function dayMonthLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  const day = iso.slice(0, 10);
  if (!ISO_DAY.test(day)) return '';
  return `${dayMonth(day)}`;
}

/** The state the backend sent; else 'paid' when the legacy flag says so; else unknown (null: closed vs open needs the dates). */
function stateOf(dto: InvoiceStatementDto): StatementState | null {
  if (dto.state === 'open' || dto.state === 'closed' || dto.state === 'paid') return dto.state;
  return dto.isPaid ? 'paid' : null;
}

/** A residue of one cent or less (sums of decimals) is not an amount. */
const noResidue = (c: number): number => (Math.abs(c) <= 1 ? 0 : c);

export function buildInvoiceStatement(dto: InvoiceStatementDto | null | undefined): StatementView | null {
  if (!dto) return null;
  const state = stateOf(dto);
  const statementC = cents(dto.statementTotal ?? dto.currentExpenses);
  const outstandingC = noResidue(cents(dto.outstandingFromPrevious ?? dto.previousBalance));
  const paymentsC = noResidue(cents(dto.currentPayments));
  const debtRaw = dto.debtTotal !== undefined ? cents(dto.debtTotal) : Math.max(0, outstandingC + statementC - paymentsC);
  // Each invoice is paid on its own (P30): the card owes what is left of this invoice plus what the earlier ones still owe,
  // so a paid invoice with an earlier one open still has a debt. An older backend (no such fields) keeps the old rule.
  const knowsOwn = dto.remainingToPay !== undefined && dto.previousOpenAmount !== undefined;
  const debtC = knowsOwn
    ? noResidue(cents(dto.remainingToPay) + noResidue(cents(dto.previousOpenAmount)))
    : state === 'paid' ? 0 : noResidue(debtRaw);

  const closingLabel = dayMonthLabel(dto.closingDate) || null;
  const dueLabel = dayMonthLabel(dto.dueDate) || null;
  let forecast: StatementView['forecast'] = null;
  const f = dto.forecast;
  if (f && f.applicable && Array.isArray(f.items) && f.items.length > 0) {
    const items = f.items.map((item, index) => ({
      key: `${item.recurringTransactionId ?? 'r'}:${item.date}:${index}`,
      description: item.description,
      dateLabel: dayMonthLabel(item.date),
      amount: money(cents(item.amount)),
      estimated: item.followsLastAmount === true,
    }));
    const totalC = items.reduce((sum, item) => sum + cents(item.amount), 0);
    forecast = {
      applicable: true,
      items,
      total: money(totalC),
      posted: money(statementC),
      expectedClosingTotal: money(statementC + totalC),
    };
  }

  return {
    state,
    statementTotal: money(statementC),
    outstanding: money(outstandingC),
    payments: money(paymentsC),
    debtTotal: money(debtC),
    closingLabel,
    dueLabel,
    forecast,
  };
}

/**
 * P47 #03: what the open invoice adds to its one value, only when it differs from it: the forecast above what is posted
 * ("+ R$ X previstos") and the debt with future installments ("Dívida total R$ X"). Null when equal (no line).
 */
export function openInvoiceLines(view: Pick<StatementView, 'statementTotal' | 'debtTotal' | 'forecast'>): { forecast: number | null; debt: number | null } {
  const statementCents = cents(view.statementTotal);
  const expectedCents = cents(view.forecast?.expectedClosingTotal ?? view.statementTotal);
  const debtCents = cents(view.debtTotal);
  return {
    forecast: expectedCents > statementCents ? (expectedCents - statementCents) / 100 : null,
    debt: debtCents > statementCents ? debtCents / 100 : null,
  };
}
