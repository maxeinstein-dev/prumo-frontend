/**
 * Presentation logic of the Economias screen below 768 px (P27 L5, specs/redesign-enxuto.md). Pure: no React, so
 * tests/t81_savings_screen.mts runs it under tsx (SAVINGS_SCREEN_MODULE points it at a mutated copy).
 *
 * It only shapes what GET /dashboard/savings returns. A reading the server could not do arrives as null and is drawn
 * without a number ("Não deu para calcular"), never as zero. The accumulated rows do not add up to the big number
 * (decision of 02/12/2026, P36): the total is the Início's (goals and piggy banks plus investments); other assets and the
 * debt are listed beside it, and the Patrimônio row leads to the screen that adds it all up.
 */
import { monthNameOf } from './mobileShell';
import { homeCount, homeTextPt, type HomeTx } from './homeTexts';
import { savingsView, type CentsFormatter, type HomeSummaryData } from './homeMobile';
import { portfolioMismatches, type PortfolioCheck } from './openFinancePortfolio';
import { cardDebtLine, debtFigures, readCardDebt, type CardDebtData } from './moneyDefinitions';

/** GET /dashboard/savings. Whole cents; `null` means that reading failed on the server. */
export interface SavingsScreenData {
  month: string;
  savings: HomeSummaryData['savings'];
  accumulated: {
    totalCents: number;
    /** `inInvestmentsCount`: goals kept in an investment account (or with a position): they are in the investments, not in `cents`. Absent on a backend that does not tell. */
    goals: { cents: number; count: number; inInvestmentsCount?: number };
    investments: { cents: number; estimated: boolean };
    otherAssets: { cents: number; estimated: boolean };
    /** Positive; the screen shows it negative. */
    debt: { cents: number; totalCents?: number; currentInvoiceCents?: number; installmentInvoices: number; lastMonth: string | null } | null;
  };
  /** P36: the card debt of the household, as every route reads it; absent on an older backend, null when its read failed. */
  cardDebt?: unknown;
  moneyInAccountsCents?: number;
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

export const UNAVAILABLE: string = homeTextPt('savingsUnavailable');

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
export function savedBlock(s: SavingsScreenData['savings'], money: CentsFormatter, tx: HomeTx = homeTextPt) {
  return { ...savingsView(s, money, tx), to: '/app/investments' };
}

/* ---------- acumulado ---------- */

export interface AccumulatedRow {
  id: 'goals' | 'investments' | 'otherAssets' | 'debt' | 'netWorth';
  title: string;
  detail: string | null;
  /** Null when the reading failed. */
  amount: string | null;
  negative: boolean;
  warning: string | null;
  to: string;
}

const approx = (estimated: boolean, text: string): string => (estimated ? `≈ ${text}` : text);

function investmentsDetail(estimated: boolean, portfolio: { profitCents: number; positionsCount: number } | null, money: CentsFormatter, tx: HomeTx): string | null {
  const parts: string[] = [];
  if (estimated) parts.push(tx('savingsDetailEstimated'));
  if (portfolio) {
    parts.push(tx('savingsProfit', { amount: `${portfolio.profitCents > 0 ? '+' : ''}${money(portfolio.profitCents)}` }));
    parts.push(homeCount(tx, 'savingsAssets', portfolio.positionsCount));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function accumulatedBlock(
  a: SavingsScreenData['accumulated'],
  money: CentsFormatter,
  portfolios: readonly PortfolioCheck[],
  /** P29: the profit and the number of assets of the portfolio of who looks; null while unknown. */
  portfolio: { profitCents: number; positionsCount: number } | null = null,
  tx: HomeTx = homeTextPt,
  /** P36: the month of the screen ('YYYY-MM', for "fatura de dezembro") and the household's card debt of the route. */
  debtContext: { month?: string; cardDebt?: unknown } = {},
): { total: string; note: string; rows: AccumulatedRow[] } {
  // The bank-versus-Prumo warning belongs to the Investimentos line only (P25 L5: quantity or asset on one side).
  const divergent = portfolios.some((p) => portfolioMismatches(p).length > 0);
  const goalsCount = a.goals.count;
  const rows: AccumulatedRow[] = [
    {
      id: 'goals',
      title: tx('savingsRowGoals'),
      detail: goalsDetail(goalsCount, a.goals.inInvestmentsCount, tx),
      amount: money(a.goals.cents),
      negative: false,
      warning: null,
      to: '/app/goals',
    },
    {
      id: 'investments',
      title: tx('savingsInvestments'),
      detail: investmentsDetail(a.investments.estimated, portfolio, money, tx),
      amount: approx(a.investments.estimated, money(a.investments.cents)),
      negative: false,
      warning: divergent ? tx('savingsWarnPortfolio') : null,
      to: '/app/investments',
    },
    {
      id: 'otherAssets',
      title: tx('savingsRowOther'),
      detail: a.otherAssets.estimated ? tx('savingsOtherEstimated') : 'FGTS',
      amount: approx(a.otherAssets.estimated, money(a.otherAssets.cents)),
      negative: false,
      warning: null,
      to: '/app/net-worth',
    },
    debtRow(a.debt, readCardDebt(debtContext.cardDebt), debtContext.month ?? '', money, tx),
    {
      id: 'netWorth',
      title: tx('savingsRowNetWorth'),
      detail: tx('savingsNetWorthDetail'),
      amount: null,
      negative: false,
      warning: null,
      to: '/app/net-worth',
    },
  ];
  return { total: money(a.totalCents), note: tx('savingsNote'), rows };
}

/** "3 metas", plus "2 metas estão em Investimentos" for the goals the value leaves out. */
function goalsDetail(count: number, inInvestments: number | undefined, tx: HomeTx): string {
  const base = homeCount(tx, 'savingsGoals', count);
  const other = typeof inInvestments === 'number' && Number.isFinite(inInvestments) ? Math.floor(inInvestments) : 0;
  return other > 0 ? `${base} · ${homeCount(tx, 'savingsGoalsInInvestments', other)}` : base;
}

function debtRow(debt: SavingsScreenData['accumulated']['debt'], cardDebt: CardDebtData | null, month: string, money: CentsFormatter, tx: HomeTx): AccumulatedRow {
  const base = { id: 'debt' as const, title: tx('savingsRowDebt'), warning: null, to: '/app/credit-cards' };
  // The household's cardDebt comes first, then the block of the route (totalCents, or the cents of an older backend).
  const figures = debtFigures(cardDebt, debt === null ? null : debt.totalCents ?? debt.cents);
  const invoiceCents = figures && figures.invoiceCents === null && debt && typeof debt.currentInvoiceCents === 'number' ? debt.currentInvoiceCents : figures?.invoiceCents ?? null;
  if (figures === null) return { ...base, detail: tx('savingsUnavailable'), amount: null, negative: false };
  const shown = { ...figures, invoiceCents };
  const left = Math.max(0, Math.floor(cardDebt ? cardDebt.installmentInvoices : debt?.installmentInvoices ?? 0));
  const leftText = left === 0 ? null : left === 1 ? tx('savingsDebtLeftOne') : tx('savingsDebtLeftOther', { count: left });
  // Only when the invoice is known the line tells it (and the total); an older backend keeps the old detail.
  const line = invoiceCents === null ? null : cardDebtLine(shown, month, money, tx);
  // The debt is always the debt of today, whatever month the screen was opened on: the line says so.
  const detail = [line === null ? null : tx('savingsDebtToday'), line, leftText].filter((p): p is string => p !== null).join(' · ') || null;
  // A zero debt is a plain zero, not "-R$ 0,00".
  if (figures.totalCents <= 0) return { ...base, detail, amount: money(0), negative: false };
  return { ...base, detail, amount: money(-figures.totalCents), negative: true };
}

/* ---------- renda do mês ---------- */

export function incomeBlock(income: SavingsScreenData['income'], money: CentsFormatter, tx: HomeTx = homeTextPt) {
  return {
    received: money(income.receivedCents),
    expected: income.expectedCents === null ? null : tx('savingsExpected', { amount: money(income.expectedCents) }),
    links: [
      { label: tx('savingsLinkLinks'), to: '/app/income' },
      { label: tx('savingsLinkSimulator'), to: '/app/income/simulator' },
      { label: tx('savingsLinkCalendar'), to: '/app/income/calendar' },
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
  return m ? monthNameOf(m) : null;
};

/** "Cancelado em outubro, 2 meses sem cobrança". */
function confirmedDetail(decidedMonth: string | null, months: number, tx: HomeTx): string {
  const name = monthName(decidedMonth);
  const head = name ? tx('savingsCanceledIn', { month: name }) : tx('savingsCanceled');
  const n = Math.max(0, Math.floor(months));
  return n === 0 ? head : head + homeCount(tx, 'savingsNoCharge', n);
}

export function confirmedBlock(confirmed: SavingsScreenData['confirmed'], money: CentsFormatter, tx: HomeTx = homeTextPt) {
  if (confirmed === null) return { unavailable: true, total: null, items: [] as ConfirmedItem[], more: null, to: '/app/spending' };
  const shown = confirmed.items.slice(0, CONFIRMED_ITEMS_SHOWN);
  const rest = confirmed.count - shown.length;
  return {
    unavailable: false,
    total: money(confirmed.realizedCents),
    items: shown.map((i): ConfirmedItem => ({
      key: i.key,
      title: i.label,
      detail: confirmedDetail(i.decidedMonth, i.confirmedMonths, tx),
      amount: money(i.realizedCents),
    })),
    more: rest > 0 ? tx('homeAndMore', { count: rest }) : null,
    to: '/app/spending',
  };
}
