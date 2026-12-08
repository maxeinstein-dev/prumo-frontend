/**
 * Pure logic of "É pagamento de contas" in the confirmation of a capture: the debit of a Pix or boleto that paid bills
 * (a card invoice, occurrences of recurrences, rows the app already paid). GET /captures/:id/payment-options lists the
 * candidates and the combination whose values add up to the debit; POST /captures/:id/confirm-payment pays each chosen
 * bill and links the capture to all of them. Never an expense of its own. No React and no imports, so
 * tests/t87_capture_bill_payment.mts runs it under tsx (CAPTURE_BILL_PAYMENT_MODULE points it at a mutated copy).
 */
import { appLocale } from './locale';

export type PaymentKind = 'invoice' | 'occurrence' | 'recurrence' | 'existing';

export interface PaymentCandidate {
  key: string;
  kind: PaymentKind;
  description: string;
  /** YYYY-MM-DD: due date of the bill, or date of the row already paid. */
  date: string | null;
  amount: number;
  accountId?: string | null;
  transactionId?: string;
  recurringId?: string;
  cardAccountId?: string;
  cardName?: string;
  month?: string;
}

export interface CapturePaymentOptions {
  eligible: boolean;
  day: string;
  amount: number | null;
  candidates: PaymentCandidate[];
  suggestion: string[] | null;
}

export type PaymentItem =
  | { kind: 'invoice'; cardAccountId: string; month: string; amount: number }
  | { kind: 'occurrence'; transactionId: string; amount: number }
  | { kind: 'recurrence'; recurringId: string; amount: number }
  | { kind: 'existing'; transactionId: string };

export interface CapturePaymentBody {
  sourceAccountId?: string;
  date: string;
  items: PaymentItem[];
}

export type PaymentMissing = 'bills' | 'amount' | 'difference' | 'account' | 'date';

/** Typed amount per candidate key (reais). A row already paid keeps what was paid. */
export type PaymentAmounts = Record<string, number>;

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** `2026-12` -> `dez/2026`; anything else as it came. */
export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const index = match ? Number(match[2]) - 1 : -1;
  return match && index >= 0 && index < 12 ? `${MONTHS[index]}/${match[1]}` : month;
}

// A function, not a formatter built once at load: it follows the language chosen later (English phase 2).
const money = { format: (n: number) => new Intl.NumberFormat(appLocale(), { style: 'currency', currency: 'BRL' }).format(n) };
const shortDay = (day: string | null) => (day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day.slice(8, 10)}/${day.slice(5, 7)}` : null);

/** The second line of a bill: which invoice, when it is due, or that the app already paid it. */
export function candidateDetail(c: PaymentCandidate): string {
  if (c.kind === 'existing') return `já pago no app${shortDay(c.date) ? ` em ${shortDay(c.date)}` : ''}: só liga a captura`;
  if (c.kind === 'invoice') return `fatura de ${monthLabel(c.month ?? '')}${shortDay(c.date) ? ` · vence ${shortDay(c.date)}` : ''}`;
  return shortDay(c.date) ? `vence ${shortDay(c.date)}` : 'conta do mês';
}

/** Where the choice starts: off, with the suggested bills picked and every bill at its own value. */
export function initialSelection(options: CapturePaymentOptions | undefined): { on: boolean; selected: string[]; amounts: PaymentAmounts } {
  if (!options?.eligible) return { on: false, selected: [], amounts: {} };
  const amounts: PaymentAmounts = {};
  for (const c of options.candidates) amounts[c.key] = c.amount;
  const known = new Set(options.candidates.map((c) => c.key));
  return { on: false, selected: (options.suggestion ?? []).filter((k) => known.has(k)), amounts };
}

const cents = (value: number | undefined) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : 0);

function amountOf(c: PaymentCandidate, amounts: PaymentAmounts): number | undefined {
  return c.kind === 'existing' ? c.amount : amounts[c.key];
}

/** The chosen bills minus the debit, in cents: zero when they add up; negative when something is missing. */
export function differenceCents(options: CapturePaymentOptions, selected: readonly string[], amounts: PaymentAmounts): number {
  const chosen = options.candidates.filter((c) => selected.includes(c.key));
  return chosen.reduce((sum, c) => sum + cents(amountOf(c, amounts)), 0) - cents(options.amount ?? 0);
}

export function differenceText(diffCents: number): string | null {
  if (diffCents === 0) return null;
  const value = money.format(Math.abs(diffCents) / 100);
  return diffCents < 0 ? `As contas marcadas somam menos que a captura: faltam ${value}.` : `As contas marcadas somam mais que a captura: sobram ${value}.`;
}

/** The line that explains the suggestion, or null when there is none. */
export function suggestionText(options: CapturePaymentOptions | undefined): string | null {
  if (!options?.eligible || !options.suggestion?.length) return null;
  const names = options.suggestion
    .map((k) => options.candidates.find((c) => c.key === k))
    .filter((c): c is PaymentCandidate => !!c)
    .map((c) => (c.kind === 'invoice' ? `${c.description} (${monthLabel(c.month ?? '')})` : c.description));
  if (names.length === 0) return null;
  return `Parece o pagamento de ${names.join(' + ')}: ${names.length > 1 ? 'somam' : 'é'} o valor da captura. Se for, marque acima.`;
}

/**
 * The body of POST /captures/:id/confirm-payment, or what is missing. Rows already paid are only linked; any other bill
 * is paid from `sourceAccountId` (the account of the capture, never a card), and the bills must add up to the debit.
 */
export function paymentBody(
  options: CapturePaymentOptions,
  selected: readonly string[],
  amounts: PaymentAmounts,
  context: { sourceAccountId: string; date: string; cardAccountIds: readonly string[] },
): { ok: true; body: CapturePaymentBody } | { ok: false; missing: PaymentMissing[] } {
  const chosen = options.candidates.filter((c) => selected.includes(c.key));
  if (chosen.length === 0) return { ok: false, missing: ['bills'] };
  const missing: PaymentMissing[] = [];
  if (chosen.some((c) => c.kind !== 'existing' && !(cents(amounts[c.key]) > 0))) missing.push('amount');
  if (differenceCents(options, selected, amounts) !== 0) missing.push('difference');
  const writes = chosen.some((c) => c.kind !== 'existing');
  if (writes && (!context.sourceAccountId || context.cardAccountIds.includes(context.sourceAccountId))) missing.push('account');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(context.date)) missing.push('date');
  if (missing.length > 0) return { ok: false, missing };

  const items: PaymentItem[] = chosen.map((c) => {
    const amount = cents(amounts[c.key]) / 100;
    if (c.kind === 'existing') return { kind: 'existing', transactionId: c.transactionId! };
    if (c.kind === 'occurrence') return { kind: 'occurrence', transactionId: c.transactionId!, amount };
    if (c.kind === 'recurrence') return { kind: 'recurrence', recurringId: c.recurringId!, amount };
    return { kind: 'invoice', cardAccountId: c.cardAccountId!, month: c.month!, amount };
  });
  return { ok: true, body: { ...(writes ? { sourceAccountId: context.sourceAccountId } : {}), date: context.date, items } };
}

/**
 * GET /captures marks an outflow whose value is a combination of bills of the month (or an invoice payment already
 * written): confirming it in one tap could count the same money twice, so the one-tap button opens the form instead.
 */
export function needsBillCheck(item: { mayPayBills?: unknown }): boolean {
  return item.mayPayBills === true;
}
