/**
 * P50 ticket 07: a refund the bank lists on the card ("Estorno de <loja>") comes to the Caixa as a capture of kind REFUND
 * already pointing to the probable purchase. The server reads it (`parsed.refundOf`, only when there is exactly one
 * candidate: a wrong origin is worse than none) and keeps the purchases the user may pick instead
 * (`parsed.refundCandidates`). The form shows "Estorno de", lets the user change or take it out, and confirming sends
 * `refundOfTransactionId`, which the server checks as any refund linked from the Extrato (P48 01: ceiling, refusals).
 * No React here, so tests/t220_estorno_do_banco.mts runs it under tsx (CAPTURE_REFUND_MODULE points it at a mutated copy).
 */
import { dayMonthYear, moneyPlain } from './locale';

/** A purchase a refund capture may give back, as the server keeps it in the reading. */
export interface RefundOriginOption {
  transactionId: string;
  description: string;
  /** 'YYYY-MM-DD' of the purchase. */
  date: string;
  /** The purchase, or the whole series of installments. */
  amountCents: number;
  categoryName: string | null;
}

const field = (parsed: unknown, key: string): unknown =>
  parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[key] : undefined;

function optionOf(raw: unknown): RefundOriginOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.transactionId !== 'string' || !o.transactionId) return null;
  if (typeof o.amountCents !== 'number' || !Number.isSafeInteger(o.amountCents) || o.amountCents <= 0) return null;
  return {
    transactionId: o.transactionId,
    description: typeof o.description === 'string' ? o.description : '',
    date: typeof o.date === 'string' ? o.date : '',
    amountCents: o.amountCents,
    categoryName: typeof o.categoryName === 'string' && o.categoryName ? o.categoryName : null,
  };
}

const isRefund = (parsed: unknown) => field(parsed, 'kind') === 'REFUND';

/** The purchase the server found for a refund capture; null when none (or not a refund). */
export function refundOriginOf(parsed: unknown): RefundOriginOption | null {
  return isRefund(parsed) ? optionOf(field(parsed, 'refundOf')) : null;
}

/** The purchases the user may pick: the server's origin first when the list lacks it, then the candidates. */
export function refundOptionsOf(parsed: unknown): RefundOriginOption[] {
  if (!isRefund(parsed)) return [];
  const raw = field(parsed, 'refundCandidates');
  const list = (Array.isArray(raw) ? raw : []).map(optionOf).filter((o): o is RefundOriginOption => o !== null);
  const origin = refundOriginOf(parsed);
  return origin && !list.some((o) => o.transactionId === origin.transactionId) ? [origin, ...list] : list;
}

/** A refund with a purchase to show or to pick never goes in one tap: the form opens with "Estorno de". */
export function refundNeedsForm(item: { parsed: unknown }): boolean {
  return refundOptionsOf(item.parsed).length > 0;
}

/** The confirm body with the link, only for a refund capture that is still an income and has an origin chosen. */
export function withRefundOrigin<T extends { type: string }>(body: T, o: { refund: boolean; originId: string | null }): T & { refundOfTransactionId?: string } {
  if (!o.refund || body.type !== 'INCOME' || !o.originId) return body;
  return { ...body, refundOfTransactionId: o.originId };
}

/** The category the form opens with: the suggested one, else the category of the purchase (a refund keeps it). */
export function refundCategory(parsed: unknown, suggested: string): string {
  return suggested || refundOriginOf(parsed)?.categoryName || '';
}

/** "Streaming Exemplo, 28/11/2026" (the date in the language in effect). */
export function refundOriginText(o: RefundOriginOption): string {
  const date = dayMonthYear(o.date);
  return date ? `${o.description}, ${date}` : o.description;
}

/** One option of the picker: the purchase, its date and its value. */
export function refundOptionText(o: RefundOriginOption): string {
  return `${refundOriginText(o)} · ${moneyPlain(o.amountCents)}`;
}
