/**
 * Presentation logic of the Economias screen below 768 px (P27 L5, specs/redesign-enxuto.md). Pure: no React, so
 * tests/t81_savings_screen.mts runs it under tsx (SAVINGS_SCREEN_MODULE points it at a mutated copy).
 *
 * It only shapes what GET /dashboard/savings returns. A reading the server could not do arrives as null and is drawn
 * without a number ("Não deu para calcular"), never as zero. The accumulated rows do not add up to the big number
 * (decision of 02/12/2026): the total is the Início's (investments plus reserves); other assets and the debt are
 * listed beside it.
 */
import { MONTH_NAMES_PT } from './mobileShell';
import { savingsView, type CentsFormatter, type HomeSummaryData } from './homeMobile';
import { portfolioMismatches, type PortfolioCheck } from './openFinancePortfolio';

/** GET /dashboard/savings. Whole cents; `null` means that reading failed on the server. */
export interface SavingsScreenData {
  month: string;
  savings: HomeSummaryData['savings'];
  accumulated: {
    totalCents: number;
    goals: { cents: number; count: number };
    investments: { cents: number; estimated: boolean };
    otherAssets: { cents: number; estimated: boolean };
    /** Positive; the screen shows it negative. */
    debt: { cents: number; installmentInvoices: number; lastMonth: string | null } | null;
  };
  income: { receivedCents: number; expectedCents: number | null };
  confirmed: {
    realizedCents: number;
    count: number;
    items: Array<{ key: string; label: string; realizedCents: number; confirmedMonths: number; decidedMonth: string | null }>;
  } | null;
}

export type SavingsBlock = 'saved' | 'accumulated' | 'income' | 'confirmed';

/** The ceiling of specs/redesign-enxuto.md, rule 1: no tab has more than five blocks. */
export const SAVINGS_MAX_BLOCKS = 5;
/** Confirmed savings listed in the block; the rest is "e mais N" and the Revisão has all. */
export const CONFIRMED_ITEMS_SHOWN = 3;

export const UNAVAILABLE = 'Não deu para calcular';

/** The blocks to draw, in order. The confirmed savings are left out while there is none (see `hasConfirmed`). */
export function savingsBlocks(input: { hasConfirmed: boolean }): SavingsBlock[] {
  return input.hasConfirmed ? ['saved', 'accumulated', 'income', 'confirmed'] : ['saved', 'accumulated', 'income'];
}

/** True when the block says something: there is a confirmed saving, or the reading failed (that is told, not hidden). */
export function hasConfirmed(confirmed: SavingsScreenData['confirmed']): boolean {
  return confirmed === null || confirmed.count > 0;
}

/* ---------- guardado no mês ---------- */

/** "Guardado em <mês>": saved against the month goal. The saving comes from transfers to investments. */
export function savedBlock(s: SavingsScreenData['savings'], money: CentsFormatter) {
  return { ...savingsView(s, money), to: '/app/investments' };
}

/* ---------- acumulado ---------- */

export interface AccumulatedRow {
  id: 'goals' | 'investments' | 'otherAssets' | 'debt';
  title: string;
  detail: string | null;
  /** Null when the reading failed. */
  amount: string | null;
  negative: boolean;
  warning: string | null;
  to: string;
}

const approx = (estimated: boolean, text: string): string => (estimated ? `≈ ${text}` : text);

function investmentsDetail(estimated: boolean, portfolio: { profitCents: number; positionsCount: number } | null, money: CentsFormatter): string | null {
  const parts: string[] = [];
  if (estimated) parts.push('Valor estimado');
  if (portfolio) {
    const n = portfolio.positionsCount;
    parts.push(`rendeu ${portfolio.profitCents > 0 ? '+' : ''}${money(portfolio.profitCents)}`);
    parts.push(`${n} ${n === 1 ? 'ativo' : 'ativos'}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function accumulatedBlock(
  a: SavingsScreenData['accumulated'],
  money: CentsFormatter,
  portfolios: readonly PortfolioCheck[],
  /** P29: the profit and the number of assets of the portfolio of who looks; null while unknown. */
  portfolio: { profitCents: number; positionsCount: number } | null = null,
): { total: string; note: string; rows: AccumulatedRow[] } {
  // The bank-versus-Prumo warning belongs to the Investimentos line only (P25 L5: quantity or asset on one side).
  const divergent = portfolios.some((p) => portfolioMismatches(p).length > 0);
  const goalsCount = a.goals.count;
  const rows: AccumulatedRow[] = [
    {
      id: 'goals',
      title: 'Metas e cofrinhos',
      detail: `${goalsCount} ${goalsCount === 1 ? 'meta' : 'metas'}`,
      amount: money(a.goals.cents),
      negative: false,
      warning: null,
      to: '/app/goals',
    },
    {
      id: 'investments',
      title: 'Investimentos',
      detail: investmentsDetail(a.investments.estimated, portfolio, money),
      amount: approx(a.investments.estimated, money(a.investments.cents)),
      negative: false,
      warning: divergent ? 'Carteira diferente do banco' : null,
      to: '/app/investments',
    },
    {
      id: 'otherAssets',
      title: 'Outros bens',
      detail: a.otherAssets.estimated ? 'FGTS, valor estimado' : 'FGTS',
      amount: approx(a.otherAssets.estimated, money(a.otherAssets.cents)),
      negative: false,
      warning: null,
      to: '/app/net-worth',
    },
    debtRow(a.debt, money),
  ];
  return { total: money(a.totalCents), note: 'Soma de investimentos e reservas. Outros bens e débito ficam de fora.', rows };
}

function debtRow(debt: SavingsScreenData['accumulated']['debt'], money: CentsFormatter): AccumulatedRow {
  const base = { id: 'debt' as const, title: 'Débito a quitar', warning: null, to: '/app/credit-cards' };
  if (debt === null) return { ...base, detail: UNAVAILABLE, amount: null, negative: false };
  const left = Math.max(0, Math.floor(debt.installmentInvoices));
  const detail = left === 0 ? null : left === 1 ? 'Falta 1 parcela' : `Faltam ${left} parcelas`;
  // A zero debt is a plain zero, not "-R$ 0,00".
  if (debt.cents <= 0) return { ...base, detail, amount: money(0), negative: false };
  return { ...base, detail, amount: money(-debt.cents), negative: true };
}

/* ---------- renda do mês ---------- */

export function incomeBlock(income: SavingsScreenData['income'], money: CentsFormatter) {
  return {
    received: money(income.receivedCents),
    expected: income.expectedCents === null ? null : `de ${money(income.expectedCents)} previstos`,
    links: [
      { label: 'Vínculos', to: '/app/income' },
      { label: 'Simulador', to: '/app/income/simulator' },
      { label: 'Calendário', to: '/app/income/calendar' },
    ],
  };
}

/* ---------- economia confirmada ---------- */

export interface ConfirmedItem {
  key: string;
  title: string;
  detail: string;
  amount: string;
}

const monthName = (key: string | null): string | null => {
  const m = key && /^\d{4}-(0[1-9]|1[0-2])$/.test(key) ? Number(key.slice(5, 7)) : 0;
  return m ? MONTH_NAMES_PT[m - 1] : null;
};

/** "Cancelado em outubro, 2 meses sem cobrança". */
function confirmedDetail(decidedMonth: string | null, months: number): string {
  const name = monthName(decidedMonth);
  const head = name ? `Cancelado em ${name}` : 'Cancelado';
  const n = Math.max(0, Math.floor(months));
  return n === 0 ? head : `${head}, ${n} ${n === 1 ? 'mês' : 'meses'} sem cobrança`;
}

export function confirmedBlock(confirmed: SavingsScreenData['confirmed'], money: CentsFormatter) {
  if (confirmed === null) return { unavailable: true, total: null, items: [] as ConfirmedItem[], more: null, to: '/app/spending' };
  const shown = confirmed.items.slice(0, CONFIRMED_ITEMS_SHOWN);
  const rest = confirmed.count - shown.length;
  return {
    unavailable: false,
    total: money(confirmed.realizedCents),
    items: shown.map((i): ConfirmedItem => ({
      key: i.key,
      title: i.label,
      detail: confirmedDetail(i.decidedMonth, i.confirmedMonths),
      amount: money(i.realizedCents),
    })),
    more: rest > 0 ? `e mais ${rest}` : null,
    to: '/app/spending',
  };
}
