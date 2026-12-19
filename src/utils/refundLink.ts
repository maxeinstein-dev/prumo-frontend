/**
 * P48 ticket 01: "Estornar" a purchase from the Extrato. The server says how much of a purchase can still be refunded
 * (`refundableAmount`, 0 on anything that is not a plain purchase); the screen only shows it. The action opens the usual
 * form (TransactionModal, through its prefill) as an income marked "É estorno", with the account, the category and the
 * amount left, today's date and "Estorno: <purchase>"; saving sends `refundOfTransactionId` so the refund is linked.
 * No React here, so tests/t204_estornar_pela_compra.mts runs it under tsx (REFUND_LINK_MODULE points it at a mutated copy).
 */
import { statementTextPt, type StatementTextFn } from './statementTexts';

/** What the server sends about refunds on a row (GET /transactions and GET /transactions/:id). */
export interface RefundFields {
  isRefund: boolean;
  /** The purchase this refund gives back; null when loose (or not a refund). */
  refundOfTransactionId: string | null;
  /** Sum of the refunds linked to a purchase. Absent from an older server. */
  refundedAmount?: number;
  /** What can still be refunded (the server's number). Absent from an older server: then no "Estornar". */
  refundableAmount?: number;
  /** P48 ticket 03: what the refunds are counted against: the row, or the sum of its installments. Absent from an older server. */
  purchaseTotal?: number;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Reads the refund fields of a row as the server sent it. */
export function refundFieldsOf(raw: { isRefund?: boolean | null; refundOfTransactionId?: string | null; refundedAmount?: unknown; refundableAmount?: unknown; purchaseTotal?: unknown }): RefundFields {
  return {
    isRefund: raw.isRefund === true,
    refundOfTransactionId: typeof raw.refundOfTransactionId === 'string' && raw.refundOfTransactionId ? raw.refundOfTransactionId : null,
    ...(finite(raw.refundedAmount) && { refundedAmount: raw.refundedAmount }),
    ...(finite(raw.refundableAmount) && { refundableAmount: raw.refundableAmount }),
    ...(finite(raw.purchaseTotal) && { purchaseTotal: raw.purchaseTotal }),
  };
}

/** P48 ticket 03: an installment of a series ("2/3") stands for the whole purchase ("Estornado R$ X de R$ Y (compra inteira)"). */
export function isWholePurchase(tx: { installmentNumber?: number | null; totalInstallments?: number | null }): boolean {
  const number = tx.installmentNumber ?? 0;
  const total = tx.totalInstallments ?? 0;
  return total >= 2 && number >= 1 && number <= total;
}

/** The total the refunds are counted against: the server's (the sum of the series on an installment), else the row's amount. */
export function refundTotalOf(tx: { amount?: number | string; purchaseTotal?: number }): number {
  return finite(tx.purchaseTotal) ? tx.purchaseTotal : Math.abs(Number(tx.amount) || 0);
}

/**
 * P48 ticket 03: the name of the purchase without the number of the installment at its end ("Loja (2/3)", "Loja 2/3",
 * "Loja 02/03" and "Loja - 2/3" are all "Loja"). Only the number of THIS installment is taken off, and only on an
 * installment: a single purchase keeps its description as it is.
 */
export function purchaseNameOf(description: string, installmentNumber?: number | null, totalInstallments?: number | null): string {
  if (!isWholePurchase({ installmentNumber, totalInstallments })) return description;
  const tag = new RegExp(`[\\s\\-–]*\\(?\\s*(?<!\\d)0*${installmentNumber}\\s*/\\s*0*${totalInstallments}\\s*\\)?\\s*$`);
  const name = description.replace(tag, '').trim();
  return name || description.trim();
}

/** The fields of a purchase that "Estornar" reads. */
export interface RefundablePurchase {
  id?: string;
  type: string;
  description?: string;
  categoryName?: string;
  accountId?: string;
  paid?: boolean;
  attachmentUrl?: string;
  paidByPersonId?: string;
  isRefund?: boolean;
  refundableAmount?: number;
  installmentNumber?: number | null;
  totalInstallments?: number | null;
}

/** A paid purchase the server says still has something to refund. An older server (no field) never offers it. */
export function canRefund(tx: RefundablePurchase): boolean {
  if (tx.type !== 'EXPENSE' || tx.paid === false || !tx.id || tx.isRefund) return false;
  if (tx.attachmentUrl?.startsWith('invoice_pay:') || tx.paidByPersonId) return false;
  return finite(tx.refundableAmount) && tx.refundableAmount > 0;
}

/** "Estorno: <purchase>" in the language of the screen; just "Estorno" when the purchase has no description. */
export function refundDescription(description: string, text: StatementTextFn = statementTextPt): string {
  const name = description.trim();
  return name ? text('statementRefundDescription', { description: name }) : text('statementRefundDescriptionEmpty');
}

/** The values the form opens with (TransactionModalPrefill). */
export interface RefundPrefill {
  type: 'INCOME';
  amount: number;
  description: string;
  category: string;
  accountId: string;
  date: Date;
  paid: true;
  isRefund: true;
  /** The purchase: sent as `refundOfTransactionId`. */
  refundOf: string;
}

/** The form of the refund of `purchase`, dated `today`; null when there is nothing to refund. */
export function refundPrefill(purchase: RefundablePurchase, today: Date, text: StatementTextFn = statementTextPt): RefundPrefill | null {
  if (!canRefund(purchase) || !purchase.id) return null;
  return {
    type: 'INCOME',
    amount: purchase.refundableAmount as number,
    description: refundDescription(purchaseNameOf(purchase.description ?? '', purchase.installmentNumber, purchase.totalInstallments), text),
    category: purchase.categoryName ?? '',
    accountId: purchase.accountId ?? '',
    date: new Date(today.getFullYear(), today.getMonth(), today.getDate()),
    paid: true,
    isRefund: true,
    refundOf: purchase.id,
  };
}

/**
 * P48 ticket 02: the seal of a purchase in the Extrato list. "full" when nothing is left to refund, "partial" when
 * something is; null without a linked refund (and on anything that is not an expense). The server's numbers; an older
 * server without `refundableAmount` is compared with the amount of the purchase, in cents.
 */
export type RefundSeal = 'full' | 'partial' | null;

export function refundSeal(tx: { type: string; amount?: number; refundedAmount?: number; refundableAmount?: number }): RefundSeal {
  if (tx.type !== 'EXPENSE' || !finite(tx.refundedAmount) || tx.refundedAmount <= 0) return null;
  if (finite(tx.refundableAmount)) return tx.refundableAmount > 0 ? 'partial' : 'full';
  const left = Math.round(Math.abs(Number(tx.amount) || 0) * 100) - Math.round(tx.refundedAmount * 100);
  return left > 0 ? 'partial' : 'full';
}

/** The words of the seal (never a number: the amounts are in the detail, P47). */
export function refundSealText(seal: RefundSeal, text: StatementTextFn = statementTextPt): string {
  if (seal === 'full') return text('statementRefundSealFull');
  if (seal === 'partial') return text('statementRefundSealPartial');
  return '';
}

/** A purchase with linked refunds: deleting it asks what to do with them. An older server (no field) deletes as before. */
export function hasLinkedRefunds(tx: { refundedAmount?: number }): boolean {
  return finite(tx.refundedAmount) && tx.refundedAmount > 0;
}

/**
 * How many refunds the server says a purchase has when it refused to delete it without a choice (409
 * TRANSACTION_PURCHASE_HAS_REFUNDS, `params.count`); null for any other failure.
 */
export function refundsCountOfDeleteRefusal(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const { code, params } = err as { code?: unknown; params?: Record<string, unknown> };
  if (code !== 'TRANSACTION_PURCHASE_HAS_REFUNDS') return null;
  const count = Number(params?.count);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

/** "Esta compra tem N estorno(s) ligado(s)." */
export function refundsDeleteMessage(count: number, text: StatementTextFn = statementTextPt): string {
  return count === 1 ? text('statementRefundsDeleteOne') : text('statementRefundsDeleteMany', { count });
}

/** What to do with the refunds linked to a purchase being deleted (DELETE /transactions/:id?refunds=). */
export type RefundsOnDelete = 'delete' | 'keep';

/** The path of DELETE /transactions/:id, with the choice about the refunds when there is one. */
export function deleteTransactionPath(id: string, refunds?: RefundsOnDelete): string {
  return refunds ? `/transactions/${id}?refunds=${refunds}` : `/transactions/${id}`;
}
