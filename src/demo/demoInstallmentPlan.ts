/**
 * P48 tickets 04 and 05 in the demo: the preview of a card purchase that gets another number of installments
 * (PUT /transactions/:id/installment-plan with `preview: true`), so the visitor sees the plan and what the purchase is now
 * (`current`); saving it is refused like every write of the demo. Same rule as the server: integer cents, the rest on the first installment, the first on the
 * purchase day, one per month, the invoice by the card's closing day. Invented data only.
 * P48 06: with `invoiceOf` (the demo's own invoice answer) each installment says if its invoice is open, closed or paid,
 * and the paid invoices that would change come in `paidInvoices` (before, after, difference), as the server does.
 * P50 14: with `installmentAmountCents` every installment is that amount and the total becomes N x it (`totalBefore`,
 * `totalAdjustment`, `totalAdjustLimit` as the server answers them).
 */
import type { DemoWorld } from './demoData';
import { installmentAmountsCents, invoiceMonthOf } from '../utils/installmentScreens';
import { canReplanInstallments, MAX_PLAN_INSTALLMENTS, type InstallmentPlanDto, type InvoiceState } from '../utils/installmentPlan';

/** What the demo's invoice of a month says: its state and its total (in reais). */
export type DemoInvoiceOf = (month: string) => { state: InvoiceState; statementTotal: number };

const pad = (n: number) => String(n).padStart(2, '0');

/** The installments of `totalCents` bought on `day` ('YYYY-MM-DD'), one per month, with the invoice of the card. */
function rowsOf(totalCents: number, installments: number, day: string, closingDay: number | undefined, eachCents?: number) {
  const [y, m, d] = day.split('-').map(Number);
  const amounts = eachCents ? Array.from({ length: installments }, () => eachCents) : installmentAmountsCents(totalCents, installments);
  return amounts.map((amount, i) => {
    const month0 = m - 1 + i;
    const year = y + Math.floor(month0 / 12);
    const month = (month0 % 12) + 1;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const date = `${year}-${pad(month)}-${pad(Math.min(d, last))}`;
    return { number: i + 1, amount: amount / 100, date, invoiceMonth: invoiceMonthOf(date, closingDay), invoiceState: 'open' as const };
  });
}

/** The demo's purchase in installments the row belongs to (P48 03 example): its number, count and total. */
export interface DemoSeries {
  installmentNumber: number;
  totalInstallments: number;
  total: number;
}

/** The plan of the demo row `id`, or the reason it is not given (code of the server's catalog). */
export function demoInstallmentPlan(world: DemoWorld, id: string, body: unknown, series?: DemoSeries, invoiceOf?: DemoInvoiceOf): { plan: InstallmentPlanDto } | { status: number; code: string } {
  const input = (typeof body === 'string' ? safeJson(body) : body) as { installments?: unknown; preview?: unknown; installmentAmountCents?: unknown } | null;
  const installments = Number(input?.installments);
  if (!Number.isInteger(installments) || installments < 1 || installments > MAX_PLAN_INSTALLMENTS) return { status: 400, code: 'VALIDATION_ERROR' };
  const each = input?.installmentAmountCents;
  if (each !== undefined && (typeof each !== 'number' || !Number.isInteger(each) || each < 1)) return { status: 400, code: 'VALIDATION_ERROR' };
  if (input?.preview !== true) return { status: 403, code: 'DEMO_READ_ONLY' };
  const row = world.transactions.find((t) => t.id === id);
  if (!row) return { status: 404, code: 'TRANSACTION_NOT_FOUND' };
  const account = world.accounts.find((a) => a.id === row.accountId) as { type?: string; closingDay?: number } | undefined;
  if (!canReplanInstallments(row, account?.type)) return { status: 409, code: 'INSTALLMENT_PLAN_NOT_PURCHASE' };
  const current = series?.totalInstallments ?? 1;
  const totalCents = Math.round((series?.total ?? Number(row.amount)) * 100);
  // The purchase day: the row's own day moved back to installment 1
  const [y, m, d] = String(row.date).slice(0, 10).split('-').map(Number);
  const back = m - 1 - ((series?.installmentNumber ?? 1) - 1);
  const firstYear = y + Math.floor(back / 12);
  const firstMonth = (((back % 12) + 12) % 12) + 1;
  const purchaseDay = `${firstYear}-${pad(firstMonth)}-${pad(Math.min(d, new Date(Date.UTC(firstYear, firstMonth, 0)).getUTCDate()))}`;
  const now = rowsOf(totalCents, current, purchaseDay, account?.closingDay).map(({ number, amount, date, invoiceMonth }) => ({ number, amount, date, invoiceMonth }));
  const planned = rowsOf(totalCents, installments, purchaseDay, account?.closingDay, each as number | undefined);
  const plannedCents = planned.reduce((sum, r) => sum + Math.round(r.amount * 100), 0);
  const info = new Map<string, { state: InvoiceState; statementTotal: number }>();
  const infoOf = (month: string) => {
    if (!info.has(month)) info.set(month, invoiceOf ? invoiceOf(month) : { state: 'open', statementTotal: 0 });
    return info.get(month)!;
  };
  const rows = planned.map((r) => ({ ...r, invoiceState: infoOf(r.invoiceMonth).state }));
  // What each invoice gains or loses, in cents: the current installments leave, the new ones come in
  const deltas = new Map<string, number>();
  for (const r of now) deltas.set(r.invoiceMonth, (deltas.get(r.invoiceMonth) ?? 0) - Math.round(r.amount * 100));
  for (const r of planned) deltas.set(r.invoiceMonth, (deltas.get(r.invoiceMonth) ?? 0) + Math.round(r.amount * 100));
  const paidInvoices = [...deltas.entries()]
    .filter(([month, delta]) => delta !== 0 && infoOf(month).state === 'paid')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, delta]) => {
      const before = Math.round(infoOf(month).statementTotal * 100);
      return { month, before: before / 100, after: (before + delta) / 100, difference: delta / 100 };
    });
  return {
    plan: { transactionId: id, preview: true, installments, installmentId: null, total: plannedCents / 100, totalBefore: totalCents / 100, totalAdjustment: (plannedCents - totalCents) / 100, totalAdjustLimit: (5 * installments) / 100, rows, paidInvoices, transactionIds: [], current: { installments: current, rows: now } },
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
