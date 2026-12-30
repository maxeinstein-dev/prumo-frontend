/**
 * Presentation logic of the Início tab below 768 px (lote R5). Pure: no React, so tools/fe-tests/t44_home_mobile.mts
 * runs it under tsx (HOME_MOBILE_MODULE points it at a mutated copy).
 *
 * It only shapes what the screen shows. The numbers come from the existing routes and helpers (cash flow, bills
 * checklist, accounts); nothing here pays, recalculates a balance or decides what the user should do.
 * Money: sums are done in whole cents, so a float never drifts.
 */
import { savingsMoveOf } from './captureSavings';
import { addDays, isDayKey, monthLabel, shortDate, toCents, type CashFlowEvent } from './cashFlow';
import type { Bill } from './billsChecklist';
import { reserveText } from './savingsGoalsPlan';
import { mismatchText, portfolioMismatches, type PortfolioCheck } from './openFinancePortfolio';
import { homeCount, homeTextPt, type HomeTx } from './homeTexts';
import { billDiffText, billLabel, cardMismatches, installmentGroups, type CardCheck } from './openFinanceCards';

/** Formats an amount given in whole cents (the screen passes its own currency formatter). */
export type CentsFormatter = (cents: number) => string;

/* ---------- sobra do mês ---------- */

export interface MonthLeftover {
  incomeCents: number;
  expenseCents: number;
  /** Income minus expense. */
  cents: number;
  /** Share of the income that is left, whole percent; null when there is no income. */
  percentOfIncome: number | null;
  tone: 'positive' | 'negative' | 'zero';
}

const safeCents = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? toCents(value) : 0);

/** "Quanto sobra": the month's income minus everything spent, from the month summary. */
export function monthLeftover(income: unknown, expense: unknown): MonthLeftover {
  return leftoverFromCents(safeCents(income), Math.abs(safeCents(expense)));
}

function leftoverFromCents(incomeCents: number, expenseCents: number): MonthLeftover {
  const cents = incomeCents - expenseCents;
  return {
    incomeCents,
    expenseCents,
    cents,
    percentOfIncome: incomeCents > 0 ? Math.round((cents / incomeCents) * 100) : null,
    tone: cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'zero',
  };
}

/** The line under the big number: a fact in words, never advice. */
export function leftoverHint(leftover: MonthLeftover, format: CentsFormatter, tx: HomeTx = homeTextPt): string {
  if (leftover.incomeCents === 0) {
    return leftover.expenseCents === 0 ? tx('homeHintNoIncomeNoExpense') : tx('homeHintNoIncome');
  }
  if (leftover.cents < 0) return tx('homeHintOver', { amount: format(-leftover.cents) });
  if (leftover.cents === 0) return tx('homeHintEven');
  return tx('homeHintFree', { percent: leftover.percentOfIncome ?? 0 });
}

/* ---------- sobra prevista ---------- */

/**
 * How many months ahead the month forecast reaches (GET /dashboard/month-forecast accepts 12 months).
 */
export const FORECAST_MONTHS_AHEAD = 12;

/** The period the cash flow route is asked for the current month, in days. */
const CURRENT_MONTH_FLOW_DAYS = 30;

export type ForecastPlan = { kind: 'past' } | { kind: 'beyond' } | { kind: 'flow'; days: number } | { kind: 'month' };

/**
 * What the screen must use to forecast the month chosen in the header: a past month has no projection (the cash flow
 * starts today); the current month uses the 30 days the screen already asks for; a month ahead, up to 12 months from
 * the current one, comes from the month forecast route (P45 L4); past that the forecast does not reach it.
 */
export function forecastPlan(today: string, monthKey: string): ForecastPlan {
  if (!isDayKey(today) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return { kind: 'beyond' };
  const todayMonth = today.slice(0, 7);
  if (monthKey < todayMonth) return { kind: 'past' };
  if (monthKey === todayMonth) return { kind: 'flow', days: CURRENT_MONTH_FLOW_DAYS };
  const ahead = (Number(monthKey.slice(0, 4)) - Number(todayMonth.slice(0, 4))) * 12 + Number(monthKey.slice(5, 7)) - Number(todayMonth.slice(5, 7));
  return ahead <= FORECAST_MONTHS_AHEAD ? { kind: 'month' } : { kind: 'beyond' };
}

export interface ProjectedLeftover {
  leftover: MonthLeftover;
  /** 'forecast' includes what is still to come; 'past' and 'beyond' are the posted amount only. */
  reach: 'forecast' | 'past' | 'beyond';
  /** What the month holds already (the cash summary), apart from what the forecast adds. */
  postedIncomeCents: number;
  postedExpenseCents: number;
  addedIncomeCents: number;
  addedExpenseCents: number;
}

/**
 * Sources the cash summary of the month does not hold yet: occurrences not generated, payroll, and card invoices due in
 * the month (the invoice is what leaves the account; the card purchase itself does not).
 */
const FORECAST_SOURCES: ReadonlySet<string> = new Set(['recurrence', 'payroll', 'invoice']);

/** Income and expense of the month to forecast from: the cash summary, or the month summary on an older backend. */
export function leftoverBase(overview: {
  summary?: { totalIncome?: unknown; totalExpense?: unknown } | null;
  cashSummary?: { totalIncome?: unknown; totalExpense?: unknown } | null;
}): { income: unknown; expense: unknown } {
  const base = overview.cashSummary ?? overview.summary;
  return { income: base?.totalIncome, expense: base?.totalExpense };
}

/** A pending entry of an earlier month, still unpaid: the cash flow brings it to today, so it leaves the account now. */
const lateFromEarlierMonth = (e: CashFlowEvent, monthKey: string): boolean =>
  e.source === 'pending' && e.overdue && isDayKey(e.originalDate ?? '') && (e.originalDate as string).slice(0, 7) < monthKey;

/**
 * The month's leftover forecast, by cash: what came into and left the cash accounts in the month (the cash summary,
 * where the invoice paid counts and a card purchase does not) plus the events the cash flow projects inside that month
 * and the summary does not hold: recurrence occurrences not generated yet, payroll, invoices, and pending entries of an
 * earlier month still unpaid (a pending entry of this month is already in the summary). Income adds, expense subtracts.
 */
export function projectedLeftover(input: { income: unknown; expense: unknown; events: readonly CashFlowEvent[]; today: string; monthKey: string }): ProjectedLeftover {
  const incomeCents = safeCents(input.income);
  const expenseCents = Math.abs(safeCents(input.expense));
  const plan = forecastPlan(input.today, input.monthKey);
  if (plan.kind !== 'flow') {
    // A month ahead is the month route's job; this is the fallback when that route is not there: only what was posted.
    return { leftover: leftoverFromCents(incomeCents, expenseCents), reach: plan.kind === 'month' ? 'beyond' : plan.kind, postedIncomeCents: incomeCents, postedExpenseCents: expenseCents, addedIncomeCents: 0, addedExpenseCents: 0 };
  }
  let addedIncomeCents = 0;
  let addedExpenseCents = 0;
  for (const e of input.events) {
    if (!(FORECAST_SOURCES.has(e.source) || lateFromEarlierMonth(e, input.monthKey)) || !isDayKey(e.date) || e.date.slice(0, 7) !== input.monthKey) continue;
    const cents = toCents(e.amount);
    if (cents > 0) addedIncomeCents += cents;
    else addedExpenseCents += -cents;
  }
  return {
    leftover: leftoverFromCents(incomeCents + addedIncomeCents, expenseCents + addedExpenseCents),
    reach: 'forecast',
    postedIncomeCents: incomeCents,
    postedExpenseCents: expenseCents,
    addedIncomeCents,
    addedExpenseCents,
  };
}

/** The title of the first card: "Sobra do mês"; "Sobra lançada" when the forecast cannot reach the month ("saldo previsto" is only the balance of the accounts, in the Fluxo). */
export function leftoverTitle(reach: ProjectedLeftover['reach'], tx: HomeTx = homeTextPt): string {
  return tx(reach === 'forecast' ? 'homeTitleForecast' : reach === 'past' ? 'homeTitlePast' : 'homeTitlePosted');
}

/** The fact under the hint: what the forecast added, or that it does not reach the month. Null when there is nothing to add. */
export function leftoverNote(reach: ProjectedLeftover['reach'], monthName: string, addedIncomeCents: number, addedExpenseCents: number, format: CentsFormatter, tx: HomeTx = homeTextPt): string | null {
  if (reach === 'past') return null;
  if (reach === 'beyond') return tx('homeNoteBeyond', { month: monthName });
  const parts: string[] = [];
  if (addedIncomeCents > 0) parts.push(tx('homeNoteIncome', { amount: format(addedIncomeCents) }));
  if (addedExpenseCents > 0) parts.push(tx('homeNoteExpense', { amount: format(addedExpenseCents) }));
  if (parts.length === 0) return tx('homeNoteNothingMore', { month: monthName });
  return tx('homeNoteIncludes', { parts: parts.join(tx('homeNoteJoin')), month: monthName });
}

/* ---------- saldos por conta ---------- */

/** Days the "most used" ranking looks back, today included. */
export const USAGE_DAYS = 30;

/** How many transactions each account had in the last 30 days (today included); no account or a bad day is skipped. */
export function accountUsage(transactions: ReadonlyArray<{ accountId?: string | null; date: unknown }>, today: string): Map<string, number> {
  const usage = new Map<string, number>();
  if (!isDayKey(today)) return usage;
  const from = addDays(today, -(USAGE_DAYS - 1));
  for (const t of transactions) {
    if (!t.accountId) continue;
    const day = String(t.date).slice(0, 10);
    if (!isDayKey(day) || day < from || day > today) continue;
    usage.set(t.accountId, (usage.get(t.accountId) ?? 0) + 1);
  }
  return usage;
}

export interface BalanceAccount {
  id: string;
  name: string;
  balance: number;
}

export type BalanceCell = { kind: 'account'; id: string; name: string; cents: number } | { kind: 'more'; count: number; cents: number };

/** How many account cells the row has at most (the last one may be "Mais N contas"). */
export const MAX_BALANCE_CELLS = 3;

/**
 * The row of balances: the most used accounts first (ties by name, so the order never jumps). Up to three accounts all
 * show; with more, the two most used and one "Mais N contas" cell with the sum of the others.
 */
export function balanceCells(accounts: readonly BalanceAccount[], usage: ReadonlyMap<string, number>): BalanceCell[] {
  const ordered = [...accounts].sort(
    (a, b) =>
      (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) ||
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const cell = (a: BalanceAccount): BalanceCell => ({ kind: 'account', id: a.id, name: a.name, cents: safeCents(a.balance) });
  if (ordered.length <= MAX_BALANCE_CELLS) return ordered.map(cell);
  const shown = ordered.slice(0, MAX_BALANCE_CELLS - 1).map(cell);
  const rest = ordered.slice(MAX_BALANCE_CELLS - 1);
  return [...shown, { kind: 'more', count: rest.length, cents: rest.reduce((sum, a) => sum + safeCents(a.balance), 0) }];
}

/* ---------- contas a pagar ---------- */

export type BillSituationKind = 'overdue' | 'pending' | 'paid';

/** The single badge of a bill: Pendente until the due day, Atrasada when it passed unpaid, Paga when paid. */
export function billSituation(bill: Pick<Bill, 'overdue'>, paid = false, tx: HomeTx = homeTextPt): { kind: BillSituationKind; label: string } {
  if (paid) return { kind: 'paid', label: tx('homeBillPaid') };
  return bill.overdue ? { kind: 'overdue', label: tx('homeBillOverdue') } : { kind: 'pending', label: tx('homeBillPending') };
}

/** The detail line of a bill: its due day; an invoice also names its month. */
export function billDetail(bill: Pick<Bill, 'kind' | 'overdue' | 'dueDate' | 'invoiceMonth'>, tx: HomeTx = homeTextPt): string {
  const date = shortDate(bill.dueDate);
  if (bill.kind === 'invoice' && bill.invoiceMonth) return tx(bill.overdue ? 'homeBillInvoiceOverdue' : 'homeBillInvoiceDue', { month: monthLabel(bill.invoiceMonth), date });
  return tx(bill.overdue ? 'homeBillOverdueDetail' : 'homeBillDueDetail', { date });
}

/** The amount as the list shows it: an estimate carries "≈" in the text, not only a colour. */
export function billAmountText(bill: Pick<Bill, 'amountCents' | 'estimated'>, format: CentsFormatter): string {
  return `${bill.estimated ? '≈ ' : ''}${format(bill.amountCents)}`;
}

/** The name of a line: a savings-goal contribution reads "Guardar: <meta>", any other its description. */
export function billName(bill: Pick<Bill, 'description'> & { kind?: string }, tx: HomeTx = homeTextPt): string {
  if (bill.kind === 'reserve') return reserveText(bill.description, null);
  return bill.description || tx('homeBillNoDescription');
}

/** The accessible name of a bill's check box: bill, due day, situation and amount. */
export function billA11yName(bill: Pick<Bill, 'description' | 'dueDate' | 'overdue' | 'amountCents' | 'estimated'> & { kind?: string }, format: CentsFormatter, paid = false, tx: HomeTx = homeTextPt): string {
  const name = billName(bill, tx);
  const amount = bill.estimated ? tx('homeBillEstimatedAmount', { amount: format(bill.amountCents) }) : format(bill.amountCents);
  return tx('homeBillA11y', { name, date: shortDate(bill.dueDate), situation: billSituation(bill, paid, tx).label, amount });
}

/** The line under the total of the bills: what is left to pay and how many are overdue. */
export function billsHint(bills: readonly Pick<Bill, 'overdue'>[], monthName: string, tx: HomeTx = homeTextPt): { lead: string; overdue: string | null } {
  if (bills.length === 0) return { lead: tx('homeBillsAllPaidIn', { month: monthName }), overdue: null };
  const late = bills.filter((b) => b.overdue).length;
  return { lead: tx('homeBillsLeftIn', { month: monthName }), overdue: late > 0 ? homeCount(tx, 'homeLate', late) : null };
}

/** "N de M pagas"; empty when there is nothing at all. */
export function paidCounterText(paid: number, total: number, tx: HomeTx = homeTextPt): string {
  const p = Math.max(0, Math.floor(Number.isFinite(paid) ? paid : 0));
  const t = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0));
  return t === 0 ? '' : tx('homePaidCounter', { paid: p, total: t });
}

const billCount = (count: number, tx: HomeTx): string => homeCount(tx, 'homeBillCount', count);

/** The accessible name of a due-day pill: "Dia 10, 2 contas". */
export function dayPillName(day: string, count: number, tx: HomeTx = homeTextPt): string {
  return tx('homeDayPill', { day: isDayKey(day) ? day.slice(8, 10) : '', bills: billCount(count, tx) });
}

/** The accessible name of the overdue pill. */
export function overduePillName(count: number, tx: HomeTx = homeTextPt): string {
  return tx('homeOverduePill', { bills: billCount(count, tx) });
}

/* ---------- próxima fatura ---------- */

export interface NextInvoice {
  /** Id of the card. */
  sourceId: string;
  description: string;
  amountCents: number;
  /** The day it is really due (the original day of an overdue one). */
  dueDate: string;
  invoiceMonth: string | null;
  overdue: boolean;
  estimated: boolean;
}

/** The invoice to pay first: the outflows of source "invoice" in the cash flow answer, overdue first, then by due day. */
export function nextInvoice(events: readonly CashFlowEvent[], today: string): NextInvoice | null {
  const invoices: NextInvoice[] = [];
  for (const e of events) {
    if (e.source !== 'invoice') continue;
    const cents = toCents(e.amount);
    if (cents >= 0) continue;
    invoices.push({
      sourceId: e.sourceId,
      description: e.description,
      amountCents: -cents,
      dueDate: e.overdue && isDayKey(e.originalDate) ? e.originalDate : e.date,
      invoiceMonth: e.invoiceMonth,
      overdue: e.overdue || e.date < today,
      estimated: e.certainty === 'estimated',
    });
  }
  invoices.sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0) || (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0));
  return invoices[0] ?? null;
}

/** "vence hoje", "vence amanhã", "vence 12/12" or "venceu 08/11"; empty for a bad day. */
export function invoiceDueText(dueDate: string, today: string, tx: HomeTx = homeTextPt): string {
  if (!isDayKey(dueDate) || !isDayKey(today)) return '';
  if (dueDate === today) return tx('homeInvoiceToday');
  if (dueDate === addDays(today, 1)) return tx('homeInvoiceTomorrow');
  return tx(dueDate < today ? 'homeInvoiceOverdue' : 'homeInvoiceDue', { date: shortDate(dueDate) });
}

/* ---------- faixas de aviso ---------- */

/** The balance check of one linked account (GET /open-finance/balances, P25 L3). */
export interface BalanceGap {
  prumoAccountId: string;
  accountName: string;
  /** bank - Prumo, in cents. */
  diffCents: number;
  estimated: boolean;
  alert: boolean;
  /** Open Finance drafts of the account still waiting in the box (income +, expense -). */
  pendingCents?: number;
  /** When the bank balance was read (ISO). */
  at?: string | null;
  /** Entries made after that reading: they are not in the bank balance, and the difference already leaves them out. */
  entriesAfterReading?: number;
}

/** "HH:MM" of an instant in the time zone of the device (no zone fixed here: the instant arrives in UTC). */
function readingTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  return parts;
}

/** "R$ 1.234,56" without the sign (the text says more or less). */
function brl(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

export interface WarningStrip {
  id: 'captures' | 'captureBacklog' | 'negative' | `balance:${string}` | `portfolio:${string}` | `card:${string}` | `installments:${string}`;
  title: string;
  subtitle: string;
  /** Route the strip opens. */
  to: string;
}

/** The strips of the Início: shown only when there is something to say, and only facts. */
export function warningStrips(input: {
  captures: number;
  negativeDate: string | null;
  balances?: readonly BalanceGap[];
  portfolios?: readonly PortfolioCheck[];
  cards?: readonly CardCheck[];
}, tx: HomeTx = homeTextPt): WarningStrip[] {
  const strips: WarningStrip[] = [];
  const captures = Number.isFinite(input.captures) ? Math.floor(input.captures) : 0;
  if (captures > 0) {
    strips.push({
      id: 'captures',
      title: homeCount(tx, 'homeCaptures', captures),
      subtitle: tx('homeStripCapturesSubtitle'),
      to: '/app/transactions',
    });
  }
  for (const gap of input.balances ?? []) {
    if (!gap.alert || !Number.isFinite(gap.diffCents) || gap.diffCents === 0) continue;
    strips.push({
      id: `balance:${gap.prumoAccountId}`,
      title: tx('homeStripBalanceTitle', { account: gap.accountName }),
      subtitle: tx(gap.diffCents > 0 ? 'homeStripBalanceMore' : 'homeStripBalanceLess', {
        amount: brl(gap.diffCents),
        estimate: gap.estimated ? tx('homeStripBalanceEstimate') : '',
        pending: (gap.pendingCents ? tx('homeStripBalancePending', { amount: brl(gap.pendingCents) }) : '')
          + (gap.at && gap.entriesAfterReading && gap.entriesAfterReading > 0
            ? tx(gap.entriesAfterReading === 1 ? 'homeStripBalanceReadingOne' : 'homeStripBalanceReadingMany', { time: readingTime(gap.at), count: gap.entriesAfterReading })
            : ''),
      }),
      to: '/app/accounts',
    });
  }
  // P25 L5: only a quantity difference or an asset on one side warns (a buy or sale missing in Prumo).
  for (const check of input.portfolios ?? []) {
    const mismatches = portfolioMismatches(check);
    if (mismatches.length === 0) continue;
    strips.push({
      id: `portfolio:${check.prumoAccountId}`,
      title: tx('homeStripPortfolioTitle', { account: check.accountName }),
      subtitle: mismatchText(mismatches[0]) + (mismatches.length > 1 ? tx('homeStripAndMore', { count: mismatches.length - 1 }) : ''),
      to: `/app/investments/${check.prumoAccountId}`,
    });
  }
  // P25 card lot: a closed bill that differs from the Prumo invoice by more than R$ 1.
  for (const check of input.cards ?? []) {
    const mismatches = cardMismatches(check);
    if (mismatches.length === 0) continue;
    const first = mismatches[0];
    strips.push({
      id: `card:${check.prumoAccountId}`,
      title: tx('homeStripCardTitle', { account: check.accountName }),
      subtitle: `${billLabel(first)}: ${billDiffText(first.diffCents!)}` + (mismatches.length > 1 ? tx('homeStripAndMore', { count: mismatches.length - 1 }) : ''),
      to: `/app/credit-cards?card=${encodeURIComponent(check.prumoAccountId)}${first.month ? `&month=${first.month}` : ''}`,
    });
  }
  // P25 L7: installments of the card at the bank different from Prumo's (month, or on one side only).
  for (const check of input.cards ?? []) {
    const groups = installmentGroups(check);
    if (groups.length === 0) continue;
    strips.push({
      id: `installments:${check.prumoAccountId}`,
      title: tx('homeStripInstallmentsTitle', { account: check.accountName }),
      subtitle: `${groups[0].title}: ${groups[0].short}` + (groups.length > 1 ? tx('homeStripAndMore', { count: groups.length - 1 }) : ''),
      to: `/app/credit-cards?card=${encodeURIComponent(check.prumoAccountId)}`,
    });
  }
  if (isDayKey(input.negativeDate)) {
    strips.push({ id: 'negative', title: tx('homeStripNegativeTitle', { date: shortDate(input.negativeDate) }), subtitle: tx('homeStripNegativeSubtitle'), to: '/app/cash-flow' });
  }
  return strips;
}

/* ---------- P50 ticket 01: the Caixa de capturas over the limit ---------- */

/** `backlog` of GET /captures/count: the server decides the limit (more than 2 days waiting, or 10 or more). */
export interface CaptureBacklog {
  pending: number;
  oldestWaitingDays: number | null;
  overLimit: boolean;
}

const wholeCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** The backlog the server sent, or null when it sent none (an older server) or something else: then nothing shows. */
export function parseCaptureBacklog(raw: unknown): CaptureBacklog | null {
  if (!raw || typeof raw !== 'object') return null;
  const { pending, oldestWaitingDays, overLimit } = raw as Record<string, unknown>;
  if (!wholeCount(pending) || typeof overLimit !== 'boolean') return null;
  if (oldestWaitingDays !== null && !wholeCount(oldestWaitingDays)) return null;
  return { pending, oldestWaitingDays, overLimit };
}

/**
 * The line of the Início and of the Extrato when the Caixa is over the limit: "Caixa com N capturas esperando" (one
 * number), the age of the oldest as the explanation behind the "i", and the Caixa as where it goes. Null under the limit,
 * so the line goes away by itself once enough captures are confirmed or dismissed.
 */
export function captureBacklogStrip(backlog: CaptureBacklog | null | undefined, tx: HomeTx = homeTextPt): WarningStrip | null {
  if (!backlog || !backlog.overLimit || backlog.pending <= 0) return null;
  const days = backlog.oldestWaitingDays;
  return {
    id: 'captureBacklog',
    title: homeCount(tx, 'homeBacklogTitle', backlog.pending),
    subtitle: days === null || days <= 0 ? tx('homeBacklogOldestToday') : homeCount(tx, 'homeBacklogOldest', days),
    to: '/app/captures',
  };
}

/* ---------- P27 L2: three questions in at most four blocks (specs/redesign-enxuto.md) ---------- */

/** The Início may have at most four blocks; a new one comes in only by taking one out (rule 1 and 2 of the spec). */
export const HOME_MAX_BLOCKS = 4;

export type HomeBlock = 'leftover' | 'bills' | 'savings' | 'watch';

/** The blocks of the Início, in order; "what to look at" is drawn only when there is something. */
export function homeBlocks(input: { hasWatch: boolean }): HomeBlock[] {
  const blocks: HomeBlock[] = ['leftover', 'bills', 'savings'];
  if (input.hasWatch) blocks.push('watch');
  return blocks.slice(0, HOME_MAX_BLOCKS);
}

/** "Faltam 2" + "de 9" while something is unpaid; one line when everything is paid or there is nothing. */
export function billsHeadline(progress: { paid: number; total: number }, tx: HomeTx = homeTextPt): { done: boolean; title: string; of: string } {
  const total = Math.max(0, Math.floor(progress.total));
  const paid = Math.min(total, Math.max(0, Math.floor(progress.paid)));
  if (total === 0) return { done: true, title: tx('homeBillsNone'), of: '' };
  if (paid === total) return { done: true, title: tx('homeBillsAllPaid', { paid, total }), of: '' };
  return { done: false, title: tx('homeBillsLeftTitle', { count: total - paid }), of: tx('homeBillsOf', { total }) };
}

/**
 * The line of the leftover block about captures still waiting: they are not in the balances nor in the leftover yet
 * (the balance check of P25 keeps them apart too). The sum of the expenses shows only when every capture was read and
 * has an amount; otherwise only the count, never a smaller number. Nothing when the Caixa is over the limit (`backlog`):
 * the line on top (captureBacklogStrip) then says the count once. Money put into a savings of a goal is not an expense.
 */
export function capturesLine(
  count: number,
  items: ReadonlyArray<{ type: string | null; amount: number | null; parsed?: unknown }>,
  money: CentsFormatter,
  tx: HomeTx = homeTextPt,
  backlog: CaptureBacklog | null = null,
): string | null {
  const n = Number.isFinite(count) ? Math.floor(count) : 0;
  if (n <= 0) return null;
  // P50 13: one number per card (P47). With the Caixa over the limit its line on top already says the count.
  if (captureBacklogStrip(backlog, tx)) return null;
  const head = homeCount(tx, 'homeCaptures', n);
  if (items.length !== n || items.some((i) => i.amount === null || !Number.isFinite(i.amount))) return head;
  const out = items.filter((i) => i.type === 'EXPENSE' && !savingsMoveOf(i.parsed)).reduce((sum, i) => sum + toCents(i.amount as number), 0);
  return out > 0 ? tx('homeCapturesOut', { head, amount: money(out) }) : head;
}

/** One line for the notices of the Início: itself when only one, the count when several (the list opens). */
export interface HomeNotice {
  title: string;
  subtitle: string;
  /** Route of the only notice; null when several (the screen opens the list). */
  to: string | null;
  items: WarningStrip[];
}

const BANK_STRIP = /^(balance|portfolio|card|installments):/;

export function homeNotice(strips: readonly WarningStrip[], tx: HomeTx = homeTextPt): HomeNotice | null {
  const items = strips.filter((s) => s.id !== 'captures');
  if (items.length === 0) return null;
  if (items.length === 1) return { title: items[0].title, subtitle: items[0].subtitle, to: items[0].to, items };
  const allBank = items.every((s) => BANK_STRIP.test(s.id));
  return {
    title: tx(allBank ? 'homeNoticeBankDiffs' : 'homeNoticeWarnings', { count: items.length }),
    subtitle: tx('homeNoticeSubtitle', { title: items[0].title, count: items.length - 1 }),
    to: null,
    items,
  };
}

/**
 * P47 #06: a notice stays red on top only when it is about a balance (or is not a difference with the bank); the
 * differences of a card, its installments or the portfolio go to a discreet line at the end of the screen.
 */
export function homeNoticeUrgent(notice: Pick<HomeNotice, 'items'>): boolean {
  return notice.items.some((s) => !/^(card|installments|portfolio):/.test(s.id));
}

/** GET /dashboard/home (P27 L2). */
export interface HomeSummaryData {
  month: string;
  elapsedPercent: number;
  savings: { savedCents: number; goalCents: number | null; accumulatedCents: number; estimated: boolean };
  /** P36: "dinheiro em conta" and the card debt; absent on a backend older than P36 L1 (the screen falls back). */
  moneyInAccountsCents?: number;
  cardDebt?: unknown;
  watch: {
    items: Array<{ kind: string; key: string; label: string; cents: number }>;
    /** Today is what was paid; `forecastCents` adds the planned entries (decision of 02/12/2026). */
    categories: Array<{ categoryName: string; state: 'over' | 'forecast' | 'ahead'; paidCents: number; forecastCents: number; limitCents: number; pacePercent: number | null }>;
  };
}

/** "Consegui economizar?": saved against the Investimentos budget, and the accumulated. */
export function savingsView(s: HomeSummaryData['savings'], money: CentsFormatter, tx: HomeTx = homeTextPt): {
  /** Null without a goal: nothing is measured as saved then, so no big number. */
  amount: string | null;
  line: string;
  percent: number | null;
  done: boolean;
  accumulated: string;
} {
  const accumulated = tx('homeSavingsAccumulated', { amount: `${s.estimated ? '≈ ' : ''}${money(s.accumulatedCents)}` });
  if (s.goalCents === null || s.goalCents <= 0) {
    return { amount: null, line: tx('homeSavingsNoGoal'), percent: null, done: false, accumulated };
  }
  const done = s.savedCents >= s.goalCents;
  return {
    amount: money(s.savedCents),
    line: done ? tx('homeSavingsGoalHit') : tx('homeSavingsOfPlanned', { amount: money(s.goalCents) }),
    percent: Math.min(100, Math.max(0, Math.round((s.savedCents / s.goalCents) * 100))),
    done,
    accumulated,
  };
}

const WATCH_ITEMS_SHOWN = 3;
const WHY_KEY: Record<string, 'homeWatchDuplicate' | 'homeWatchNew'> = { DUPLICATE: 'homeWatchDuplicate', NEW: 'homeWatchNew' };

/** "Para olhar": up to three entries with the reason, then the categories over or ahead of their budget. */
export function watchView(
  s: Pick<HomeSummaryData, 'elapsedPercent' | 'watch'>,
  categoryLabel: (name: string) => string,
  money: CentsFormatter,
  tx: HomeTx = homeTextPt,
): {
  itemsTitle: string | null;
  items: Array<{ key: string; title: string; why: string; amount: string }>;
  moreItems: number;
  categories: Array<{ key: string; name: string; text: string; tone: 'over' | 'forecast' | 'ahead'; percent: number; amounts: string }>;
} {
  const all = s.watch.items;
  return {
    itemsTitle: all.length === 0 ? null : homeCount(tx, 'homeWatchEntries', all.length),
    items: all.slice(0, WATCH_ITEMS_SHOWN).map((i) => ({ key: `${i.kind}:${i.key}`, title: i.label, why: WHY_KEY[i.kind] ? tx(WHY_KEY[i.kind]) : '', amount: money(i.cents) })),
    moreItems: Math.max(0, all.length - WATCH_ITEMS_SHOWN),
    categories: s.watch.categories.map((c) => {
      const pct = c.limitCents > 0 ? Math.round((c.paidCents / c.limitCents) * 100) : 0;
      const forecastPast = c.forecastCents - c.limitCents;
      const text =
        c.state === 'over'
          ? tx('homeWatchOver', { amount: money(c.paidCents - c.limitCents) }) + (c.forecastCents > c.paidCents ? tx('homeWatchOverForecast', { amount: money(forecastPast) }) : '')
          : c.state === 'forecast'
            ? tx('homeWatchWillExceed', { amount: money(forecastPast) })
            : c.pacePercent !== null && c.pacePercent !== pct
              ? tx('homeWatchPaceNoFixed', { pace: c.pacePercent, elapsed: s.elapsedPercent })
              : tx('homeWatchPaceOfCap', { percent: pct, elapsed: s.elapsedPercent });
      return { key: c.categoryName, name: categoryLabel(c.categoryName), text, tone: c.state, percent: Math.min(100, pct), amounts: tx('homeWatchAmounts', { paid: money(c.paidCents), limit: money(c.limitCents) }) };
    }),
  };
}

/** Where "Para olhar" opens: the Gastos screen explains both the entries and the categories (P27 L6). */
export function watchTarget(_watch: HomeSummaryData['watch']): string {
  return '/app/spending';
}
