/**
 * What the screens say about an installment (P31 L4): the "2/3" of a row, the ways of deleting a series and the preview
 * shown before saving. Pure: no React, no network. The division is the same as the server's (installment-rule.ts in the
 * backend): integer cents, the rest on the FIRST installment.
 */
import { investMonthLong } from './investTexts';
import { appTx } from './appTexts';
import { appLocale } from './locale';
import { monthLabel } from './mobileShell';

/** "2/3" for an installment of a purchase; null for a single purchase or a number that does not fit the total. */
export function installmentTag(number?: number | null, total?: number | null): string | null {
  if (!number || !total || total < 2 || number < 1 || number > total) return null;
  return `${number}/${total}`;
}

/** The description with its number, once: "Loja (2/3)". A description that already carries the number is kept. */
export function describeInstallment(description: string, number?: number | null, total?: number | null): string {
  const tag = installmentTag(number, total);
  if (!tag) return description;
  if (description.includes(tag)) return description;
  return description.trim() ? `${description} (${tag})` : `(${tag})`;
}

export type InstallmentDeleteScope = 'one' | 'following' | 'all';

/** The options the dialog offers. "following" on the first installment is "all", on the last it is "one": left out. */
export function deleteScopes(number?: number | null, total?: number | null): InstallmentDeleteScope[] {
  if (!installmentTag(number, total)) return ['one'];
  if (number === 1 || number === total) return ['one', 'all'];
  return ['one', 'following', 'all'];
}

const pad = (n: number) => String(n).padStart(2, '0');
const lastDayOf = (year: number, month1: number) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

/**
 * Amounts of the installments, in integer cents: the total divided by the count, the cents that are left on the FIRST
 * installment (10000 in 3 -> 3334, 3333, 3333). Mirror of installmentAmountsCents in the backend.
 */
export function installmentAmountsCents(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count);
  const rest = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + rest : base));
}

/**
 * Invoice month ('YYYY-MM') of a purchase day on a card with this closing day: the closing day starts the next invoice
 * (closing 3: 02/12 is December, 03/12 is January). A closing day past the end of a short month closes on its last day.
 * Without a closing day the invoice is the calendar month. Mirror of creditCardInvoiceWindow in the backend.
 */
export function invoiceMonthOf(date: string, closingDay: number | null | undefined): string {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  let year = y;
  let month = m;
  if (closingDay && d >= Math.min(closingDay, lastDayOf(y, m))) {
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return `${year}-${pad(month)}`;
}

const monthWords = (month: string) => investMonthLong(Number(month.slice(5, 7)) - 1) ?? '';

/** 'YYYY-MM' as "janeiro de 2027". */
export const monthWithYear = (month: string): string => monthLabel(month);

const brl = (cents: number) => (cents / 100).toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface InstallmentPreview {
  text: string;
  amounts: number[];
  /** 'YYYY-MM' of the first installment's invoice; null when the invoice was not asked for. */
  firstInvoice: string | null;
}

/**
 * The line shown before saving a purchase in installments: "3x de R$ 33,34 + 33,33 + 33,33, primeira na fatura de
 * janeiro". null when there is nothing to say (one installment, no total, no date). `withInvoice: false` leaves the
 * invoice out (the card is not known); a card with no closing day gets the calendar month.
 */
export function installmentPreview(input: {
  total: number;
  installments: number;
  date: string;
  closingDay?: number | null;
  withInvoice?: boolean;
}): InstallmentPreview | null {
  const { total, installments, date } = input;
  if (!Number.isInteger(installments) || installments < 2 || !(total > 0) || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  const cents = installmentAmountsCents(Math.round(total * 100), installments);
  const first = cents[0];
  const rest = cents[1];
  const equal = first === rest;
  let amountsText: string;
  if (equal) amountsText = appTx('appInsEqual', { n: installments, amount: brl(first) });
  else if (installments <= 3) amountsText = appTx('appInsFew', { n: installments, first: brl(first), rest: cents.slice(1).map(brl).join(' + ') });
  else amountsText = appTx('appInsMany', { n: installments, first: brl(first), rest: brl(rest), others: installments - 1 });
  const withInvoice = input.withInvoice !== false;
  const firstInvoice = withInvoice ? invoiceMonthOf(date, input.closingDay) : null;
  const text = firstInvoice ? appTx('appInsFirstInvoice', { amounts: amountsText, month: monthWords(firstInvoice) }) : amountsText;
  return { text, amounts: cents.map((c) => c / 100), firstInvoice };
}

const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

/**
 * How many installments an option of the delete dialog would delete that already sit in a CLOSED invoice (a statement
 * the user may have paid or reconciled). Installment j is in the invoice of this one + (j - n): the server's rule dates
 * the installments one per invoice. Closed means before the invoice that is open today (the one `today` falls in).
 * `following` counts from this installment on, `all` from the first. Zero for a row that is not an installment.
 */
export function closedInvoiceCounts(input: {
  date: string;
  number?: number | null;
  total?: number | null;
  closingDay?: number | null;
  today: string;
}): { following: number; all: number } {
  const { number, total } = input;
  if (!installmentTag(number, total)) return { following: 0, all: 0 };
  const own = monthIndex(invoiceMonthOf(input.date, input.closingDay));
  const open = monthIndex(invoiceMonthOf(input.today, input.closingDay));
  let following = 0;
  let all = 0;
  for (let j = 1; j <= total!; j++) {
    if (own + (j - number!) >= open) continue;
    all += 1;
    if (j >= number!) following += 1;
  }
  return { following, all };
}

/** "2 parcelas já estão em faturas fechadas": the text for `count` installments (`{n}` is replaced); null when none. */
export function closedInvoiceWarning(count: number, texts: { one: string; many: string }): string | null {
  if (!(count > 0)) return null;
  return (count === 1 ? texts.one : texts.many).replace('{n}', String(count));
}

/** What to do with the refunds linked to the installments being deleted (P48 ticket 03, same choice as ticket 02). */
export type InstallmentRefundsChoice = 'delete' | 'keep';

/**
 * The route that deletes a series: the household always goes along (only its rows are deleted); fromNumber only for
 * "following"; `refunds` only once the user chose what happens to the linked refunds (P48 ticket 03).
 */
export function installmentSeriesPath(installmentId: string, opts: { householdId?: string | null; fromNumber?: number; refunds?: InstallmentRefundsChoice }): string {
  const query = [
    opts.householdId ? `householdId=${encodeURIComponent(opts.householdId)}` : '',
    opts.fromNumber ? `fromNumber=${opts.fromNumber}` : '',
    opts.refunds ? `refunds=${opts.refunds}` : '',
  ].filter(Boolean).join('&');
  return `/transactions/installments/${encodeURIComponent(installmentId)}${query ? `?${query}` : ''}`;
}

export interface DeleteInstallmentsResult {
  deleted: string[];
  error: Error | null;
}

/**
 * Deletes an installment, or the following ones, or the whole purchase (P31 L4b). "only this" is the plain delete of
 * that row. "following" and "all" are ONE call to the series route: the server deletes them in a single database
 * transaction, so either every installment is gone or none is (the card limit and the invoices never end up half
 * done). A row with no installmentId, or "following" without a number, cannot be deleted as a series: that answers an error
 * and deletes nothing (it never falls back to deleting just that row).
 */
export async function deleteInstallmentScope(input: {
  current: { id?: string; installmentId?: string | null; installmentNumber?: number | null };
  scope: InstallmentDeleteScope;
  deleteOne: (id: string, options?: { refunds: InstallmentRefundsChoice }) => Promise<unknown>;
  deleteSeries: (installmentId: string, fromNumber?: number, refunds?: InstallmentRefundsChoice) => Promise<{ deletedIds: string[] }>;
  /** P48 ticket 03: the choice about the linked refunds, once the server asked for it (409 TRANSACTION_PURCHASE_HAS_REFUNDS). */
  refunds?: InstallmentRefundsChoice;
}): Promise<DeleteInstallmentsResult> {
  const { current, scope, deleteOne, deleteSeries, refunds } = input;
  try {
    if (scope === 'one') {
      if (!current.id) return { deleted: [], error: null };
      if (refunds) await deleteOne(current.id, { refunds });
      else await deleteOne(current.id);
      return { deleted: [current.id], error: null };
    }
    // "following" and "all" are the series route only: a row that cannot be placed in a series (no installmentId, or
    // "following" without its number) must NOT fall back to deleting just itself, the user asked for more than that.
    if (!current.installmentId || (scope === 'following' && !current.installmentNumber)) {
      throw new Error('This purchase does not belong to any installment series: nothing was deleted');
    }
    const fromNumber = scope === 'following' ? current.installmentNumber ?? undefined : undefined;
    const result = refunds ? await deleteSeries(current.installmentId, fromNumber, refunds) : await deleteSeries(current.installmentId, fromNumber);
    return { deleted: result.deletedIds, error: null };
  } catch (err) {
    return { deleted: [], error: err instanceof Error ? err : new Error(String(err)) };
  }
}
