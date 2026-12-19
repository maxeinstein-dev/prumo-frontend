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
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Reads the refund fields of a row as the server sent it. */
export function refundFieldsOf(raw: { isRefund?: boolean | null; refundOfTransactionId?: string | null; refundedAmount?: unknown; refundableAmount?: unknown }): RefundFields {
  return {
    isRefund: raw.isRefund === true,
    refundOfTransactionId: typeof raw.refundOfTransactionId === 'string' && raw.refundOfTransactionId ? raw.refundOfTransactionId : null,
    ...(finite(raw.refundedAmount) && { refundedAmount: raw.refundedAmount }),
    ...(finite(raw.refundableAmount) && { refundableAmount: raw.refundableAmount }),
  };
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
    description: refundDescription(purchase.description ?? '', text),
    category: purchase.categoryName ?? '',
    accountId: purchase.accountId ?? '',
    date: new Date(today.getFullYear(), today.getMonth(), today.getDate()),
    paid: true,
    isRefund: true,
    refundOf: purchase.id,
  };
}
