/**
 * P48 tickets 04 and 05: a card purchase gets another number of installments from its edit form (in cash -> N, N -> in
 * cash, N -> M, from any installment). P48 06: a paid invoice that would change is said with the server's numbers and
 * only saved after a second confirmation (`acknowledgePaidInvoices: true`); a closed one only warns. The server computes the
 * plan (PUT /transactions/:id/installment-plan, `preview: true` writes nothing); the screen only says when the field opens,
 * builds the body and shows the lines the server sent. Pure: no React, no network.
 */
import { investMonthLong } from './investTexts';
import { dayMonth, parseMoneyInput } from './locale';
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
  /** P50 14: total now and the change of the plan (total - totalBefore), in reais; absent on a server before ticket 14. */
  totalBefore?: number;
  totalAdjustment?: number;
  /** P50 14: the most the total may change without `acknowledgeTotalChange`, in reais. */
  totalAdjustLimit?: number;
  rows: InstallmentPlanRowDto[];
  /** Paid invoices whose amount would change (P48 06: saved only with `acknowledgePaidInvoices`). */
  paidInvoices: Array<{ month: string; before: number; after: number; difference: number }>;
  transactionIds?: string[];
  /** P48 05: what the purchase is now (1 installment when in cash). Absent on a server before ticket 05. */
  current?: { installments: number; rows: Array<Pick<InstallmentPlanRowDto, 'number' | 'amount' | 'date' | 'invoiceMonth'>> };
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
 * The installments field opens on the edit of a plain purchase on a credit card, already saved and paid, in cash or in
 * installments (P48 05: any installment of the series). The server checks again (and refuses the rest with its own code:
 * a series that is not whole, an installment the bank already showed, a series edited by hand).
 */
export function canReplanInstallments(row: ReplannableRow, accountType: string | undefined): boolean {
  if (!row.id || accountType !== 'CREDIT') return false;
  if (row.type !== 'EXPENSE' || row.paid === false || row.isRefund) return false;
  if (row.recurringTransactionId || row.paidByPersonId) return false;
  return !row.attachmentUrl?.startsWith('invoice_pay:');
}

/** How many installments the purchase has now: its series, or 1 in cash (the number the field starts with). */
export function currentInstallments(row: ReplannableRow): number {
  return row.installmentId && (row.totalInstallments ?? 0) > 0 ? row.totalInstallments! : 1;
}

/**
 * A number of installments the server can plan (1..120, whole) that is not the current one (1 = in cash). P50 14: with
 * the bank installment (`installmentAmountCents`) the same number is a plan too (29,00 + 28,99 becomes 2 x 29,00).
 */
export function wantsInstallmentPlan(installments: number, current = 1, installmentAmountCents?: number | null): boolean {
  const valid = Number.isInteger(installments) && installments >= 1 && installments <= MAX_PLAN_INSTALLMENTS;
  return valid && (installments !== current || (typeof installmentAmountCents === 'number' && installmentAmountCents > 0));
}

/** P50 14: the field "Valor de cada parcela": empty (null) divides the total as today; otherwise cents, or 'invalid'. */
export function installmentAmountFromText(text: string | null | undefined): number | null | 'invalid' {
  if (!text || !text.trim()) return null;
  const value = parseMoneyInput(text);
  if (value === null || !(value > 0)) return 'invalid';
  return Math.round(value * 100);
}

export const installmentPlanPath = (transactionId: string): string => `/transactions/${transactionId}/installment-plan`;

export interface InstallmentPlanBody {
  installments: number;
  preview?: true;
  acknowledgePaidInvoices?: true;
  installmentAmountCents?: number;
  acknowledgeTotalChange?: true;
}

/**
 * P48 06: `acknowledgePaidInvoices` goes only on a save the user confirmed after the warning of a paid invoice. P50 14:
 * `installmentAmountCents` (each installment as the bank charges it) only when given, and `acknowledgeTotalChange` only on
 * a confirmed save (never in a preview).
 */
export function installmentPlanBody(
  installments: number,
  preview: boolean,
  acknowledgePaidInvoices = false,
  bank: { installmentAmountCents?: number | null; acknowledgeTotalChange?: boolean } = {},
): InstallmentPlanBody {
  const amount = typeof bank.installmentAmountCents === 'number' && bank.installmentAmountCents > 0 ? { installmentAmountCents: bank.installmentAmountCents } : {};
  if (preview) return { installments, preview: true, ...amount };
  return {
    installments,
    ...(acknowledgePaidInvoices ? { acknowledgePaidInvoices: true as const } : {}),
    ...amount,
    ...(bank.acknowledgeTotalChange && amount.installmentAmountCents !== undefined ? { acknowledgeTotalChange: true as const } : {}),
  };
}

const toCents = (value: number) => Math.round(value * 100);

/** P50 14: "R$ 57,99 → R$ 58,00, ajuste de R$ 0,01 para bater com o banco."; null when the total does not change. */
export function totalAdjustNotice(plan: Partial<InstallmentPlanDto> | undefined, money: (value: number) => string, text: StatementTextFn): string | null {
  if (!plan || typeof plan.totalAdjustment !== 'number' || typeof plan.totalBefore !== 'number' || typeof plan.total !== 'number') return null;
  if (toCents(plan.totalAdjustment) === 0) return null;
  return text('statementPlanTotalAdjust', { before: money(plan.totalBefore), after: money(plan.total), difference: money(Math.abs(plan.totalAdjustment)) });
}

/** P50 14: the total changes by more than the limit (5 cents per installment), so "Salvar" asks a second time. */
export function needsTotalChangeConfirmation(plan: Partial<InstallmentPlanDto> | undefined): boolean {
  if (!plan || typeof plan.totalAdjustment !== 'number' || typeof plan.totalAdjustLimit !== 'number') return false;
  return Math.abs(toCents(plan.totalAdjustment)) > toCents(plan.totalAdjustLimit);
}

/** P48 06: the plan changes an invoice already paid, so "Salvar" asks a second time. */
export function needsPaidInvoiceConfirmation(plan: Pick<InstallmentPlanDto, 'paidInvoices'> | Partial<InstallmentPlanDto> | undefined): boolean {
  return (plan?.paidInvoices?.length ?? 0) > 0;
}

const monthName = (month: string) => investMonthLong(Number(month.slice(5, 7)) - 1) ?? month;

/**
 * P48 06: "A fatura de janeiro já foi paga. Com esta mudança ela passa de R$ 300,00 para R$ 100,00 e fica com R$ 200,00
 * de crédito." (or "… a pagar"), one per paid invoice, with the server's numbers.
 */
export function paidInvoiceNotices(plan: Pick<InstallmentPlanDto, 'paidInvoices'>, money: (value: number) => string, text: StatementTextFn): string[] {
  return (plan.paidInvoices ?? []).map((invoice) =>
    text(invoice.difference < 0 ? 'statementPlanPaidCredit' : 'statementPlanPaidOwed', {
      month: monthName(invoice.month),
      before: money(invoice.before),
      after: money(invoice.after),
      difference: money(Math.abs(invoice.difference)),
    }),
  );
}

/** P48 06: "A fatura de dezembro já fechou e ainda não foi paga: o valor dela muda.", once per closed (not paid) invoice of the plan. */
export function closedInvoiceNotices(plan: Pick<InstallmentPlanDto, 'rows'>, text: StatementTextFn): string[] {
  const months = [...new Set(plan.rows.filter((row) => row.invoiceState === 'closed').map((row) => row.invoiceMonth))].sort();
  return months.map((month) => text('statementPlanClosed', { month: monthName(month) }));
}

/** "1/3 · R$ 100,00 em 07/12 · fatura de janeiro", one per installment, with the server's numbers ("À vista · …" for 1). */
export function installmentPlanLines(plan: Pick<InstallmentPlanDto, 'installments' | 'rows'>, money: (value: number) => string, text: StatementTextFn): string[] {
  return plan.rows.map((row) =>
    text(plan.installments === 1 ? 'statementPlanLineInCash' : 'statementPlanLine', {
      number: row.number,
      count: plan.installments,
      amount: money(row.amount),
      // P50 13: day/month in Portuguese, month/day in English
      date: dayMonth(row.date),
      month: investMonthLong(Number(row.invoiceMonth.slice(5, 7)) - 1) ?? row.invoiceMonth,
    }),
  );
}

/** "à vista, R$ 300,00", "3 parcelas de R$ 100,00" or "3 parcelas, a primeira de R$ 33,34 e as outras de R$ 33,33". */
function describeInstallments(rows: Array<{ amount: number }>, money: (value: number) => string, text: StatementTextFn): string {
  const first = rows[0]?.amount ?? 0;
  if (rows.length <= 1) return text('statementPlanInCash', { amount: money(first) });
  const other = rows[rows.length - 1]!.amount;
  if (rows.every((r) => r.amount === first)) return text('statementPlanEqual', { count: rows.length, amount: money(first) });
  return text('statementPlanUneven', { count: rows.length, first: money(first), other: money(other) });
}

/**
 * P48 05: "Sai: 3 parcelas de R$ 100,00; entra: 5 parcelas de R$ 60,00." from the server's `current` and `rows`. Null on
 * a server before ticket 05 (no `current`).
 */
export function installmentPlanSwap(plan: Pick<InstallmentPlanDto, 'installments' | 'rows' | 'current'>, money: (value: number) => string, text: StatementTextFn): string | null {
  if (!plan.current) return null;
  return text('statementPlanSwap', { before: describeInstallments(plan.current.rows, money, text), after: describeInstallments(plan.rows, money, text) });
}
