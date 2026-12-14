/**
 * Card check (P25, card lot): the card bills the bank lists through Open Finance against the Prumo invoice with the
 * same due day (GET /open-finance/cards). A closed bill that differs by more than R$ 1 warns; the bank limit is shown
 * only as information, because the bank changes it over time.
 */
import { investMonthLong, investTx } from './investTexts';
import { dayMonth } from './locale';

export interface CardBillLine {
  /** 'YYYY-MM-DD' */
  dueDate: string;
  /** Prumo invoice month ('YYYY-MM'); null when no Prumo invoice has that due day. */
  month: string | null;
  bankCents: number;
  prumoCents: number | null;
  /** bank - Prumo, in cents. */
  diffCents: number | null;
  state: string | null;
}

export type CardCheck =
  | { prumoAccountId: string; accountName: string; blocked: string }
  | {
      prumoAccountId: string;
      accountName: string;
      blocked: null;
      card: {
        bankBalanceCents: number | null;
        prumoBalanceCents: number | null;
        bankLimitCents: number | null;
        bankAvailableCents: number | null;
        prumoLimitCents: number | null;
        closeDate: string | null;
        dueDate: string | null;
      };
      bills: CardBillLine[];
      /** P25 L7. Missing on an older server; null when the bank did not answer about the installments. */
      installments?: InstallmentCheck | null;
    };

export type InstallmentKind = 'MONTH' | 'ONLY_PRUMO' | 'ONLY_BANK';

export interface InstallmentDivergence {
  kind: InstallmentKind;
  description: string;
  number: number;
  total: number;
  amountCents: number;
  /** Month the invoice is due ('YYYY-MM'). */
  prumoMonth: string | null;
  bankMonth: string | null;
  transactionId: string | null;
}

export interface InstallmentCheck {
  matched: number;
  /** Installments of purchases still in the open invoice: Prumo gets them with that invoice's OFX. */
  waiting: number;
  /** Recent notification purchases the bank does not list yet (not a difference). Missing on an older server. */
  awaitingBank?: number;
  divergences: InstallmentDivergence[];
}

/** Differences up to R$ 1 are rounding of the bank, not a missing purchase. */
export const CARD_TOLERANCE_CENTS = 100;


/** "R$ 1.234,56" without the sign (the text says more or less). */
export function brlCents(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}


/** "Fatura de novembro", or the due day when Prumo has no invoice with it. */
export function billLabel(line: CardBillLine): string {
  if (!line.month) return investTx('invBillDueOn', { date: dayMonth(line.dueDate) });
  return investTx('invBillOf', { month: investMonthLong(Number(line.month.slice(5, 7)) - 1) ?? line.month });
}

const isMismatch = (line: CardBillLine) => line.diffCents !== null && Math.abs(line.diffCents) > CARD_TOLERANCE_CENTS;

/** The bills that differ from Prumo by more than R$ 1, newest first. A blocked connection has none. */
export function cardMismatches(check: CardCheck): CardBillLine[] {
  if (check.blocked !== null) return [];
  return [...check.bills].sort((a, b) => b.dueDate.localeCompare(a.dueDate)).filter(isMismatch);
}

/** "o banco tem R$ 10,00 a mais que o Prumo" */
export function billDiffText(diffCents: number): string {
  return investTx('invBankHasDiff', { amount: brlCents(diffCents), dir: diffCents > 0 ? investTx('invMore') : investTx('invLess') });
}

export interface CardBillRow {
  label: string;
  note: string;
  bankCents: number;
  prumoCents: number | null;
  alert: boolean;
}

/** The rows of the Cartões section: one per bill, newest first. */
export function cardBillRows(check: CardCheck): CardBillRow[] {
  if (check.blocked !== null) return [];
  return [...check.bills]
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .map((line) => {
      let note: string;
      if (line.diffCents === null) note = investTx('invNoBillPrumo');
      else if (line.diffCents === 0) note = investTx('invDueSameBank', { date: dayMonth(line.dueDate) });
      else note = investTx('invDueDiffBank', { date: dayMonth(line.dueDate), amount: brlCents(line.diffCents), dir: line.diffCents > 0 ? investTx('invMore') : investTx('invLess') });
      return { label: billLabel(line), note, bankCents: line.bankCents, prumoCents: line.prumoCents, alert: isMismatch(line) };
    });
}

/** The bank limit and what is available there; null when the bank does not say. Information only. */
export function cardLimitInfo(check: CardCheck): { limitCents: number; availableCents: number | null } | null {
  if (check.blocked !== null || !check.card || check.card.bankLimitCents === null || check.card.bankLimitCents === undefined) return null;
  return { limitCents: check.card.bankLimitCents, availableCents: check.card.bankAvailableCents ?? null };
}

// ---------------------------------------------------------------------------
// P25 L7: installments at the bank against Prumo's
// ---------------------------------------------------------------------------

export interface InstallmentGroup {
  key: string;
  kind: InstallmentKind;
  /** The purchase (Prumo's description, or the bank's when Prumo has none). */
  title: string;
  /** "Parcelas 5 a 10 de 10 · no Prumo um mês depois do banco (fatura de ... no Prumo, ... no banco)" */
  note: string;
  /** What happened, without the installments: the text of the Início strip. */
  short: string;
  amountCents: number;
  count: number;
  /** What "Ignorar esta diferença" sends: the purchase, the plan size and the amount of one installment. */
  series: { description: string; total: number; amountCents: number };
}

const monthName = (ym: string) => investTx('invMonthYearLong', { month: investMonthLong(Number(ym.slice(5, 7)) - 1) ?? ym, year: ym.slice(0, 4) });
const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));

function numbersText(numbers: number[], total: number): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.length === 1) return investTx('invInstallmentOne', { n: sorted[0], total: total });
  const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 2) return investTx('invInstallmentsRange', { first: sorted[0], last: sorted[sorted.length - 1], total: total });
  return investTx('invInstallmentsList', { list: sorted.slice(0, -1).join(', '), last: sorted[sorted.length - 1], total: total });
}

function shiftText(months: number): string {
  const n = Math.abs(months);
  return investTx('invShiftText', {
    span: n === 1 ? investTx('invShiftOneMonth') : investTx('invShiftMonths', { count: n }),
    when: months > 0 ? investTx('invShiftAfter') : investTx('invShiftBefore'),
  });
}

/** The bank and Prumo already split a purchase in cents (33,33 / 33,34): installments 1 cent apart are one purchase. */
const SAME_PURCHASE_CENTS = 1;

/**
 * The differences of the card's installments, one line per purchase: the installments of the same purchase (same
 * description and plan size, amounts at most 1 cent apart, each number once) with the same kind of difference, and for
 * a different month the same shift. A repeated number starts another line (two identical purchases). A different month
 * without one of the months reads as one side only. Empty when there is no check (older server, blocked connection,
 * bank not answering).
 */
export function installmentGroups(check: CardCheck): InstallmentGroup[] {
  if (check.blocked !== null || !check.installments) return [];
  const groups: Array<{ key: string; items: InstallmentDivergence[] }> = [];
  for (const raw of check.installments.divergences) {
    const d: InstallmentDivergence =
      raw.kind === 'MONTH' && (!raw.prumoMonth || !raw.bankMonth) ? { ...raw, kind: raw.prumoMonth ? 'ONLY_PRUMO' : 'ONLY_BANK' } : raw;
    const shift = d.kind === 'MONTH' ? monthIndex(d.prumoMonth!) - monthIndex(d.bankMonth!) : 0;
    const base = `${d.kind}|${d.description}|${d.total}|${shift}`;
    const group = groups.find(
      (g) =>
        g.key.startsWith(`${base}#`) &&
        Math.abs(g.items[0].amountCents - d.amountCents) <= SAME_PURCHASE_CENTS &&
        !g.items.some((i) => i.number === d.number),
    );
    if (group) group.items.push(d);
    else groups.push({ key: `${base}#${groups.filter((g) => g.key.startsWith(`${base}#`)).length}`, items: [d] });
  }
  return groups.map(({ key, items }) => {
    const first = [...items].sort((a, b) => a.number - b.number)[0];
    const numbers = numbersText(items.map((d) => d.number), first.total);
    let short: string;
    let where: string;
    if (first.kind === 'MONTH') {
      short = shiftText(monthIndex(first.prumoMonth!) - monthIndex(first.bankMonth!));
      where = investTx('invBillMonthSides', { prumo: monthName(first.prumoMonth!), bank: monthName(first.bankMonth!) });
    } else {
      short = first.kind === 'ONLY_PRUMO' ? investTx('invOnlyPrumoNoBank') : investTx('invOnlyBankMissingPrumo');
      const month = (first.kind === 'ONLY_PRUMO' ? first.prumoMonth : first.bankMonth) ?? '';
      where = month ? investTx('invBillOfMonth', { since: items.length > 1 ? investTx('invSinceBill') : investTx('invBill'), month: monthName(month) }) : '';
    }
    return {
      key,
      kind: first.kind,
      title: first.description || investTx('invPurchaseNoDescription'),
      note: `${numbers} · ${short}${where ? ` ${where}` : ''}`,
      short,
      amountCents: first.amountCents,
      count: items.length,
      series: { description: first.description, total: first.total, amountCents: first.amountCents },
    };
  });
}

/** One line over the installments of the card; null when there is no check to talk about. */
export function installmentSummary(check: CardCheck): string | null {
  if (check.blocked !== null || check.installments === undefined) return null;
  if (check.installments === null) return investTx('invBankNoAnswer');
  const { matched, waiting } = check.installments;
  const awaitingBank = check.installments.awaitingBank ?? 0;
  const groups = installmentGroups(check).length;
  const parts: string[] = [];
  if (matched > 0) parts.push(investTx('invMatchedBank', { count: matched, words: matched === 1 ? investTx('invInstEqualOne') : investTx('invInstEqualMany') }));
  if (waiting > 0) parts.push(investTx('invWaitingOfx', { count: waiting }));
  if (awaitingBank > 0) parts.push(investTx('invAwaitingBank', { count: awaitingBank }));
  if (groups > 0) parts.push(investTx('invGroupsDiff', { count: groups, words: groups === 1 ? investTx('invDiffPurchaseOne') : investTx('invDiffPurchaseMany') }));
  return parts.length ? `${parts.join(' · ')}.` : investTx('invNoInstallment');
}
