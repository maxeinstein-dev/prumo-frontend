/**
 * Pure logic of the mobile Extrato (below 768 px, lote R1): the month's period, the day headers and their totals, the
 * short filter pills and the preview of the capture box. No React and no imports from the app (only the texts), so
 * tools/fe-tests/t36_extrato_mobile.mts runs it under tsx (EXTRATO_MOBILE_MODULE points it at a mutated copy).
 */

import { STATEMENT_TEXTS_PT, statementTextPt, type StatementTextFn, type StatementTextKey } from './statementTexts';

export type ShortFilter = 'todos' | 'despesas' | 'receitas' | 'cartao';

/** The pills of the Extrato, in order. */
export const SHORT_FILTERS: readonly { id: ShortFilter; label: string; textKey: StatementTextKey }[] = [
  { id: 'todos', label: STATEMENT_TEXTS_PT.statementFilterAll, textKey: 'statementFilterAll' },
  { id: 'despesas', label: STATEMENT_TEXTS_PT.statementFilterExpenses, textKey: 'statementFilterExpenses' },
  { id: 'receitas', label: STATEMENT_TEXTS_PT.statementFilterIncome, textKey: 'statementFilterIncome' },
  { id: 'cartao', label: STATEMENT_TEXTS_PT.statementFilterOnCard, textKey: 'statementFilterOnCard' },
];

/** The first and last instant of a month key ('YYYY-MM'), in local time. The last one is 23:59:59.999 of the last day. */
export function monthBounds(monthKey: string): { startDate: Date; endDate: Date } {
  const [y, m] = monthKey.split('-').map(Number);
  return {
    startDate: new Date(y, m - 1, 1, 0, 0, 0, 0),
    endDate: new Date(y, m, 0, 23, 59, 59, 999),
  };
}

/** The day key ('YYYY-MM-DD') of a date in local time. */
export function dayKeyOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The day key a day before `dayKey` (the day keys are plain calendar days, so local time is never involved). */
function previousDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  return dayKeyOf(new Date(y, m - 1, d - 1));
}

/**
 * The header of a day group: "Hoje", "Ontem", or the weekday and the day with its month ("terça, 10 nov"). The
 * weekday comes from the calendar day itself, so it does not shift with the time zone.
 */
export function dayLabel(dayKey: string, todayKey: string, text: StatementTextFn = statementTextPt): string {
  if (dayKey === todayKey) return text('statementToday');
  if (dayKey === previousDayKey(todayKey)) return text('statementYesterday');
  const [y, m, d] = dayKey.split('-').map(Number);
  const weekday = text(`statementWeekday${new Date(y, m - 1, d).getDay()}` as StatementTextKey);
  // Only the first letter is capital (the header does not use CSS capitalize, which would also capitalize "nov")
  return text('statementDayFormat', {
    weekday: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`,
    day: d,
    month: text(`statementMonthShort${m}` as StatementTextKey),
  });
}

/** The effect of a transaction on the day's total: income adds, expense takes away, transfers and allocations are 0. */
export function signedAmount(type: string, amount: number): number {
  const value = Math.abs(Number(amount) || 0);
  if (type === 'INCOME') return value;
  if (type === 'EXPENSE') return -value;
  return 0;
}

export interface DayRow {
  id: string;
  dayKey: string;
  amount: number;
}

export interface DayGroup<T extends DayRow> {
  dayKey: string;
  /** Sum of the signed amounts of the rows of the day. */
  total: number;
  items: T[];
}

/** Groups the rows by day, the newest day first. Rows keep the order they came in inside each day. */
export function groupByDay<T extends DayRow>(rows: readonly T[]): DayGroup<T>[] {
  const byDay = new Map<string, DayGroup<T>>();
  for (const row of rows) {
    let group = byDay.get(row.dayKey);
    if (!group) {
      group = { dayKey: row.dayKey, total: 0, items: [] };
      byDay.set(row.dayKey, group);
    }
    group.items.push(row);
    group.total += row.amount;
  }
  return [...byDay.values()].sort((a, b) => (a.dayKey < b.dayKey ? 1 : a.dayKey > b.dayKey ? -1 : 0));
}

/** The rows of one account; 'all' keeps every row. A row with no account only shows under 'all'. */
export function filterByAccount<T extends { accountId?: string | null }>(rows: readonly T[], accountId: string): T[] {
  return accountId === 'all' ? [...rows] : rows.filter((row) => row.accountId === accountId);
}

/**
 * The total of a filtered list and how many rows it has: income adds, expense takes away, transfers and allocations
 * count as 0 (the day totals use the same rule). Summed in cents, so 0.1 + 0.2 does not leave a stray digit.
 */
export function listTotal(rows: readonly { type: string; amount: number }[]): { total: number; count: number } {
  let cents = 0;
  for (const row of rows) cents += Math.round(signedAmount(row.type, row.amount) * 100);
  return { total: cents / 100, count: rows.length };
}

/** Whether a row passes a pill. Despesas and Receitas read the sign of the type; No cartão reads the account. */
export function matchesShortFilter(row: { type: string; onCard: boolean }, filter: ShortFilter): boolean {
  switch (filter) {
    case 'todos':
      return true;
    case 'despesas':
      return row.type === 'EXPENSE';
    case 'receitas':
      return row.type === 'INCOME';
    case 'cartao':
      return row.onCard;
  }
}

/** How many captures the box shows: the first one while collapsed, all of them when open, and how many stay hidden. */
export function captureVisibleCount(total: number, open: boolean): { visible: number; rest: number } {
  const visible = open ? total : Math.min(1, total);
  return { visible, rest: total - visible };
}

/** The actions of a row, in the order of the desktop menu (TransactionActionsMenu). */
export type RowAction = 'view' | 'confirm' | 'markAsPaid' | 'markAsPending' | 'edit' | 'split' | 'refund' | 'delete';

export interface RowFacts {
  /** `paid` as the row has it: only `false` means pending. */
  paid: boolean | undefined;
  /** A read-only row (the desktop hides everything but "Ver detalhes"). */
  readOnly: boolean;
  /** The page can confirm this row now: it may be confirmed (pending income or expense) and the user may write. */
  canConfirm: boolean;
  /** The page can split this row now: an expense, not an invoice payment, with a dividing permission. */
  canSplit: boolean;
  /** P48 ticket 01: a paid purchase with something left to refund (canRefund in utils/refundLink). */
  canRefund?: boolean;
  /** Money moved to or from a savings of the bank: its amount and account come from the bank, so it is seen or deleted. */
  oneSided?: boolean;
}

/**
 * Which actions a row offers. Same conditions as the desktop menu: "Confirmar" replaces "Marcar como pago" for a
 * pending row (paymentMenuActions), "Marcar como pendente" is for paid rows, and the write actions need !readOnly.
 */
export function rowActions(f: RowFacts): RowAction[] {
  const actions: RowAction[] = ['view'];
  if (f.readOnly) return actions;
  if (f.oneSided) return [...actions, 'delete'];
  const isPaid = f.paid !== false;
  if (f.canConfirm && !isPaid) actions.push('confirm');
  if (!isPaid && !f.canConfirm) actions.push('markAsPaid');
  if (isPaid) actions.push('markAsPending');
  actions.push('edit');
  if (f.canSplit) actions.push('split');
  if (f.canRefund) actions.push('refund');
  actions.push('delete');
  return actions;
}

/** The second line of a capture in the box: its type, its account and when it happened, with empty parts left out. */
export function captureLineMeta(typeLabel: string, accountName: string | null, when: string): string {
  return [typeLabel, accountName, when].filter((part): part is string => !!part).join(' · ');
}

/**
 * The sign in front of a capture's amount: "+" for income, "−" for expense. A capture with no type yet (a transfer
 * between the user's own accounts) gets no sign, because it is neither income nor expense.
 */
export function captureAmountSign(type: string | null | undefined): '+' | '−' | '' {
  if (type === 'INCOME') return '+';
  if (type === 'EXPENSE') return '−';
  return '';
}

/* ---------- P47 #05: one line per entry ---------- */

/**
 * The second line of an entry, without what the first already says: the category only when it differs from the name;
 * the account only as a card icon (`card`), a cash account being the default that needs no word; who paid when it was
 * another person.
 */
export function extratoRowMeta(input: { name: string; category?: string | null; onCard: boolean; payer?: string | null }): { text: string; card: boolean } {
  const category = (input.category ?? '').trim();
  const sameAsName = category.toLocaleLowerCase('pt-BR') === input.name.trim().toLocaleLowerCase('pt-BR');
  const parts = [category && !sameAsName ? category : null, input.payer ?? null].filter((p): p is string => !!p);
  return { text: parts.join(' · '), card: input.onCard };
}

/** The total of a day says something only when the day has two entries or more (one entry is its own total). */
export const showDayTotal = (entries: number): boolean => entries >= 2;

/** How many filters are on, shown on "Filtros" while it is closed. */
export function activeFilterCount(input: { shortFilter: ShortFilter; accountId: string; upcoming?: boolean }): number {
  return (input.shortFilter !== 'todos' ? 1 : 0) + (input.accountId !== 'all' ? 1 : 0) + (input.upcoming ? 1 : 0);
}

/**
 * The period the Extrato asks the server for (P47 #24, the same at both widths): "Próximos" is everything dated after
 * today, of any month; else a range chosen in "Filtros"; else, while searching, every month; else the month of the header.
 */
export function extratoPeriod(input: {
  upcoming: boolean;
  /** Something is typed in the search: with no range of "Filtros", the search looks at every month (15/12/2026). */
  searching?: boolean;
  range: { startDate: Date | null; endDate: Date | null };
  monthKey: string;
  today: Date;
}): { startDate?: Date; endDate?: Date } {
  if (input.upcoming) {
    const tomorrow = new Date(input.today.getFullYear(), input.today.getMonth(), input.today.getDate() + 1);
    return { startDate: tomorrow };
  }
  if (input.range.startDate || input.range.endDate) {
    return { ...(input.range.startDate && { startDate: input.range.startDate }), ...(input.range.endDate && { endDate: input.range.endDate }) };
  }
  if (input.searching) return {};
  return monthBounds(input.monthKey);
}
