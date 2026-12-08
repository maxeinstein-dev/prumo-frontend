/**
 * Pure rules of the "Pagar fatura" modal and of undoing a payment (P30 L2).
 *
 * The modal pays the invoice on screen: it suggests what is left to pay of THAT invoice (`remainingToPay`, from the
 * backend), never the debt of the whole card. An older backend does not send it: then the suggestion is the invoice's
 * own amount (what the screen calls "Valor da fatura"), still not the card debt.
 */
import { formatCentsInput, parseMoneyToCents } from './people';
import { appLocale } from './locale';

/** The fields of the invoice answer these rules read. Every one is optional (an older backend does not send them all). */
export interface InvoicePaymentDto {
  remainingToPay?: number | null;
  invoiceAmount?: number | null;
  previousOpenAmount?: number | null;
  statementTotal?: number | null;
  currentExpenses?: number | null;
  total?: number | null;
  paymentTransactions?: RawPayment[] | null;
}

export interface RawPayment {
  id?: string;
  amount?: number | string;
  date?: string | Date;
  createdAt?: string | Date | null;
  accountId?: string;
}

export interface PaymentSuggestion {
  /** What the modal shows and pre-fills, in reais, whole cents, never negative. */
  amount: number;
  /** What is still open of the earlier invoices (reais), shown apart as information; 0 when none or unknown. */
  previousOpen: number;
}

const toCents = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

export function paymentSuggestion(dto: InvoicePaymentDto | null | undefined): PaymentSuggestion {
  if (!dto) return { amount: 0, previousOpen: 0 };
  const remaining = toCents(dto.remainingToPay);
  // Without remainingToPay: the invoice itself. `total` is the card debt and is never used for the amount.
  const own = toCents(dto.statementTotal) ?? toCents(dto.currentExpenses) ?? 0;
  const cents = Math.max(0, remaining ?? own);
  const open = toCents(dto.previousOpenAmount) ?? 0;
  return { amount: cents / 100, previousOpen: open > 1 ? open / 100 : 0 };
}

/** The label of the line that tells how much is still open in the earlier invoices. */
export function previousOpenLine(_amount: number): string {
  return 'Faturas anteriores em aberto';
}

/** What the user typed in the value field, in reais ("1.214,80", "500", "500,5"); 0 when empty or not an amount. */
export function parsePaymentField(text: string): number {
  const cents = parseMoneyToCents(text);
  return cents === null ? 0 : cents / 100;
}

/** The value field text for an amount ("1214,80"); empty for zero. */
export function paymentFieldText(amount: number): string {
  const cents = Math.round(amount * 100);
  return cents > 0 ? formatCentsInput(cents) : '';
}

export interface InvoicePaymentRow {
  id: string;
  amount: number;
  /** 'dd/MM/yyyy', read from the day string (no time zone can move it). */
  dateLabel: string;
  accountId?: string;
  sortDay: string;
  sortCreated: string;
}

const dayOf = (value: unknown): string => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  const s = typeof value === 'string' ? value.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};
const labelOf = (day: string): string => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');

/** The payments tied to the invoice, the most recent first (by day, then by creation time, then the later one in the list). */
export function invoicePaymentRows(dto: InvoicePaymentDto | null | undefined): InvoicePaymentRow[] {
  const raw = dto?.paymentTransactions ?? [];
  const rows = raw
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => !!p && !!p.id)
    .map(({ p, index }) => {
      const day = dayOf(p.date);
      const created = p.createdAt instanceof Date ? p.createdAt.toISOString() : typeof p.createdAt === 'string' ? p.createdAt : '';
      return {
        index,
        row: {
          id: String(p.id),
          amount: (toCents(p.amount) ?? 0) / 100,
          dateLabel: labelOf(day),
          accountId: p.accountId,
          sortDay: day,
          sortCreated: created,
        } as InvoicePaymentRow,
      };
    });
  rows.sort((a, b) =>
    b.row.sortDay.localeCompare(a.row.sortDay) || b.row.sortCreated.localeCompare(a.row.sortCreated) || b.index - a.index);
  return rows.map((r) => r.row);
}

/** The payment undone by default: the most recent one. */
export function defaultUndoPayment(rows: InvoicePaymentRow[]): InvoicePaymentRow | null {
  return rows.length > 0 ? rows[0] : null;
}

export const PAY_INVOICE_LABEL = 'Pagar fatura';

export type MobileInvoiceAction = { kind: 'pay'; label: string } | { kind: 'undo' } | { kind: 'covered'; label: string } | { kind: 'none' };

const MONTH_NAMES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** 'novembro/2026' of a 'YYYY-MM'; the key itself when it is not one. */
export function monthLabelPt(key: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  return m ? `${MONTH_NAMES_PT[Number(m[2]) - 1]}/${m[1]}` : key;
}

/** What an invoice paid only by payments of OTHER invoices says (it has no payment of its own to undo). */
export function coveredLabel(months: readonly string[] | null | undefined): string {
  const list = (months ?? []).map(monthLabelPt);
  return list.length > 0 ? `Paga pelo pagamento da fatura de ${list.join(' e ')}` : 'Paga por um pagamento de outra fatura';
}

/** How much of `amount` is above what is owed (this invoice plus the earlier open ones), in reais, whole cents; 0 when not above. */
export function excessOverOwed(amount: number, remaining: number, previousOpen: number): number {
  const cents = Math.round(amount * 100) - Math.round(remaining * 100) - Math.round(previousOpen * 100);
  return cents > 0 ? cents / 100 : 0;
}

/** The confirmation line when the payment is above what is owed. */
export function excessLine(excess: number): string {
  const text = excess.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Você está pagando R$ ${text} a mais do que falta. Esse valor vira crédito no cartão.`;
}

/**
 * The action under the invoice on the phone. Open and closed invoices both can be paid (an open one counts as a payment
 * of that invoice); a paid one offers to undo; with nothing left to pay there is no action.
 */
export function mobileInvoiceAction(args: {
  state: 'open' | 'closed' | 'paid' | null;
  isPaid: boolean;
  amountToPay: number;
  /** False when the invoice was paid by a payment of another month (nothing to undo here); absent: true. */
  hasOwnPayment?: boolean;
  coveredByMonths?: readonly string[];
}): MobileInvoiceAction {
  if ((args.state === 'paid' || args.isPaid) && args.hasOwnPayment === false) return { kind: 'covered', label: coveredLabel(args.coveredByMonths) };
  if (args.state === 'paid' || args.isPaid) return { kind: 'undo' };
  if (args.amountToPay > 0) return { kind: 'pay', label: PAY_INVOICE_LABEL };
  return { kind: 'none' };
}

/**
 * The big number of a paid invoice on the phone: when earlier invoices are still open the card still owes, so it is that
 * debt (captioned); otherwise the amount of the invoice that was paid.
 */
export function paidInvoiceHeadline(view: { statementTotal: number; debtTotal: number }): { amount: number; caption: string | null } {
  return view.debtTotal > 0 ? { amount: view.debtTotal, caption: 'Dívida total do cartão' } : { amount: view.statementTotal, caption: null };
}
