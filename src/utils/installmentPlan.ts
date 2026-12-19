/**
 * P48 ticket 04: a card purchase in cash becomes a purchase in installments, from its edit form. The server computes the
 * plan (PUT /transactions/:id/installment-plan, `preview: true` writes nothing); the screen only says when the field opens,
 * builds the body and shows the lines the server sent. Pure: no React, no network.
 */
import { investMonthLong } from './investTexts';
import type { StatementTextFn } from './statementTexts';

export type InvoiceState = 'open' | 'closed' | 'paid';

export interface InstallmentPlanRowDto {
  number: number;
  amount: number;
  /** 'YYYY-MM-DD' */
  date: string;
  /** 'YYYY-MM' of the invoice the installment falls in */
  invoiceMonth: string;
  invoiceState: InvoiceState;
}

export interface InstallmentPlanDto {
  transactionId?: string;
  preview?: boolean;
  installments: number;
  installmentId?: string | null;
  total: number;
  rows: InstallmentPlanRowDto[];
  /** Paid invoices whose amount would change (refused until ticket 06). */
  paidInvoices: Array<{ month: string; before: number; after: number; difference: number }>;
  transactionIds?: string[];
}

/** What the rule reads of the stored row. */
export interface ReplannableRow {
  id?: string;
  type: string;
  paid?: boolean;
  isRefund?: boolean;
  installmentId?: string | null;
  installmentNumber?: number | null;
  totalInstallments?: number | null;
  recurringTransactionId?: string | null;
  paidByPersonId?: string | null;
  attachmentUrl?: string | null;
}

/** Largest number of installments the server accepts (MAX_PURCHASE_INSTALLMENTS in the backend). */
export const MAX_PLAN_INSTALLMENTS = 120;

/**
 * The installments field opens on the edit of a plain purchase in cash on a credit card, already saved and paid. The
 * server checks again (and refuses the rest with its own code); a purchase already in installments waits for ticket 05.
 */
export function canReplanInstallments(row: ReplannableRow, accountType: string | undefined): boolean {
  if (!row.id || accountType !== 'CREDIT') return false;
  if (row.type !== 'EXPENSE' || row.paid === false || row.isRefund) return false;
  if (row.installmentId || (row.totalInstallments ?? 0) > 1 || row.installmentNumber) return false;
  if (row.recurringTransactionId || row.paidByPersonId) return false;
  return !row.attachmentUrl?.startsWith('invoice_pay:');
}

/** A number of installments the server can plan (2..120, whole). */
export function wantsInstallmentPlan(installments: number): boolean {
  return Number.isInteger(installments) && installments >= 2 && installments <= MAX_PLAN_INSTALLMENTS;
}

export const installmentPlanPath = (transactionId: string): string => `/transactions/${transactionId}/installment-plan`;

export function installmentPlanBody(installments: number, preview: boolean): { installments: number; preview?: true } {
  return preview ? { installments, preview: true } : { installments };
}

const pad = (n: string) => n.padStart(2, '0');

/** "1/3 · R$ 100,00 em 07/12 · fatura de janeiro", one per installment, with the server's numbers. */
export function installmentPlanLines(plan: Pick<InstallmentPlanDto, 'installments' | 'rows'>, money: (value: number) => string, text: StatementTextFn): string[] {
  return plan.rows.map((row) =>
    text('statementPlanLine', {
      number: row.number,
      count: plan.installments,
      amount: money(row.amount),
      date: `${pad(row.date.slice(8, 10))}/${pad(row.date.slice(5, 7))}`,
      month: investMonthLong(Number(row.invoiceMonth.slice(5, 7)) - 1) ?? row.invoiceMonth,
    }),
  );
}
