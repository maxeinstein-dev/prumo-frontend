/**
 * Card check (P25, card lot): the card bills the bank lists through Open Finance against the Prumo invoice with the
 * same due day (GET /open-finance/cards). A closed bill that differs by more than R$ 1 warns; the bank limit is shown
 * only as information, because the bank changes it over time.
 */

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
  divergences: InstallmentDivergence[];
}

/** Differences up to R$ 1 are rounding of the bank, not a missing purchase. */
export const CARD_TOLERANCE_CENTS = 100;

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "R$ 1.234,56" without the sign (the text says more or less). */
export function brlCents(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

const dayMonth = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** "Fatura de novembro", or the due day when Prumo has no invoice with it. */
export function billLabel(line: CardBillLine): string {
  if (!line.month) return `Fatura de vencimento ${dayMonth(line.dueDate)}`;
  return `Fatura de ${MONTHS[Number(line.month.slice(5, 7)) - 1] ?? line.month}`;
}

const isMismatch = (line: CardBillLine) => line.diffCents !== null && Math.abs(line.diffCents) > CARD_TOLERANCE_CENTS;

/** The bills that differ from Prumo by more than R$ 1, newest first. A blocked connection has none. */
export function cardMismatches(check: CardCheck): CardBillLine[] {
  if (check.blocked !== null) return [];
  return [...check.bills].sort((a, b) => b.dueDate.localeCompare(a.dueDate)).filter(isMismatch);
}

/** "o banco tem R$ 10,00 a mais que o Prumo" */
export function billDiffText(diffCents: number): string {
  return `o banco tem ${brlCents(diffCents)} a ${diffCents > 0 ? 'mais' : 'menos'} que o Prumo`;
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
      if (line.diffCents === null) note = 'Sem fatura no Prumo com esse vencimento';
      else if (line.diffCents === 0) note = `Vence ${dayMonth(line.dueDate)} · igual ao banco`;
      else note = `Vence ${dayMonth(line.dueDate)} · ${brlCents(line.diffCents)} a ${line.diffCents > 0 ? 'mais' : 'menos'} no banco`;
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
}

const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym} de ${ym.slice(0, 4)}`;
const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));

function numbersText(numbers: number[], total: number): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.length === 1) return `Parcela ${sorted[0]}/${total}`;
  const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 2) return `Parcelas ${sorted[0]} a ${sorted[sorted.length - 1]} de ${total}`;
  return `Parcelas ${sorted.slice(0, -1).join(', ')} e ${sorted[sorted.length - 1]} de ${total}`;
}

function shiftText(months: number): string {
  const n = Math.abs(months);
  return `no Prumo ${n === 1 ? 'um mês' : `${n} meses`} ${months > 0 ? 'depois' : 'antes'} do banco`;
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
      where = `(fatura de ${monthName(first.prumoMonth!)} no Prumo, ${monthName(first.bankMonth!)} no banco)`;
    } else {
      short = first.kind === 'ONLY_PRUMO' ? 'só no Prumo, o banco não tem' : 'só no banco, falta no Prumo';
      const month = (first.kind === 'ONLY_PRUMO' ? first.prumoMonth : first.bankMonth) ?? '';
      where = month ? `(${items.length > 1 ? 'desde a fatura' : 'fatura'} de ${monthName(month)})` : '';
    }
    return {
      key,
      kind: first.kind,
      title: first.description || 'Compra sem descrição',
      note: `${numbers} · ${short}${where ? ` ${where}` : ''}`,
      short,
      amountCents: first.amountCents,
      count: items.length,
    };
  });
}

/** One line over the installments of the card; null when there is no check to talk about. */
export function installmentSummary(check: CardCheck): string | null {
  if (check.blocked !== null || check.installments === undefined) return null;
  if (check.installments === null) return 'O banco não respondeu sobre as parcelas agora; as faturas acima seguem conferidas.';
  const { matched, waiting } = check.installments;
  const groups = installmentGroups(check).length;
  const parts: string[] = [];
  if (matched > 0) parts.push(`${matched} ${matched === 1 ? 'parcela igual' : 'parcelas iguais'} ao banco`);
  if (waiting > 0) parts.push(`${waiting} aguardando o OFX da fatura aberta`);
  if (groups > 0) parts.push(`${groups} ${groups === 1 ? 'compra diferente' : 'compras diferentes'}`);
  return parts.length ? `${parts.join(' · ')}.` : 'Nenhuma parcela no período conferido.';
}
