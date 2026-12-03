/**
 * Pure logic of "É o pagamento de uma fatura" in the confirmation of a capture: the notification of the debit that pays a
 * card invoice. GET /captures/:id/invoice-payment-options lists the invoice payments already written with the same value
 * near the day and the invoices of the cards around it; POST /captures/:id/confirm-invoice-payment then either matches the
 * capture to the written payment (nothing new) or writes the payment as "Pagar fatura" does. Never a second expense.
 * No React and no imports, so tests/t87_capture_invoice_payment.mts runs it under tsx (CAPTURE_INVOICE_PAYMENT_MODULE
 * points it at a mutated copy).
 */

export interface WrittenInvoicePayment {
  transactionId: string;
  cardAccountId: string;
  cardName: string;
  month: string;
  amount: number;
  date: string;
  description: string | null;
}

export interface InvoiceOption {
  cardAccountId: string;
  cardName: string;
  /** Invoice (due) month, YYYY-MM. */
  month: string;
  dueDate: string | null;
  remaining: number;
  statementTotal: number;
  matchesAmount: boolean;
}

export type InvoicePaymentSuggestion =
  | { kind: 'existing'; transactionId: string; cardAccountId: string; month: string }
  | { kind: 'open'; cardAccountId: string; month: string };

export interface InvoicePaymentOptions {
  eligible: boolean;
  day: string;
  amount: number | null;
  existing: WrittenInvoicePayment[];
  invoices: InvoiceOption[];
  suggestion: InvoicePaymentSuggestion | null;
}

export interface InvoiceChoice {
  cardAccountId: string;
  month: string;
}

export type InvoicePaymentBody =
  | { mode: 'match'; transactionId: string }
  | { mode: 'pay'; cardAccountId: string; month: string; sourceAccountId: string; amount: number; date: string; description?: string };

export type InvoicePaymentMissing = 'card' | 'month' | 'account' | 'amount' | 'date';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** `2026-12` -> `dez/2026`; anything else as it came. */
export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const index = match ? Number(match[2]) - 1 : -1;
  return match && index >= 0 && index < 12 ? `${MONTHS[index]}/${match[1]}` : month;
}

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** The cards of the options, each once, in the order the server sent (invoices first, then written payments). */
export function invoiceCards(options: InvoicePaymentOptions): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const i of options.invoices) if (!seen.has(i.cardAccountId)) seen.set(i.cardAccountId, i.cardName);
  for (const e of options.existing) if (!seen.has(e.cardAccountId)) seen.set(e.cardAccountId, e.cardName);
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** The invoice months of a card: a month whose payment is already written carries it (choosing it matches). */
export function invoiceMonths(options: InvoicePaymentOptions, cardAccountId: string): Array<{ month: string; label: string; transactionId: string | null }> {
  const months = new Map<string, { month: string; label: string; transactionId: string | null }>();
  for (const i of options.invoices) {
    if (i.cardAccountId !== cardAccountId) continue;
    const owed = i.remaining > 0 ? `falta ${money.format(i.remaining)}` : 'sem saldo em aberto';
    months.set(i.month, { month: i.month, label: `${monthLabel(i.month)} · ${owed}`, transactionId: null });
  }
  for (const e of options.existing) {
    if (e.cardAccountId !== cardAccountId) continue;
    months.set(e.month, { month: e.month, label: `${monthLabel(e.month)} · já lançado, ${money.format(e.amount)}`, transactionId: e.transactionId });
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * Where the choice starts: always off (decided on 03/12/2026: a Pix of the same value by chance must not become a payment
 * unnoticed), with the suggested card and month already picked, so one tap on the option uses the suggestion.
 */
export function initialChoice(options: InvoicePaymentOptions | undefined): InvoiceChoice & { on: boolean } {
  const s = options?.eligible ? options.suggestion : null;
  return { on: false, cardAccountId: s?.cardAccountId ?? '', month: s?.month ?? '' };
}

/** The line that explains the suggestion, or null when there is none. */
export function suggestionText(options: InvoicePaymentOptions | undefined): string | null {
  const s = options?.eligible ? options.suggestion : null;
  if (!s) return null;
  const card = invoiceCards(options!).find((c) => c.id === s.cardAccountId)?.name ?? 'cartão';
  return s.kind === 'existing'
    ? `Parece o pagamento da fatura ${card} (${monthLabel(s.month)}), já lançado. Se for, marque acima: a captura fica ligada a ele e nada é lançado de novo.`
    : `Parece o pagamento da fatura ${card} (${monthLabel(s.month)}): o valor é o que falta pagar. Se for, marque acima.`;
}

/**
 * The body of POST /captures/:id/confirm-invoice-payment, or what is missing. A month whose payment is written matches it;
 * any other is paid from `sourceAccountId` (the account of the capture, never one of the cards).
 */
export function invoicePaymentBody(
  options: InvoicePaymentOptions,
  choice: InvoiceChoice,
  context: { sourceAccountId: string; amount: number | null; date: string; description?: string },
): { ok: true; body: InvoicePaymentBody } | { ok: false; missing: InvoicePaymentMissing[] } {
  const missing: InvoicePaymentMissing[] = [];
  if (!choice.cardAccountId) missing.push('card');
  if (!choice.month) missing.push('month');
  if (missing.length > 0) return { ok: false, missing };

  const written = options.existing.find((e) => e.cardAccountId === choice.cardAccountId && e.month === choice.month);
  if (written) return { ok: true, body: { mode: 'match', transactionId: written.transactionId } };

  const cardIds = new Set(invoiceCards(options).map((c) => c.id));
  if (!context.sourceAccountId || cardIds.has(context.sourceAccountId)) missing.push('account');
  if (!(typeof context.amount === 'number' && context.amount > 0)) missing.push('amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(context.date)) missing.push('date');
  if (missing.length > 0) return { ok: false, missing };

  const description = context.description?.trim();
  return {
    ok: true,
    body: {
      mode: 'pay',
      cardAccountId: choice.cardAccountId,
      month: choice.month,
      sourceAccountId: context.sourceAccountId,
      amount: context.amount!,
      date: context.date,
      ...(description ? { description } : {}),
    },
  };
}

/**
 * GET /captures marks an outflow with the value of an invoice payment already written near its day: confirming it in one
 * tap would add that payment a second time as an expense, so the one-tap "Confirmar" opens the form instead.
 */
export function needsInvoiceCheck(item: { mayBeInvoicePayment?: unknown }): boolean {
  return item.mayBeInvoicePayment === true;
}
