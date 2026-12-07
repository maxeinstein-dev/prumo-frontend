/**
 * What the screens say about an installment (P31 L4): the "2/3" of a row, the ways of deleting a series and the preview
 * shown before saving. Pure: no React, no network. The division is the same as the server's (installment-rule.ts in the
 * backend): integer cents, the rest on the FIRST installment.
 */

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

interface SeriesRow {
  id?: string;
  installmentId?: string | null;
  installmentNumber?: number | null;
}

/**
 * Ids to delete, by installment number. "one": the row itself; "following": it and the later numbers; "all": the whole
 * purchase. Rows of another purchase are never included, and a row with no installmentId can only go alone.
 */
export function seriesToDelete(rows: readonly SeriesRow[], current: SeriesRow, scope: InstallmentDeleteScope): string[] {
  if (scope === 'one' || !current.installmentId) return current.id ? [current.id] : [];
  const from = scope === 'following' ? current.installmentNumber ?? 0 : 0;
  return rows
    .filter((row) => row.id && row.installmentId === current.installmentId && (row.installmentNumber ?? 0) >= from)
    .sort((a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0))
    .map((row) => row.id as string);
}

/** The options the dialog offers. "following" on the first installment is "all", on the last it is "one": left out. */
export function deleteScopes(number?: number | null, total?: number | null): InstallmentDeleteScope[] {
  if (!installmentTag(number, total)) return ['one'];
  if (number === 1 || number === total) return ['one', 'all'];
  return ['one', 'following', 'all'];
}

const pad = (n: number) => String(n).padStart(2, '0');
const lastDayOf = (year: number, month1: number) => new Date(Date.UTC(year, month1, 0)).getUTCDate();

/**
 * Dates (YYYY-MM-DD, whole months) wide enough to reach every installment of a purchase from any of them: the months
 * before and after it, plus one of margin. The list endpoint has no filter by purchase, so the client reads this range
 * and keeps the rows of the same installmentId.
 */
export function seriesWindow(current: { date: string; installmentNumber?: number | null; totalInstallments?: number | null }): { startDate: string; endDate: string } {
  const [y, m] = current.date.slice(0, 10).split('-').map(Number);
  const number = current.installmentNumber ?? 1;
  const total = current.totalInstallments ?? number;
  const before = Math.max(number - 1, 0) + 1;
  const after = Math.max(total - number, 0) + 1;
  const start = new Date(Date.UTC(y, m - 1 - before, 1));
  const end = new Date(Date.UTC(y, m - 1 + after, 1));
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth() + 1;
  return {
    startDate: `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-01`,
    endDate: `${endY}-${pad(endM)}-${pad(lastDayOf(endY, endM))}`,
  };
}

export interface DeleteInstallmentsResult {
  deleted: string[];
  failedId: string | null;
  error: Error | null;
}

/** One delete per id, in order. The first failure stops the rest (nothing is left half-explained): what was done is returned. */
export async function deleteInstallments(ids: readonly string[], deleteOne: (id: string) => Promise<unknown>): Promise<DeleteInstallmentsResult> {
  const deleted: string[] = [];
  for (const id of ids) {
    try {
      await deleteOne(id);
      deleted.push(id);
    } catch (err) {
      return { deleted, failedId: id, error: err instanceof Error ? err : new Error(String(err)) };
    }
  }
  return { deleted, failedId: null, error: null };
}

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

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const monthWords = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1];

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
  if (equal) amountsText = `${installments}x de R$ ${brl(first)}`;
  else if (installments <= 3) amountsText = `${installments}x de R$ ${brl(first)} + ${cents.slice(1).map(brl).join(' + ')}`;
  else amountsText = `${installments}x: R$ ${brl(first)} na primeira e R$ ${brl(rest)} nas outras ${installments - 1}`;
  const withInvoice = input.withInvoice !== false;
  const firstInvoice = withInvoice ? invoiceMonthOf(date, input.closingDay) : null;
  const text = firstInvoice ? `${amountsText}, primeira na fatura de ${monthWords(firstInvoice)}` : amountsText;
  return { text, amounts: cents.map((c) => c / 100), firstInvoice };
}

interface SeriesPage {
  data: ReadonlyArray<SeriesRow & { date?: string }>;
  pagination?: { hasMore?: boolean; nextCursor?: string | null };
}

/**
 * Deletes an installment, or the following ones, or the whole purchase, with the delete that already exists (one call
 * per installment). The list endpoint has no filter by purchase, so for "following" and "all" it reads the card's rows
 * in the months the purchase can reach (seriesWindow), page by page, and keeps the same installmentId. The first
 * failure stops the rest: the result says what was already deleted.
 */
export async function deleteInstallmentScope(input: {
  current: SeriesRow & { date: string; accountId?: string; totalInstallments?: number | null };
  scope: InstallmentDeleteScope;
  getPage: (params: Record<string, unknown>) => Promise<SeriesPage>;
  deleteOne: (id: string) => Promise<unknown>;
  householdId?: string;
}): Promise<DeleteInstallmentsResult> {
  const { current, scope, getPage, deleteOne, householdId } = input;
  let rows: SeriesRow[] = [];
  if (scope !== 'one' && current.installmentId) {
    const window = seriesWindow(current);
    let cursor: string | undefined;
    for (let page = 0; page < 50; page += 1) {
      const result = await getPage({
        ...(householdId && { householdId }),
        ...(current.accountId && { accountId: current.accountId }),
        ...window,
        limit: 100,
        ...(cursor && { cursor }),
      });
      rows = rows.concat(result.data.filter((row) => row.installmentId === current.installmentId));
      if (!result.pagination?.hasMore || !result.pagination.nextCursor) break;
      cursor = result.pagination.nextCursor;
    }
  }
  // The row the user chose is part of it even if the search did not bring it back
  if (!rows.some((row) => row.id === current.id)) rows.push(current);
  return deleteInstallments(seriesToDelete(rows, current, scope), deleteOne);
}
