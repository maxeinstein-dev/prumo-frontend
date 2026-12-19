/**
 * The word on the row of a credit that is not plain income (Extrato and card invoice, phone and computer). Display only:
 * it never changes a value, a color or a total, and it never carries a number (P47: one number per row).
 *
 * - `refund`: an income marked "É estorno" (`isRefund`, saved by the server), on a card or an account, unless its name
 *   already says so (the "Estorno: <compra>" written by "Estornar", P48, or the bank's "Estorno de ...").
 * - `payment`: the card's "Pagamento recebido" (the bank's name for an invoice paid ahead of time).
 * - `discount`: the card's "Desconto Antecipação" (discount for paying before the due date).
 *
 * The bank names the last two only by the description, so the description is the rule: it starts with the name,
 * ignoring case and accents, and only on a card (a "Pagamento recebido" on an account is a real income).
 * No React here, so tests/t217_rotulos_credito_cartao.mts runs it under tsx (CARD_CREDIT_MODULE points it at a copy).
 */
import { statementTextPt, type StatementTextFn } from './statementTexts';

export type CardCreditKind = 'refund' | 'payment' | 'discount';

const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** How the bank starts the description of each credit (compared without case and accents). */
const PAYMENT_NAMES = ['Pagamento recebido'].map(normalize); // pt-data: descrição que o banco escreve na fatura, nunca vira texto de tela
const DISCOUNT_NAMES = ['Desconto Antecipação', 'Desconto por antecipação'].map(normalize); // pt-data: descrição que o banco escreve na fatura, nunca vira texto de tela

export function cardCreditKind(row: { type: string; description?: string | null; isRefund?: boolean | null; onCard: boolean }): CardCreditKind | null {
  if (row.type !== 'INCOME') return null;
  const name = normalize(row.description ?? '');
  if (row.isRefund === true) return /^(estorno|refund)\b/.test(name) ? null : 'refund';
  if (!row.onCard) return null;
  if (PAYMENT_NAMES.some((prefix) => name.startsWith(prefix))) return 'payment';
  if (DISCOUNT_NAMES.some((prefix) => name.startsWith(prefix))) return 'discount';
  return null;
}

const KEY = { refund: 'statementCreditLabelRefund', payment: 'statementCreditLabelPayment', discount: 'statementCreditLabelDiscount' } as const;

/** The word of the label in the language of the screen; '' when there is no label. */
export function cardCreditLabel(kind: CardCreditKind | null, text: StatementTextFn = statementTextPt): string {
  return kind ? text(KEY[kind]) : '';
}
