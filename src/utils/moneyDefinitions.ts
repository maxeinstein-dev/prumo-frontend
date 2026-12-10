/**
 * P36 L4: the screens read the one definition of money the server sends (moneyInAccountsCents, cardDebt) and fall back
 * to what they showed before when a route does not send it yet (the frontend can go live before the backend). Pure: no
 * React. Money in whole cents.
 *
 * - "Dinheiro em conta": checking, savings and cash accounts; no investment, no card. Início shows it.
 * - "Dívida do cartão": everything still to pay on the cards, parcels to come included, with the invoice of the month
 *   apart ("fatura de dezembro R$ X · dívida total R$ Y"). Cartões, Economias and Patrimônio show the same figures.
 */
import { monthNameOf } from './mobileShell';
import type { HomeTx } from './homeTexts';
import type { CentsFormatter, ProjectedLeftover } from './homeMobile';

/** `cardDebt` of /accounts/summary, /dashboard/home, /dashboard/net-worth and /dashboard/savings. */
export interface CardDebtData {
  totalCents: number;
  currentInvoiceCents: number;
  currentInvoiceAmountCents: number;
  previousOpenCents: number;
  installmentInvoices: number;
  lastMonth: string | null;
  cards: Array<{ accountId: string; name: string; totalCents: number; currentInvoiceCents: number }>;
}

/** The debt of the household, or of one card: the total and the invoice of the month (null when not known). */
export interface DebtFigures {
  totalCents: number;
  invoiceCents: number | null;
}

const isCents = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const centsOr0 = (v: unknown): number => (isCents(v) ? Math.round(v) : 0);

/** "Dinheiro em conta": the number the server sends; a route that does not send it yet gives the old sum. */
export function moneyInAccounts(fromServer: unknown, fallbackCents: number): number {
  return isCents(fromServer) ? Math.round(fromServer) : fallbackCents;
}

/** Reads `cardDebt` from an answer; null when it is absent, null (its read failed on the server) or malformed. */
export function readCardDebt(value: unknown): CardDebtData | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isCents(v.totalCents)) return null;
  const cards = Array.isArray(v.cards) ? v.cards : [];
  return {
    totalCents: Math.round(v.totalCents),
    currentInvoiceCents: centsOr0(v.currentInvoiceCents),
    currentInvoiceAmountCents: centsOr0(v.currentInvoiceAmountCents),
    previousOpenCents: centsOr0(v.previousOpenCents),
    installmentInvoices: centsOr0(v.installmentInvoices),
    lastMonth: typeof v.lastMonth === 'string' ? v.lastMonth : null,
    cards: cards
      .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null && isCents((c as Record<string, unknown>).totalCents))
      .map((c) => ({ accountId: String(c.accountId ?? ''), name: String(c.name ?? ''), totalCents: Math.round(c.totalCents as number), currentInvoiceCents: centsOr0(c.currentInvoiceCents) })),
  };
}

/** The household's debt figures: `cardDebt` wins; without it, the old number of the route (total only). */
export function debtFigures(cardDebt: CardDebtData | null, oldTotalCents: number | null): DebtFigures | null {
  if (cardDebt) return { totalCents: cardDebt.totalCents, invoiceCents: cardDebt.currentInvoiceCents };
  return isCents(oldTotalCents) ? { totalCents: oldTotalCents, invoiceCents: null } : null;
}

/** The figures of one card; null when `cardDebt` is absent or does not list it. */
export function cardDebtOf(cardDebt: CardDebtData | null, accountId: string): DebtFigures | null {
  const card = cardDebt?.cards.find((c) => c.accountId === accountId);
  return card ? { totalCents: card.totalCents, invoiceCents: card.currentInvoiceCents } : null;
}

/** "Fatura de dezembro R$ X · dívida total R$ Y"; without the invoice only the total; null when nothing is known. */
export function cardDebtLine(figures: DebtFigures | null, monthKey: string, money: CentsFormatter, tx: HomeTx): string | null {
  if (!figures) return null;
  if (figures.invoiceCents === null || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return tx('homeCardDebtTotal', { total: money(figures.totalCents) });
  return tx('homeCardDebtLine', { month: monthNameOf(Number(monthKey.slice(5, 7))), invoice: money(figures.invoiceCents), total: money(figures.totalCents) });
}

export interface LeftoverRow {
  id: 'income' | 'expense' | 'incomeComing' | 'expenseComing' | 'result';
  label: string;
  /** Signed: income adds, expense subtracts. */
  cents: number;
  amount: string;
}

/** "Sobra do mês", the math: posted income and expense, what is still to come, and the leftover those add up to. */
export function leftoverWorking(p: Pick<ProjectedLeftover, 'leftover' | 'postedIncomeCents' | 'postedExpenseCents' | 'addedIncomeCents' | 'addedExpenseCents'>, money: CentsFormatter, tx: HomeTx): LeftoverRow[] {
  const row = (id: LeftoverRow['id'], label: string, cents: number): LeftoverRow => ({ id, label, cents, amount: money(cents) });
  const rows: LeftoverRow[] = [row('income', tx('homeWorkIncome'), p.postedIncomeCents), row('expense', tx('homeWorkExpense'), -p.postedExpenseCents)];
  if (p.addedIncomeCents > 0) rows.push(row('incomeComing', tx('homeWorkIncomeComing'), p.addedIncomeCents));
  if (p.addedExpenseCents > 0) rows.push(row('expenseComing', tx('homeWorkExpenseComing'), -p.addedExpenseCents));
  rows.push(row('result', tx('homeWorkResult'), p.leftover.cents));
  return rows;
}
