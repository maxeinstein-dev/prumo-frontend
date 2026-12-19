/**
 * P48 09: previsto × recebido. The events of an employment (13th installment, vacation, FGTS birthday withdrawal) carry
 * `received: { transactionId, date, amount } | null` from the server: the entry that covers the event ("Lançar a partir
 * deste" in the Fluxo or "Já recebi" here). Pure: no React, no API.
 */

export interface PayrollReceived {
  transactionId: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** Reais. */
  amount: number;
}

/** What the line of the event shows: the forecast, and the received amount only when it differs (P47: one number when equal). */
export interface ReceivedSummary {
  transactionId: string;
  date: string;
  forecastCents: number;
  receivedCents: number | null;
}

const cents = (reais: number): number => Math.round(reais * 100);

export function receivedSummary(forecast: number, received: PayrollReceived | null | undefined): ReceivedSummary | null {
  if (!received) return null;
  const forecastCents = cents(forecast);
  const receivedCents = cents(received.amount);
  return { transactionId: received.transactionId, date: received.date, forecastCents, receivedCents: receivedCents === forecastCents ? null : receivedCents };
}

/** Where "Ver lançamento" goes: the Extrato with the incomes of the day the money came in. */
export function receivedLink(received: Pick<PayrollReceived, 'date'>): string {
  const day = received.date.slice(0, 10);
  return `/app/transactions?type=INCOME&startDate=${day}&endDate=${day}`;
}

/** Days before and after the forecast date where "Já recebi" looks for the entry. */
export const RECEIVED_WINDOW_DAYS = 45;

function addDays(day: string, n: number): string {
  const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string): number =>
  Math.round(Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

export function receivedWindow(eventDate: string): { from: string; to: string } {
  return { from: addDays(eventDate, -RECEIVED_WINDOW_DAYS), to: addDays(eventDate, RECEIVED_WINDOW_DAYS) };
}

/** "Já recebi" only on an event not covered yet, dated at most 45 days from today (one far ahead cannot have come in). */
export function canMarkReceived(event: { date: string; received?: PayrollReceived | null }, today: string): boolean {
  return !event.received && daysBetween(event.date, today) <= RECEIVED_WINDOW_DAYS;
}

/** A row of GET /transactions, as far as "Já recebi" reads it. */
export interface ReceivedCandidateRow {
  id: string;
  type?: string;
  amount: number | string;
  date: string;
  accountId?: string | null;
  isRefund?: boolean | null;
  payrollEventKey?: string | null;
  recurringTransactionId?: string | null;
  description?: string | null;
}

/**
 * The entries "Já recebi" offers: incomes that are not refunds, cover no event and are not the occurrence of a
 * recurrence (the server refuses those), of the receiving account (any account when it is not known), within the window
 * around the forecast date; the closest to it first (a tie keeps the order of the list).
 */
export function receivedCandidates<T extends ReceivedCandidateRow>(rows: readonly T[], eventDate: string, accountId: string | null): T[] {
  const { from, to } = receivedWindow(eventDate);
  return rows
    .filter((r) => {
      const day = String(r.date).slice(0, 10);
      return r.type === 'INCOME' && !r.isRefund && !r.payrollEventKey && !r.recurringTransactionId && (!accountId || r.accountId === accountId) && day >= from && day <= to;
    })
    .sort((a, b) => daysBetween(String(a.date), eventDate) - daysBetween(String(b.date), eventDate));
}

/** The key of an event, as the server stores it on the entry (payrollEventKey in the backend's payroll-events.ts). */
export type PayrollEventRef = { kind: 'vacation'; vacationId: string } | { kind: 'thirteenth'; year: number; installment: 1 | 2 } | { kind: 'fgts_birthday'; year: number };

export function payrollEventKey(ref: PayrollEventRef): string {
  if (ref.kind === 'vacation') return `vacation:${ref.vacationId}`;
  if (ref.kind === 'thirteenth') return `thirteenth:${ref.year}:${ref.installment}`;
  return `fgts_birthday:${ref.year}`;
}
