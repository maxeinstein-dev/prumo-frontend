/**
 * P48 ticket 04 in the demo: the preview of a card purchase in cash that becomes installments
 * (PUT /transactions/:id/installment-plan with `preview: true`), so the visitor sees the plan; saving it is refused like
 * every write of the demo. Same rule as the server: integer cents, the rest on the first installment, the first on the
 * purchase day, one per month, the invoice by the card's closing day. Invented data only.
 */
import type { DemoWorld } from './demoData';
import { installmentAmountsCents, invoiceMonthOf } from '../utils/installmentScreens';
import { canReplanInstallments, wantsInstallmentPlan, type InstallmentPlanDto } from '../utils/installmentPlan';

const pad = (n: number) => String(n).padStart(2, '0');

/** The plan of the demo row `id`, or the reason it is not given (code of the server's catalog). */
export function demoInstallmentPlan(world: DemoWorld, id: string, body: unknown): { plan: InstallmentPlanDto } | { status: number; code: string } {
  const input = (typeof body === 'string' ? safeJson(body) : body) as { installments?: unknown; preview?: unknown } | null;
  const installments = Number(input?.installments);
  if (!wantsInstallmentPlan(installments)) return { status: 400, code: 'VALIDATION_ERROR' };
  if (input?.preview !== true) return { status: 403, code: 'DEMO_READ_ONLY' };
  const row = world.transactions.find((t) => t.id === id);
  if (!row) return { status: 404, code: 'TRANSACTION_NOT_FOUND' };
  const account = world.accounts.find((a) => a.id === row.accountId) as { type?: string; closingDay?: number } | undefined;
  if (!canReplanInstallments(row, account?.type)) return { status: 409, code: 'INSTALLMENT_PLAN_NOT_PURCHASE' };
  const cents = installmentAmountsCents(Math.round(Number(row.amount) * 100), installments);
  const [y, m, d] = String(row.date).slice(0, 10).split('-').map(Number);
  const rows = cents.map((amount, i) => {
    const month0 = m - 1 + i;
    const year = y + Math.floor(month0 / 12);
    const month = (month0 % 12) + 1;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const date = `${year}-${pad(month)}-${pad(Math.min(d, last))}`;
    return { number: i + 1, amount: amount / 100, date, invoiceMonth: invoiceMonthOf(date, account?.closingDay), invoiceState: 'open' as const };
  });
  return { plan: { transactionId: id, preview: true, installments, installmentId: null, total: Number(row.amount), rows, paidInvoices: [], transactionIds: [] } };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
