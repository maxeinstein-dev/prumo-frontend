/**
 * The API of the demo mode: answers the routes the screens read with the invented data of demoData.ts. Read-only:
 * every write is refused with 403 and a demo message (never 401, which would end the session and open the login).
 * Pure: no React, no storage, no network (tests/t107_demo_mode.mts).
 */
import {
  DEMO_BROKER_ID,
  DEMO_CARD_ID,
  DEMO_CASH_ACCOUNT_IDS,
  DEMO_CHECKING_ID,
  DEMO_EMAIL,
  DEMO_HOUSEHOLD_ID,
  DEMO_TEMPLATES,
  DEMO_USER_ID,
  addDays,
  addMonths,
  buildWorld,
  invoiceLines,
  invoiceWindow,
  round2,
  type DemoTransaction,
  type DemoWorld,
} from './demoData';
// The shapes the screens expect. The demo answers are typed with them, and scripts/tsc-ceiling.mjs allows no type error
// in src/demo: when a screen starts to expect something else from the API, the demo stops compiling (tests/t109).
import { DEMO_CARD_OFX_REFS_ONLY, demoCardOfxCheckPreview, isRefsOnlyConfirm } from './demoCardOfxCheck';
import type { User as AppUser } from '../hooks/api/useUsers';
import type { User as AuthMeUser } from '../hooks/api/useAuth';
import type { Household } from '../hooks/api/useHouseholds';
import type { AccountsListResponse } from '../hooks/api/useAccounts';
import type { CreditCardInvoiceResponse, DashboardOverviewData, Transaction } from '../hooks/api/useTransactions';
import type { RecurringTransaction } from '../hooks/api/useRecurringTransactions';
import type { CashFlowResponse } from '../utils/cashFlow';
import type { CaptureBacklog } from '../utils/homeMobile';
import type { HomeSummaryData } from '../utils/homeMobile';
import type { SavingsScreenData } from '../utils/savingsScreen';
import type { CardDebtData } from '../utils/moneyDefinitions';
import type { CardCommitmentResponse } from '../utils/cardCommitment';
import type { BudgetSummary } from '../hooks/api/useBudgets';
import type { IncomeBaseView } from '../utils/spendingScreen';
import type { ReviewResponse, ReviewSuggestion } from '../utils/review';
import type { CashFlowEvent } from '../utils/cashFlow';
import type { CaptureItem } from '../utils/captureInbox';
import type { ForecastLine, MonthForecast, MonthForecastResponse } from '../utils/monthForecast';
import type { MonthCloseResponse } from '../utils/monthClose';
import type { LinksItem } from '../utils/openFinanceLinks';
import { CategoryName, RecurrenceFrequency } from '../lib/enums';
import {
  DEMO_PORTFOLIO_VALUE,
  demoAccountPositions,
  demoBenchmarks,
  demoEvolution,
  demoIncomeSummary,
  demoGoals,
  demoGoalsSummary,
  demoMonths,
  demoPeople,
  demoPeopleBalances,
  demoPortfolio,
  demoPositionAnalysis,
  demoPositionDetail,
  DEMO_ME_ID,
} from './demoMore';
import { DEMO_JOB_ID, demoCategoryGroups, demoEmployments, demoNetWorth, demoPayrollEvents } from './demoInner';
import { localizeDemo } from './demoEnglish';
import { demoInstallmentPlan } from './demoInstallmentPlan';
import { canReplanInstallments } from '../utils/installmentPlan';
import { invoiceMonthOf } from '../utils/installmentScreens';
import { currentLocale, type AppLocale } from '../utils/locale';

export { DEMO_HOUSEHOLD_ID };

export const DEMO_READ_ONLY_MESSAGE = 'Na demonstração nada é salvo. Os dados são fictícios.';

export interface DemoRequest {
  method?: string;
  url?: string;
  params?: Record<string, unknown>;
  data?: unknown;
}

export interface DemoResponse {
  status: number;
  body: unknown;
}

const ok = (data: unknown, extra: Record<string, unknown> = {}): DemoResponse => ({ status: 200, body: { success: true, data, ...extra } });
const fail = (status: number, code: string, message: string): DemoResponse => ({ status, body: { success: false, error: { code, message } } });

/** Writes that only keep the screen consistent and change nothing anyone else sees: answered as done. */
const HARMLESS_WRITES = [/^put \/users\/me\/preferences$/, /^post \/auth\/sync$/, /^patch \/users\/me$/];

/** The path without origin, base and query, plus every query value (from the URL and from `params`). */
export function parseRequest(req: DemoRequest): { method: string; path: string; query: Record<string, string> } {
  const method = (req.method ?? 'get').toLowerCase();
  const url = new URL(req.url ?? '/', 'http://demo.invalid');
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => { query[key] = value; });
  for (const [key, value] of Object.entries(req.params ?? {})) {
    if (value === undefined || value === null) continue;
    query[key] = value instanceof Date ? value.toISOString() : String(value);
  }
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return { method, path, query };
}

function user(stamp: string): AppUser {
  return {
    id: DEMO_USER_ID, email: DEMO_EMAIL, firebaseUid: DEMO_USER_ID, displayName: 'Visitante', isPremium: false,
    onboardingCompleted: true, theme: null, baseCurrency: 'BRL', locale: 'pt-BR', country: 'BR',
    createdAt: stamp, updatedAt: stamp,
  };
}

function household(stamp: string): Household {
  return { id: DEMO_HOUSEHOLD_ID, name: 'Casa de exemplo', role: 'OWNER', joinedAt: stamp, createdAt: stamp, updatedAt: stamp };
}

const dateOnly = (value: string | undefined): string | undefined => (value ? value.slice(0, 10) : undefined);

function authMe(w: DemoWorld): AuthMeUser {
  const stamp = `${w.today}T12:00:00.000Z`;
  return { id: DEMO_USER_ID, email: DEMO_EMAIL, firebaseUid: DEMO_USER_ID, createdAt: stamp, households: [household(stamp)] } as AuthMeUser;
}

function accountsList(w: DemoWorld): AccountsListResponse {
  return {
    // "Saldo desde" of the cash accounts (invented): the day their opening balance is from, as the server sends it
    accounts: w.accounts.map((a) => (DEMO_CASH_ACCOUNT_IDS.includes(String(a.id)) ? { ...a, openingBalanceDate: `${addMonths(w.month, -6)}-01T00:00:00.000Z` } : a)) as unknown as AccountsListResponse['accounts'],
    totals: [{ currency: 'BRL', amount: round2(w.accounts.reduce((s, a) => s + Number(a.balance), 0)) }],
  };
}


function page<T>(items: T[], query: Record<string, string>, fallbackLimit: number): { data: T[]; pagination: { nextCursor: string | null; hasMore: boolean; total: number } } {
  const limit = Math.max(1, Number(query.limit) || fallbackLimit);
  const start = Math.max(0, Number(query.cursor) || 0);
  const slice = items.slice(start, start + limit);
  const hasMore = start + limit < items.length;
  return { data: slice, pagination: { nextCursor: hasMore ? String(start + limit) : null, hasMore, total: items.length } };
}

/**
 * P48 ticket 02: one example of a purchase with a linked refund, so the seal ("estorno parcial") and both sides of the
 * link can be seen: the newest card purchase of R$ 20 or more, with a refund of a quarter of it. The refund is only in the
 * detail (`DEMO_REFUND_ID`), never in the lists, so no total of the demo changes.
 */
const DEMO_REFUND_ID = 'demo-estorno-exemplo';
function refundExample(world: DemoWorld): { purchase: DemoTransaction; refund: { id: string; amount: number; date: string; description: string } } | null {
  const purchase = world.transactions.find((t) => t.type === 'EXPENSE' && t.accountId === DEMO_CARD_ID && !t.paidByPerson && t.amount >= 20);
  if (!purchase) return null;
  const amount = Math.round(purchase.amount * 25) / 100;
  return { purchase, refund: { id: DEMO_REFUND_ID, amount, date: purchase.date, description: `Estorno: ${purchase.description}` } };
}

/**
 * P48 ticket 03: one example of an installment with a refund of the whole purchase: the next card purchase of R$ 20 or
 * more (after the one of ticket 02) is shown as installment 2/3 of a purchase of three times its amount, with a refund of
 * one installment's worth. Only labels and the detail change (`DEMO_INSTALLMENT_REFUND_ID` is never in the lists), so no
 * total of the demo changes.
 */
const DEMO_INSTALLMENT_REFUND_ID = 'demo-estorno-parcelada';
function installmentRefundExample(world: DemoWorld): { purchase: DemoTransaction; total: number; refund: { id: string; amount: number; date: string; description: string } } | null {
  const first = refundExample(world)?.purchase.id;
  const purchase = world.transactions.find((t) => t.type === 'EXPENSE' && t.accountId === DEMO_CARD_ID && !t.paidByPerson && t.amount >= 20 && t.id !== first);
  if (!purchase) return null;
  const total = Math.round(purchase.amount * 300) / 100;
  return { purchase, total, refund: { id: DEMO_INSTALLMENT_REFUND_ID, amount: purchase.amount, date: purchase.date, description: `Estorno: ${purchase.description}` } };
}

interface DemoRefundFields {
  refundedAmount?: number;
  refundableAmount?: number;
  purchaseTotal?: number;
  refundOfTransactionId: null;
  installmentId?: string;
  installmentNumber?: number;
  totalInstallments?: number;
}

/**
 * P48 ticket 01: what the server says about refunds on a row. A purchase of the household (an expense nobody else paid)
 * can be refunded in full, except the examples of tickets 02 and 03 (refundExample, installmentRefundExample); anything
 * else has nothing to refund.
 */
const withRefundFields = (world: DemoWorld) => <T extends DemoTransaction>(t: T): T & DemoRefundFields => {
  if (t.type !== 'EXPENSE') return { ...t, refundOfTransactionId: null };
  const parcel = installmentRefundExample(world);
  if (parcel?.purchase.id === t.id) {
    const refunded = parcel.refund.amount;
    return {
      ...t, refundOfTransactionId: null, installmentId: 'demo-parcelada', installmentNumber: 2, totalInstallments: 3,
      refundedAmount: refunded, refundableAmount: Math.round((parcel.total - refunded) * 100) / 100, purchaseTotal: parcel.total,
    };
  }
  const example = refundExample(world);
  const refunded = example?.purchase.id === t.id ? example.refund.amount : 0;
  return { ...t, refundOfTransactionId: null, refundedAmount: refunded, refundableAmount: t.paidByPerson ? 0 : Math.round((t.amount - refunded) * 100) / 100, purchaseTotal: t.amount };
};

/**
 * Credits on the card that are not purchases, one of each label (utils/cardCredit.ts): a credit marked as refund, the
 * bank's "Pagamento recebido" and "Desconto Antecipação". Only in the lists of the Extrato and of the invoice (and the
 * detail of each): they never enter the world, so no total of another screen moves. Invented values.
 */
function cardCredits(world: DemoWorld): Array<DemoTransaction & { isRefund?: boolean }> {
  const today = Number(world.today.slice(8, 10));
  const at = (day: number) => `${world.month}-${String(Math.min(day, today)).padStart(2, '0')}`;
  const stamp = `${world.today}T12:00:00.000Z`;
  const base = { householdId: DEMO_HOUSEHOLD_ID, type: 'INCOME' as const, accountId: DEMO_CARD_ID, paid: true, createdAt: stamp, updatedAt: stamp };
  return [
    { ...base, id: 'demo-credito-estorno', description: 'Livraria de exemplo', amount: 45.9, categoryName: CategoryName.ONLINE_SHOPPING, date: at(4), isRefund: true },
    { ...base, id: 'demo-credito-pagamento', description: 'Pagamento recebido', amount: 300, categoryName: CategoryName.OTHER_INCOME, date: at(3) },
    { ...base, id: 'demo-credito-desconto', description: 'Desconto Antecipação', amount: 2.35, categoryName: CategoryName.OTHER_INCOME, date: at(3) },
  ];
}

/** The world with the card credits, for the lists that show them (newest first, like the world). */
function withCardCredits(world: DemoWorld): DemoWorld {
  const transactions = [...world.transactions, ...cardCredits(world)].sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));
  return { ...world, transactions };
}

function filterTransactions(world: DemoWorld, query: Record<string, string>): DemoTransaction[] {
  const start = dateOnly(query.startDate);
  const end = dateOnly(query.endDate);
  const search = query.search?.toLowerCase();
  return world.transactions.filter((t) => {
    if (start && t.date < start) return false;
    if (end && t.date > end) return false;
    if (query.type && t.type !== query.type) return false;
    if (query.categoryName && t.categoryName !== query.categoryName) return false;
    if (query.accountId && t.accountId !== query.accountId && t.toAccountId !== query.accountId) return false;
    if (query.paid === 'false' && t.paid) return false; // only the occurrence waiting for its baixa is pending in the demo
    if (search && !t.description.toLowerCase().includes(search)) return false;
    return true;
  });
}

const sum = (items: Array<{ amount: number }>): number => round2(items.reduce((s, t) => s + t.amount, 0));
const inMonth = (t: DemoTransaction, key: string) => t.date.slice(0, 7) === key;

function summaryOf(lines: DemoTransaction[]): { totalIncome: number; totalExpense: number; balance: number } {
  const totalIncome = sum(lines.filter((t) => t.type === 'INCOME'));
  const totalExpense = sum(lines.filter((t) => t.type === 'EXPENSE'));
  return { totalIncome, totalExpense, balance: round2(totalIncome - totalExpense) };
}

/**
 * The month of the comparison as the server writes it: abbreviated, in the language of the account ("dez", "Dec").
 * The screen shows it as it comes; a 'YYYY-MM' key would show raw ("2026-12: 81% a menos que 2026-11").
 */
export function shortMonth(key: string, locale: AppLocale): string {
  const [y, m] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))).replace('.', '');
}

function overview(world: DemoWorld, key: string, locale: AppLocale): DashboardOverviewData {
  const month = world.transactions.filter((t) => inMonth(t, key) && t.paid);
  const previous = world.transactions.filter((t) => inMonth(t, addMonths(key, -1)) && t.paid);
  const summary = summaryOf(month);
  const cashSummary = summaryOf(month.filter((t) => t.accountId !== DEMO_CARD_ID));
  const before = summaryOf(previous);
  const change = (now: number, then: number) => (then ? round2(((now - then) / then) * 100) : 0);
  const trendOf = (c: number): 'up' | 'down' | 'stable' => (c > 2 ? 'up' : c < -2 ? 'down' : 'stable');
  const incomeChange = change(summary.totalIncome, before.totalIncome);
  const expenseChange = change(summary.totalExpense, before.totalExpense);
  const byCategory = new Map<string, { income: number; expense: number }>();
  for (const t of month) {
    if (t.type === 'TRANSFER') continue;
    const entry = byCategory.get(t.categoryName) ?? { income: 0, expense: 0 };
    if (t.type === 'INCOME') entry.income = round2(entry.income + t.amount);
    else entry.expense = round2(entry.expense + t.amount);
    byCategory.set(t.categoryName, entry);
  }
  const fixedKeys = new Set(DEMO_TEMPLATES.filter((t) => t.recurring && t.type === 'EXPENSE').map((t) => t.description));
  const fixed = sum(month.filter((t) => t.type === 'EXPENSE' && fixedKeys.has(t.description)));
  const variable = round2(summary.totalExpense - fixed);
  const total = fixed + variable || 1;
  const [y, m] = key.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const heat = Array.from({ length: days }, (_, i) => ({ day: i + 1, amount: sum(month.filter((t) => t.type === 'EXPENSE' && Number(t.date.slice(8, 10)) === i + 1)) }));
  const months = [addMonths(key, -2), addMonths(key, -1), key];
  let running = 0;
  return {
    summary,
    cashSummary,
    trend: { incomeChange, expenseChange, balanceChange: change(summary.balance, before.balance), incomeTrend: trendOf(incomeChange), expenseTrend: trendOf(expenseChange) },
    forecast: { predictedIncome: before.totalIncome, predictedExpense: before.totalExpense, predictedBalance: before.balance },
    categoryBreakdown: [...byCategory.entries()].map(([name, v]) => ({ name, income: v.income, expense: v.expense, total: round2(v.income + v.expense) })),
    monthlyComparison: months.map((k) => {
      const s = summaryOf(world.transactions.filter((t) => inMonth(t, k)));
      return { month: shortMonth(k, locale), income: s.totalIncome, expense: s.totalExpense };
    }),
    balanceEvolution: months.map((k) => {
      running = round2(running + summaryOf(world.transactions.filter((t) => inMonth(t, k))).balance);
      return { month: k, balance: running };
    }),
    fixedVsVariable: { fixed, variable, fixedPercentage: round2((fixed / total) * 100), variablePercentage: round2((variable / total) * 100) },
    budgetVsRealized: [],
    heatmap: { month: key, data: heat, total: sum(heat), daysInMonth: days },
  };
}

/** Watched categories of the month and their limits (invented). */
const WATCH_LIMITS: Partial<Record<CategoryName, number>> = {
  [CategoryName.GROCERIES]: 1300,
  [CategoryName.RESTAURANT]: 300,
  [CategoryName.ENTERTAINMENT]: 150,
};

function elapsedShare(world: DemoWorld, key: string): number {
  if (key < world.month) return 1;
  if (key > world.month) return 0;
  const [y, m] = key.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(world.today.slice(8, 10)) / days;
}

/**
 * What the month keeps. A closed month: what really came in minus what went out. The current month: the whole month
 * as the demo expects it (every line of the month happens), marked as an estimate; the money that came in so far alone
 * would look like a huge saving at the start of the month, when the salary is in and most bills are not.
 */
function savingsOf(world: DemoWorld, key: string): HomeSummaryData['savings'] {
  const base = { goalCents: 150000, accumulatedCents: 1820000 };
  if (key !== world.month) {
    const s = summaryOf(world.transactions.filter((t) => inMonth(t, key)));
    return { ...base, savedCents: Math.round(s.balance * 100), estimated: false };
  }
  const expected = DEMO_TEMPLATES.filter((t) => !t.skip?.includes(0)).reduce((sum, t) => sum + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
  return { ...base, savedCents: Math.round(expected * 100), estimated: true };
}

/** "Dinheiro em conta": the cash accounts of the demo, in cents (no investment, no card). */
function demoMoneyInAccountsCents(world: DemoWorld): number {
  return Math.round(world.accounts.filter((a) => DEMO_CASH_ACCOUNT_IDS.includes(String(a.id))).reduce((s, a) => s + Number(a.balance), 0) * 100);
}

/** "Dívida do cartão": the demo card has no parcels, so the debt is the invoice of the month (invented values). */
function demoCardDebt(world: DemoWorld): CardDebtData {
  const invoiceCents = Math.round(sum(invoiceLines(world.transactions, world.month)) * 100);
  const card = world.accounts.find((a) => a.id === DEMO_CARD_ID);
  return {
    totalCents: invoiceCents,
    currentInvoiceCents: invoiceCents,
    currentInvoiceAmountCents: invoiceCents,
    previousOpenCents: 0,
    installmentInvoices: 0,
    lastMonth: null,
    invoiceMonths: true,
    cards: [{ accountId: DEMO_CARD_ID, name: String(card?.name ?? ''), totalCents: invoiceCents, currentInvoiceCents: invoiceCents, currentInvoiceMonth: world.month, dueDate: invoiceWindow(world.month).dueDate, state: 'open' }],
  };
}

function home(world: DemoWorld, key: string): HomeSummaryData {
  const share = elapsedShare(world, key);
  const month = world.transactions.filter((t) => inMonth(t, key) && t.type === 'EXPENSE');
  const categories = Object.entries(WATCH_LIMITS).map(([categoryName, limit]) => {
    const paidCents = Math.round(sum(month.filter((t) => t.categoryName === categoryName)) * 100);
    const forecastCents = share > 0 ? Math.round(paidCents / share) : paidCents;
    const limitCents = limit * 100;
    const state: HomeSummaryData['watch']['categories'][number]['state'] =
      paidCents > limitCents ? 'over' : forecastCents > limitCents ? 'forecast' : 'ahead';
    const pacePercent = share > 0 ? Math.round((paidCents / limitCents / share) * 100) : null;
    return { categoryName, state, paidCents, forecastCents, limitCents, pacePercent };
  }).filter((c) => c.state !== 'ahead' || (c.pacePercent ?? 0) > 100);
  return { month: key, elapsedPercent: Math.round(share * 100), savings: savingsOf(world, key), watch: { items: [], categories }, moneyInAccountsCents: demoMoneyInAccountsCents(world), cardDebt: demoCardDebt(world) };
}

/**
 * The Fechamento of a month (P47 #07): the cash accounts with their balance, the card with its invoice, and a few pending
 * items to show what the screen is for (an entry waiting for its baixa, the open invoice, a capture to confirm). Nothing
 * is conferred in the demo. Every value is invented.
 */
function monthCloseScreen(world: DemoWorld, month: string): MonthCloseResponse {
  const card = world.accounts.find((a) => a.id === DEMO_CARD_ID);
  const invoice = round2(sum(invoiceLines(world.transactions, month)));
  const accounts = world.accounts
    .filter((a) => DEMO_CASH_ACCOUNT_IDS.includes(String(a.id)))
    .map((a) => {
      // The entries of the month still waiting for their baixa, as the server counts them (count and amount)
      const pending = world.transactions.filter((t) => t.accountId === a.id && !t.paid && inMonth(t, month) && t.date <= world.today);
      const blockers = pending.length > 0 ? [{ code: 'pending_entries' as const, count: pending.length, amount: round2(sum(pending)) }] : [];
      return { accountId: String(a.id), name: String(a.name), type: String(a.type), systemBalance: Number(a.balance), ok: blockers.length === 0, blockers, closing: null };
    });
  return {
    month,
    accounts,
    cards: card
      ? [{ accountId: DEMO_CARD_ID, name: String(card.name), invoiceTotal: invoice, state: 'open', reviewQueueCount: 0, ok: false, blockers: [{ code: 'invoice_open', count: 1 }], closing: null }]
      : [],
    general: { ok: false, blockers: [{ code: 'pending_captures', count: 1 }] },
    ok: false,
  };
}

function savingsScreen(world: DemoWorld, key: string): SavingsScreenData {
  const goals = demoGoals(world);
  const debt = demoCardDebt(world);
  const income = sum(world.transactions.filter((t) => inMonth(t, key) && t.type === 'INCOME'));
  return {
    month: key,
    savings: savingsOf(world, key),
    accumulated: {
      totalCents: 1820000 + Math.round(DEMO_PORTFOLIO_VALUE * 100) + Math.round(goals.reduce((sum, g) => sum + g.currentAmount, 0) * 100),
      goals: { cents: Math.round(goals.reduce((sum, g) => sum + g.currentAmount, 0) * 100), count: goals.length, inInvestmentsCount: 0 },
      investments: { cents: Math.round(DEMO_PORTFOLIO_VALUE * 100), estimated: false },
      otherAssets: { cents: 0, estimated: false },
      debt: { cents: debt.totalCents, totalCents: debt.totalCents, currentInvoiceCents: debt.currentInvoiceCents, installmentInvoices: 0, lastMonth: null },
    },
    income: { receivedCents: Math.round(income * 100), expectedCents: 900000 },
    confirmed: null,
    moneyInAccountsCents: demoMoneyInAccountsCents(world),
    cardDebt: debt,
  };
}

/** The income base of the ceilings: automatic, the habitual net salary of the demo (the freelance comes and goes). */
const DEMO_SALARY = DEMO_TEMPLATES.find((t) => t.key === 'salario')?.amount ?? 0;

function incomeBase(world: DemoWorld, key: string): IncomeBaseView {
  return {
    month: key,
    effective: DEMO_SALARY,
    source: 'automatic',
    automatic: { amount: DEMO_SALARY, salary: DEMO_SALARY, benefits: [] },
    manual: null,
    current: { amount: DEMO_SALARY, since: `${addMonths(world.month, -6)}-01` },
    suggestion: { amount: DEMO_SALARY },
    differs: false,
    history: [],
  };
}

/** Ceilings of the month: the watched categories of the Início with the same limits, and the fuel as 6% of the base. */
const SHARE_CEILINGS: Partial<Record<CategoryName, number>> = { [CategoryName.FUEL]: 6 };

function budgetSummary(world: DemoWorld, key: string): BudgetSummary {
  const month = world.transactions.filter((t) => inMonth(t, key) && t.type === 'EXPENSE');
  const fixed = Object.entries(WATCH_LIMITS).map(([name, limit]) => ({ name, limit: limit as number, share: null as number | null }));
  const shares = Object.entries(SHARE_CEILINGS).map(([name, pct]) => ({ name, limit: round2((DEMO_SALARY * (pct as number)) / 100), share: pct as number | null }));
  const budgets: BudgetSummary['budgets'] = [...fixed, ...shares].map(({ name, limit, share }) => {
    const spending = sum(month.filter((t) => t.categoryName === name));
    return {
      budgetId: `demo-budget-${name.toLowerCase()}`,
      categoryName: name as CategoryName,
      monthlyLimit: limit,
      limitForm: share === null ? 'fixed' : 'share',
      incomeSharePercent: share,
      spending,
      ownSpent: spending,
      measure: 'WHOLE',
      measured: spending,
      referenceAmount: null,
      month: addMonths(world.month, -2),
      endMonth: null,
      remaining: round2(limit - spending),
      percentage: limit ? round2((spending / limit) * 100) : 0,
      isOverBudget: spending > limit,
    };
  });
  const totalLimit = round2(budgets.reduce((s, b) => s + (b.monthlyLimit ?? 0), 0));
  const totalSpending = round2(budgets.reduce((s, b) => s + b.spending, 0));
  return { budgets, totalLimit, totalSpending, totalOwnSpending: totalSpending };
}

/**
 * The spending review of the month (P26): the streaming subscriptions as fixed charges to consider cutting, and the
 * categories with no ceiling that spent more than their average of the three months before.
 */
function review(world: DemoWorld, key: string): ReviewResponse {
  const subscriptions: ReviewSuggestion[] = DEMO_TEMPLATES.filter((t) => t.key === 'video' || t.key === 'musica').map((t) => {
    const monthlyCents = Math.round(t.amount * 100);
    return {
      kind: 'FIXED',
      key: `recurrence:demo-rec-${t.key}`,
      label: t.description,
      categoryName: t.categoryName,
      monthlyCents,
      yearlyCents: monthlyCents * 12,
      oneOffCents: null,
      transactionIds: world.transactions.filter((x) => x.description === t.description && inMonth(x, key)).map((x) => x.id),
      detail: { source: 'recurrence', recurrenceId: `demo-rec-${t.key}`, accountName: 'Cartão de crédito' },
    };
  });
  const withCeiling = new Set<string>([...Object.keys(WATCH_LIMITS), ...Object.keys(SHARE_CEILINGS)]);
  // Only months the demo has lines in: a month before its history would pull the average down to look like an increase.
  const before = [addMonths(key, -3), addMonths(key, -2), addMonths(key, -1)].filter((k) => world.transactions.some((t) => inMonth(t, k)));
  const spent = (name: string, k: string) =>
    Math.round(sum(world.transactions.filter((t) => t.type === 'EXPENSE' && t.categoryName === name && inMonth(t, k))) * 100);
  const names = [...new Set(world.transactions.filter((t) => t.type === 'EXPENSE').map((t) => t.categoryName as string))];
  const increases: ReviewSuggestion[] = names.filter((name) => !withCeiling.has(name)).flatMap((name) => {
    const currentCents = spent(name, key);
    const baselineCents = before.length ? Math.round(before.reduce((s, k) => s + spent(name, k), 0) / before.length) : 0;
    if (baselineCents <= 0 || currentCents <= baselineCents * 1.1) return [];
    const item: ReviewSuggestion = {
      kind: 'INCREASE',
      key: `category:${name}`,
      label: name,
      categoryName: name,
      monthlyCents: null,
      yearlyCents: null,
      oneOffCents: currentCents - baselineCents,
      transactionIds: [],
      detail: { currentCents, baselineCents, baselineMonths: before },
    };
    return [item];
  });
  const suggestions = [...increases, ...subscriptions];
  return {
    month: key,
    partial: key === world.month,
    suggestions,
    hiddenCount: 0,
    decisions: [],
    totals: {
      yearlyCents: suggestions.reduce((s, x) => s + (x.yearlyCents ?? 0), 0),
      oneOffCents: suggestions.reduce((s, x) => s + (x.oneOffCents ?? 0), 0),
      realizedCents: 0,
    },
  };
}

type FlowEvent = CashFlowEvent;

function cashFlow(world: DemoWorld, days: number): CashFlowResponse {
  const from = world.today;
  const to = addDays(from, days - 1);
  const events: FlowEvent[] = [];
  // P48 07: the next occurrence of each recurrence offers "Lançar a partir deste" (saving is refused, like every write)
  const launched = new Set<string>();
  for (let offset = 0; offset <= Math.ceil(days / 28) + 1; offset += 1) {
    const key = addMonths(world.month, offset);
    for (const t of DEMO_TEMPLATES) {
      if (t.accountId === DEMO_CARD_ID || t.paidBy) continue; // a bill another person pays leaves no account
      const [y, m] = key.split('-').map(Number);
      const date = `${key}-${String(Math.min(t.day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0')}`;
      if (date <= from || date > to) continue;
      const signed = t.type === 'INCOME' ? t.amount : -t.amount;
      events.push({
        date, description: t.description, amount: round2(signed), source: 'recurrence',
        certainty: t.recurring ? (t.type === 'INCOME' ? 'expected' : 'confirmed') : 'estimated',
        overdue: false, originalDate: date, sourceId: `demo-rec-${t.key}`, accountId: DEMO_CHECKING_ID, invoiceMonth: null,
        ...(t.recurring && !launched.has(t.key) && {
          launch: {
            kind: 'recurrence' as const, recurringId: `demo-rec-${t.key}`, dueDate: date, type: t.type,
            categoryName: t.categoryName, accountId: DEMO_CHECKING_ID, description: t.description, amount: t.amount,
          },
        }),
      });
      if (t.recurring) launched.add(t.key);
    }
    const invoiceKey = addMonths(world.month, offset - 1);
    const { dueDate, closingDate } = invoiceWindow(invoiceKey);
    if (dueDate > from && dueDate <= to) {
      const amount = sum(invoiceLines(world.transactions, invoiceKey));
      if (amount > 0) {
        events.push({
          date: dueDate, description: 'Fatura do cartão', amount: -amount, source: 'invoice',
          certainty: closingDate < from ? 'confirmed' : 'estimated', overdue: false, originalDate: dueDate,
          sourceId: `demo-fatura-${invoiceKey}`, accountId: DEMO_CHECKING_ID, invoiceMonth: invoiceKey,
        });
      }
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));
  const startingBalance = round2(world.accounts.filter((a) => DEMO_CASH_ACCOUNT_IDS.includes(String(a.id))).reduce((s, a) => s + Number(a.balance), 0));
  const byDay = new Map<string, FlowEvent[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  let balance = startingBalance;
  let lowest = { date: from, amount: startingBalance };
  let firstNegativeDate: string | null = null;
  const series = [...byDay.entries()].map(([date, list]) => {
    const inflow = round2(list.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0));
    const outflow = round2(-list.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0));
    const net = round2(inflow - outflow);
    balance = round2(balance + net);
    if (balance < lowest.amount) lowest = { date, amount: balance };
    if (balance < 0 && !firstNegativeDate) firstNegativeDate = date;
    return { date, events: list, inflow, outflow, net, endBalance: balance };
  });
  const balanceAt = (date: string) => {
    let b = startingBalance;
    for (const d of series) if (d.date <= date) b = d.endBalance;
    return b;
  };
  const income = events.find((e) => e.amount > 0);
  let spendable: { amount: number; lowestDate: string; balance: 'free' } | null = null;
  if (income) {
    let low = { date: from, amount: startingBalance };
    for (const d of series) if (d.date < income.date && d.endBalance < low.amount) low = { date: d.date, amount: d.endBalance };
    spendable = { amount: Math.max(0, low.amount), lowestDate: low.date, balance: 'free' };
  }
  return {
    currency: 'BRL',
    period: { from, to, days },
    startingBalance,
    allocated: 0,
    totalBalance: startingBalance,
    days: series,
    summary: {
      lowestBalance: lowest,
      firstNegativeDate,
      endingBalance: balance,
      balanceAfterDays: [7, 15, 30, 60, 90].filter((d) => d <= days).map((d) => ({ days: d, date: addDays(from, d), balance: balanceAt(addDays(from, d)) })),
      totalInflow: round2(series.reduce((s, d) => s + d.inflow, 0)),
      totalOutflow: round2(series.reduce((s, d) => s + d.outflow, 0)),
      eventCount: events.length,
      estimatedCount: events.filter((e) => e.certainty === 'estimated').length,
      overdueCount: 0,
      nextIncome: income ? { date: income.date, amount: income.amount, description: income.description } : null,
      spendableUntilNextIncome: spendable,
    },
    unassignedInvoices: [],
  };
}

/** P45: the month forecast of the demonstration, from the same fictitious events as its cash flow (salary, bills, invoices). */
function monthForecast(world: DemoWorld, from: string, months: number): MonthForecastResponse {
  const events = cashFlow(world, 400).days.flatMap((d) => d.events);
  const keys = Array.from({ length: months }, (_, i) => addMonths(from, i));
  const lineOf = (e: FlowEvent): ForecastLine => ({
    kind: e.source === 'invoice' ? 'invoice' : e.amount > 0 ? (e.sourceId === 'demo-rec-salario' ? 'salary' : 'income') : 'recurrence',
    description: e.description,
    date: e.date,
    amount: Math.abs(e.amount),
    certainty: e.certainty,
    sourceId: e.sourceId ?? null,
    invoiceMonth: e.invoiceMonth ?? null,
    inTotal: true,
  });
  const block = (lines: ForecastLine[]) => ({ total: round2(lines.reduce((s, l) => s + l.amount, 0)), lines });
  const empty = { total: 0, lines: [] };
  return {
    currency: 'BRL',
    from,
    months: keys.map((month): MonthForecast => {
      const inMonth = events.filter((e) => e.date.slice(0, 7) === month);
      // fictitious settlements with people, in the current month only: what a friend paid back and what was paid to another
      const settlement = (amount: number): ForecastLine => ({ kind: 'settlement', description: '', date: null, amount, certainty: 'confirmed', sourceId: null, invoiceMonth: null, inTotal: true });
      const current = month === world.month;
      const receive = block([...(current ? [settlement(150)] : []), ...inMonth.filter((e) => e.amount > 0).map(lineOf)]);
      const pay = block([...(current ? [settlement(60)] : []), ...inMonth.filter((e) => e.amount < 0).map(lineOf)]);
      return {
        month, receive, pay, save: empty, leftover: round2(receive.total - pay.total), afterSaving: round2(receive.total - pay.total),
        posted: { income: 0, expense: 0 }, paidByOthers: empty, unassignedInvoices: [],
      };
    }),
  };
}

const SUBSCRIPTION_KEYS = ['video', 'musica', 'academia'];

function invoice(world: DemoWorld, key: string, query: Record<string, string>): DemoResponse {
  const lines = invoiceLines(world.transactions, key);
  const { closingDate, dueDate, from } = invoiceWindow(key);
  const payments = world.transactions.filter((t) => t.toAccountId === DEMO_CARD_ID && t.date === dueDate);
  const currentExpenses = sum(lines);
  const currentPayments = sum(payments);
  const previousBalance = 0;
  const total = round2(previousBalance + currentExpenses - currentPayments);
  const state = closingDate >= world.today ? 'open' : currentPayments >= currentExpenses ? 'paid' : 'closed';
  const posted = new Set(lines.map((t) => t.description));
  const forecastItems = state === 'open'
    ? DEMO_TEMPLATES.filter((t) => SUBSCRIPTION_KEYS.includes(t.key) && !posted.has(t.description)).map((t) => ({
      recurringTransactionId: `demo-rec-${t.key}`, description: t.description, categoryName: t.categoryName,
      date: from, amount: t.amount, followsLastAmount: false,
    }))
    : [];
  const forecastTotal = sum(forecastItems);
  // The card credits of the window show in the list (display only: the totals stay those of the purchases)
  const credits = cardCredits(world).filter((t) => t.date >= from && t.date <= closingDate);
  const paged = page([...lines, ...credits].sort((a, b) => b.date.localeCompare(a.date)), query, 25);
  const data = {
    invoiceTransactions: paged.data,
    paymentTransactions: payments,
    currentExpenses,
    currentPayments,
    total,
    previousBalance,
    isPaid: state === 'paid',
    statementTotal: currentExpenses,
    outstandingFromPrevious: 0,
    debtTotal: total,
    remainingToPay: total,
    previousOpenAmount: 0,
    closingDate,
    dueDate,
    state,
    forecast: { applicable: state === 'open', items: forecastItems, total: forecastTotal, expectedClosingTotal: round2(currentExpenses + forecastTotal) },
  } satisfies CreditCardInvoiceResponse & Record<string, unknown>;
  return ok(data, { pagination: paged.pagination });
}

function commitment(world: DemoWorld, months: number, pastCount = 0): CardCommitmentResponse {
  const subscriptions = sum(DEMO_TEMPLATES.filter((t) => SUBSCRIPTION_KEYS.includes(t.key)));
  const expectedIncome = sum(DEMO_TEMPLATES.filter((t) => t.recurring && t.type === 'INCOME'));
  const list = Array.from({ length: months }, (_, i) => {
    const key = addMonths(world.month, i);
    const { closingDate, dueDate } = invoiceWindow(key);
    const posted = i === 0 ? sum(invoiceLines(world.transactions, key)) : 0;
    const forecast = i === 0 ? 0 : subscriptions;
    const expectedTotal = round2(posted + forecast);
    return {
      month: key, closingDate, dueDate, state: i === 0 ? 'open' : 'future', posted, postedInstallments: 0, postedRecurrences: 0,
      postedPurchases: posted, forecast, expectedTotal, expectedIncome, incomeShare: round2(expectedTotal / expectedIncome),
    };
  });
  const totalOf = (field: 'posted' | 'forecast' | 'expectedTotal' | 'expectedIncome') => round2(list.reduce((s, m) => s + m[field], 0));
  const expectedTotal = totalOf('expectedTotal');
  const income = totalOf('expectedIncome');
  // P47 #03: the invoices before the current one, from the invented purchases of those months (an empty month is no invoice)
  const past = Array.from({ length: pastCount }, (_, i) => addMonths(world.month, i - pastCount))
    .map((key) => ({ month: key, total: round2(sum(invoiceLines(world.transactions, key))), state: 'paid', past: true as const }))
    .filter((p) => p.total > 0);
  return {
    accountId: DEMO_CARD_ID,
    ...(pastCount > 0 ? { past } : {}),
    months: list,
    totals: {
      posted: totalOf('posted'), postedInstallments: 0, postedRecurrences: 0, postedPurchases: totalOf('posted'),
      forecast: totalOf('forecast'), expectedTotal, expectedIncome: income, incomeShare: round2(expectedTotal / income),
    },
  };
}

function recurring(world: DemoWorld, query: Record<string, string>): RecurringTransaction[] {
  const stamp = `${world.today}T12:00:00.000Z`;
  // `type` is the server's filter (the Início asks for the income ones to know whether there is any income)
  const list = DEMO_TEMPLATES.filter((t) => (t.recurring || SUBSCRIPTION_KEYS.includes(t.key)) && (!query.type || t.type === query.type)).map((t) => {
    const thisMonth = `${world.month}-${String(t.day).padStart(2, '0')}`;
    const nextRunAt = thisMonth > world.today ? thisMonth : `${addMonths(world.month, 1)}-${String(t.day).padStart(2, '0')}`;
    return {
      id: `demo-rec-${t.key}`, householdId: DEMO_HOUSEHOLD_ID, description: t.description, amount: t.amount, categoryName: t.categoryName,
      accountId: t.accountId ?? DEMO_CHECKING_ID, ...(t.paidBy && { paidByPerson: t.paidBy }), frequency: RecurrenceFrequency.MONTHLY, startDate: `${addMonths(world.month, -2)}-01`, nextRunAt, isActive: true,
      lastOccurrenceDate: nextRunAt, competenceOffsetMonths: null, defaultShares: [], createdAt: stamp, updatedAt: stamp,
    };
  });
  return query.isActive === 'false' ? [] : list;
}

export interface DemoRoute {
  /** The route as the app calls it, with every parameter as ":p" (the form tests/t109_demo_guard.mts compares). */
  pattern: string;
  /** A request the demo answers with 200 (tests/t109_demo_guard.mts). */
  sample: string;
  answer: (world: DemoWorld, query: Record<string, string>, params: string[], locale: AppLocale) => DemoResponse;
}

const stampOf = (w: DemoWorld) => `${w.today}T12:00:00.000Z`;

/** Every route the demo answers. A screen of the five tabs that reads a new route needs it here (tests/t109). */
export const DEMO_ROUTES: DemoRoute[] = [
  { pattern: '/users/me', sample: '/users/me', answer: (w) => ok(user(stampOf(w))) },
  { pattern: '/auth/me', sample: '/auth/me', answer: (w) => ok(authMe(w)) },
  { pattern: '/households', sample: '/households', answer: (w) => ok([household(stampOf(w))]) },
  { pattern: '/categories', sample: '/categories', answer: () => ok([]) },
  { pattern: '/accounts', sample: '/accounts', answer: (w) => ok(accountsList(w)) },
  {
    pattern: '/accounts/summary',
    sample: '/accounts/summary',
    answer: (w) => ok({
      totalBalance: round2(w.accounts.filter((a) => DEMO_CASH_ACCOUNT_IDS.includes(String(a.id))).reduce((s, a) => s + Number(a.balance), 0)),
      accountsByType: {},
      moneyInAccountsCents: demoMoneyInAccountsCents(w),
      cardDebt: demoCardDebt(w),
    }),
  },
  { pattern: '/accounts/available', sample: '/accounts/available', answer: (w) => ok({ accounts: w.accounts, hasPersonalAccounts: false }) },
  {
    pattern: '/transactions',
    sample: '/transactions',
    answer: (w, q) => {
      const p = page<Transaction>(filterTransactions(withCardCredits(w), q).map(withRefundFields(w)), q, 25);
      return ok(p.data, { pagination: p.pagination });
    },
  },
  {
    // P48 ticket 01: the detail of an entry (refund block; no capture location in the demo)
    pattern: '/transactions/:p',
    sample: '/transactions/demo-exemplo',
    answer: (w, _q, [id]) => {
      // Only the demo's own entries; `demo-exemplo` (the sample of the guard t109) is the newest purchase
      if (!id.startsWith('demo-')) return fail(404, 'DEMO_NOT_AVAILABLE', 'Esta parte não está na demonstração.');
      const example = refundExample(w);
      const parcel = installmentRefundExample(w);
      // P48 tickets 02 and 03: the refund of an example, linked to its purchase (only in the detail)
      const linkedExample = id === DEMO_REFUND_ID ? example : id === DEMO_INSTALLMENT_REFUND_ID ? parcel : null;
      if (linkedExample) {
        const { purchase, refund } = linkedExample;
        const detail: Transaction = {
          ...withRefundFields(w)({ ...purchase, id: refund.id, type: 'INCOME', amount: refund.amount, description: refund.description }),
          isRefund: true,
          refundOfTransactionId: purchase.id,
          refundedAmount: 0,
          refundableAmount: 0,
          refunds: [],
          refundOf: { id: purchase.id, amount: purchase.amount, date: purchase.date, description: purchase.description },
          captureLocation: null,
        };
        return ok(detail);
      }
      const row = id === 'demo-exemplo' ? w.transactions.find((t) => t.type === 'EXPENSE') : withCardCredits(w).transactions.find((t) => t.id === id);
      if (!row) return fail(404, 'TRANSACTION_NOT_FOUND', 'Lançamento não encontrado');
      const fields = withRefundFields(w)(row);
      const refunds = example?.purchase.id === row.id ? [example.refund] : parcel?.purchase.id === row.id ? [parcel.refund] : [];
      const detail: Transaction = { ...fields, refundableAmount: fields.refundableAmount ?? 0, refundedAmount: fields.refundedAmount ?? 0, refunds, refundOf: null, captureLocation: null };
      return ok(detail);
    },
  },
  {
    pattern: '/transactions/credit-cards/:p/invoice/:p',
    sample: `/transactions/credit-cards/${DEMO_CARD_ID}/invoice/2026-12`,
    answer: (w, q, [card, month]) =>
      card === DEMO_CARD_ID && /^\d{4}-\d{2}$/.test(month) ? invoice(w, month, q) : fail(404, 'NOT_FOUND', 'Cartão não encontrado'),
  },
  {
    pattern: '/transactions/credit-cards/:p/commitment',
    sample: `/transactions/credit-cards/${DEMO_CARD_ID}/commitment`,
    answer: (w, q) => ok(commitment(w, Math.min(12, Math.max(1, Number(q.months) || 6)), Math.min(6, Math.max(0, Number(q.past) || 0)))),
  },
  { pattern: '/budgets', sample: '/budgets', answer: () => ok([]) },
  { pattern: '/budgets/summary', sample: '/budgets/summary', answer: (w, q) => ok(budgetSummary(w, q.month || w.month)) },
  { pattern: '/budgets/income-base', sample: '/budgets/income-base', answer: (w, q) => ok(incomeBase(w, q.month || w.month)) },
  { pattern: '/review', sample: '/review', answer: (w, q) => ok(review(w, q.month || w.month)) },
  { pattern: '/recurring-transactions', sample: '/recurring-transactions', answer: (w, q) => ok(recurring(w, q)) },
  { pattern: '/savings-goals', sample: '/savings-goals', answer: (w) => ok(demoGoals(w)) },
  { pattern: '/savings-goals/summary', sample: '/savings-goals/summary', answer: (w) => ok(demoGoalsSummary(w)) },
  { pattern: '/investments/portfolio', sample: '/investments/portfolio', answer: (w) => ok(demoPortfolio(w)) },
  { pattern: '/investments/portfolio/evolution', sample: '/investments/portfolio/evolution', answer: (w) => ok(demoEvolution(w)) },
  {
    pattern: '/investments/income',
    sample: '/investments/income',
    answer: (w, q) => {
      const months = Math.min(36, Math.max(1, Number(q.months) || 12));
      const from = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.from ?? '') ? q.from : addMonths(w.month, -(months - 1));
      return ok(demoIncomeSummary(w, from, months));
    },
  },
  { pattern: '/investments/portfolio/benchmarks', sample: '/investments/portfolio/benchmarks', answer: (w) => ok(demoBenchmarks(w)) },
  {
    pattern: '/investments/accounts/:p/positions',
    sample: `/investments/accounts/${DEMO_BROKER_ID}/positions`,
    answer: (w, _q, [account]) => (account === DEMO_BROKER_ID ? ok(demoAccountPositions(w)) : fail(404, 'NOT_FOUND', 'Conta não encontrada')),
  },
  {
    pattern: '/investments/positions/:p',
    sample: '/investments/positions/demo-pos-cdb',
    answer: (w, _q, [id]) => {
      const detail = demoPositionDetail(w, id);
      return detail ? ok(detail) : fail(404, 'NOT_FOUND', 'Posição não encontrada');
    },
  },
  {
    pattern: '/investments/positions/:p/analysis',
    sample: '/investments/positions/demo-pos-fii/analysis',
    answer: (w, _q, [id]) => {
      const analysis = demoPositionAnalysis(w, id);
      return analysis ? ok(analysis) : fail(404, 'NOT_FOUND', 'Posição não encontrada');
    },
  },
  { pattern: '/captures/count', sample: '/captures/count', answer: (w, q) => ok(demoCapturesCount(w, q)) },
  { pattern: '/captures', sample: '/captures', answer: (w, q) => ok(demoCaptures(w, q), { pagination: { nextCursor: null, hasMore: false } }) },
  { pattern: '/open-finance/balances', sample: '/open-finance/balances', answer: () => ok({ balances: [] }) },
  {
    pattern: '/open-finance/cards',
    sample: '/open-finance/cards',
    // A purchase of the example card that only the bank lists (invented), so the "Ignorar" button has something to show.
    answer: (w) =>
      ok({
        cards: [
          {
            prumoAccountId: DEMO_CARD_ID,
            accountName: 'Cartão de crédito',
            blocked: null,
            card: { bankBalanceCents: null, prumoBalanceCents: null, bankLimitCents: null, bankAvailableCents: null, prumoLimitCents: null, closeDate: null, dueDate: null },
            bills: [],
            installments: {
              matched: 4,
              waiting: 0,
              awaitingBank: 0,
              refunded: 0,
              divergences: [
                { kind: 'ONLY_BANK', description: 'Loja Exemplo', number: 2, total: 3, amountCents: 12990, prumoMonth: null, bankMonth: addMonths(w.month, 1), transactionId: null },
                { kind: 'ONLY_BANK', description: 'Loja Exemplo', number: 3, total: 3, amountCents: 12990, prumoMonth: null, bankMonth: addMonths(w.month, 2), transactionId: null },
              ],
            },
          },
        ],
      }),
  },
  { pattern: '/open-finance/investments', sample: '/open-finance/investments', answer: () => ok({ accounts: [] }) },
  { pattern: '/dashboard/overview', sample: '/dashboard/overview', answer: (w, q, _p, locale) => ok(overview(w, q.month || w.month, locale)) },
  { pattern: '/dashboard/home', sample: '/dashboard/home', answer: (w, q) => ok(home(w, q.month || w.month)) },
  { pattern: '/dashboard/savings', sample: '/dashboard/savings', answer: (w, q) => ok(savingsScreen(w, q.month || w.month)) },
  // P47 #09: the inner screens (Patrimônio, Renda and its calendar, the groups of Gastos)
  { pattern: '/dashboard/net-worth', sample: '/dashboard/net-worth', answer: (w, q) => ok(demoNetWorth(w, [6, 12, 24].includes(Number(q.months)) ? Number(q.months) : 12)) },
  { pattern: '/payroll/employments', sample: '/payroll/employments', answer: (w, q) => ok(q.personId && q.personId !== DEMO_ME_ID ? [] : demoEmployments(w)) },
  // The detail of the sample job (the Renda opens it on a tap)
  {
    pattern: '/payroll/employments/:p',
    sample: `/payroll/employments/${DEMO_JOB_ID}`,
    answer: (w, _q, [id]) => (id === DEMO_JOB_ID ? ok(demoEmployments(w)[0]) : fail(404, 'NOT_FOUND', 'Trabalho não encontrado')),
  },
  {
    pattern: '/payroll/employments/:p/events',
    sample: `/payroll/employments/${DEMO_JOB_ID}/events`,
    answer: (w, q, [id]) => (id === DEMO_JOB_ID ? ok(demoPayrollEvents(w, q.from, q.to).employments[0]) : fail(404, 'NOT_FOUND', 'Trabalho não encontrado')),
  },
  { pattern: '/payroll/events', sample: '/payroll/events', answer: (w, q) => ok(q.personId && q.personId !== DEMO_ME_ID ? { ...demoPayrollEvents(w, q.from, q.to), employments: [] } : demoPayrollEvents(w, q.from, q.to)) },
  { pattern: '/category-groups', sample: '/category-groups', answer: () => ok(demoCategoryGroups()) },
  // P47 #09: no phone in the demo: the panels of Ajustes show their empty state, not a load error. P50 08: one invented
  // bank connection, so Ajustes > Open Finance shows the time of the bank data (on the tap of the sync line).
  { pattern: '/devices', sample: '/devices', answer: () => ok([]) },
  { pattern: '/captures/account-rules', sample: '/captures/account-rules', answer: () => ok([]) },
  { pattern: '/captures/card-rules', sample: '/captures/card-rules', answer: () => ok([]) },
  { pattern: '/open-finance/links', sample: '/open-finance/links', answer: (w) => ok({ items: demoOpenFinanceLinks(w) }) },
  { pattern: '/open-finance/savings', sample: '/open-finance/savings', answer: () => ok({ savings: [] }) },
  { pattern: '/dashboard/month-close', sample: '/dashboard/month-close', answer: (w, q) => ok(monthCloseScreen(w, /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? '') ? q.month : w.month)) },
  {
    pattern: '/dashboard/cash-flow',
    sample: '/dashboard/cash-flow',
    answer: (w, q) => ok(cashFlow(w, Math.min(180, Math.max(1, Number(q.days) || 30)))),
  },
  {
    pattern: '/dashboard/month-forecast',
    sample: '/dashboard/month-forecast',
    answer: (w, q) => ok(monthForecast(w, /^\d{4}-(0[1-9]|1[0-2])$/.test(q.from ?? '') ? q.from : w.month, Math.min(12, Math.max(1, Number(q.months) || 12)))),
  },
  { pattern: '/people', sample: '/people', answer: () => ok(demoPeople()) },
  { pattern: '/people/balances', sample: '/people/balances', answer: (w, q) => ok(demoPeopleBalances(w, /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? '') ? q.month : undefined)) },
  {
    pattern: '/people/:p/months',
    sample: '/people/demo-pessoa-julia/months',
    answer: (w, _q, [id]) => ok(demoMonths(w, id)),
  },
  { pattern: '/notifications/unread/count', sample: '/notifications/unread/count', answer: () => ok({ count: 0 }) },
  { pattern: '/notifications', sample: '/notifications', answer: () => ok([]) },
];

const OUTSIDE_TABS = 'tela fora das cinco abas da demonstração';
const NO_DEVICE = 'aparelhos, regras e estudo da captura do celular: não há celular na demonstração';
const INVEST = 'carteira de investimentos: fora da demonstração por enquanto';
const PEOPLE = 'pessoas e acertos: a casa de exemplo não divide gastos';
const EDIT = 'detalhe de um item para editar: a demonstração não salva nada';
const OPEN_FINANCE = 'Open Finance: sem banco conectado na demonstração';

/**
 * Routes the app calls that the demo does not answer (they get "Esta parte não está na demonstração"), each with why.
 * A route the app stops calling must leave this list (tests/t109_demo_guard.mts).
 */
export const OUTSIDE_DEMO: Record<string, string> = {
  '/accounts/:p': EDIT,
  '/accounts/:p/valuations': 'histórico de valor de uma conta de investimento: fora da demonstração',
  '/budgets/:p': EDIT,
  '/captures/:p/payment-options': NO_DEVICE,
  '/captures/possible-matches': NO_DEVICE,
  '/captures/study': NO_DEVICE,
  '/categories/:p': EDIT,
  '/categories/:p/stats': OUTSIDE_TABS,
  '/dashboard/income-split': OUTSIDE_TABS,
  '/dashboard/spending-by-method': 'gastos por forma de pagamento: tela fora das cinco abas',
  '/households/:p': 'configuração da casa: a casa de exemplo não se edita',
  '/households/:p/invites': 'convites da casa: a casa de exemplo não convida ninguém',
  '/households/:p/members': 'membros da casa: a casa de exemplo não convida ninguém',
  '/investments/allocation': INVEST,
  '/investments/allocation/contribution': INVEST,
  '/investments/allocation/contributions': INVEST,
  '/investments/portfolio/income': INVEST,
  '/investments/positions/:p/rating': INVEST,
  '/investments/rating-questions': INVEST,
  '/investments/study': INVEST,
  '/notifications/:p': EDIT,
  '/open-finance/investments/income': OPEN_FINANCE,
  '/people/:p/settlements': PEOPLE,
  '/recurring-transactions/:p': EDIT,
  '/recurring-transactions/due': 'recorrências a lançar: a demonstração não lança nada',
  '/review/reductions': 'revisão de gastos: tela fora das cinco abas',
  '/savings-goals/:p': EDIT,
  '/savings-goals/:p/contributions': 'aportes de uma meta: tela de metas fora da demonstração',
  '/transactions/:p/shares': PEOPLE,
  '/transactions/:p/splits': PEOPLE,
  '/transactions/by-category': OUTSIDE_TABS,
  '/transactions/heatmap': OUTSIDE_TABS,
  '/transactions/import/card-ofx/review-queue': 'importação de OFX: a demonstração não importa nada',
  '/transactions/monthly-recap': 'resumo mensal do computador: aparece só no último dia do mês',
  '/transactions/summary': OUTSIDE_TABS,
};

function compileRoute(pattern: string): RegExp {
  const body = pattern
    .split('/')
    .map((part) => (part === ':p' ? '([^/]+)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${body}$`);
}

const COMPILED = DEMO_ROUTES.map((route) => ({ route, regex: compileRoute(route.pattern) }));

/** Answers one request of the demo at `now`. */
/** P50 08: the invented bank connection of the demo, read by the import today a little after the bank updated. */
function demoOpenFinanceLinks(w: DemoWorld): LinksItem[] {
  const itemId = 'dddddddd-0000-4000-8000-0000000000e8';
  return [
    {
      itemId,
      error: null,
      accounts: [
        {
          id: 'demo-pluggy-conta',
          itemId,
          type: 'BANK',
          subtype: 'CHECKING_ACCOUNT',
          name: 'Conta corrente',
          marketingName: 'Banco Exemplo',
          number: '00000-1',
          balance: null,
          currencyCode: 'BRL',
          accountId: DEMO_CHECKING_ID,
        },
      ],
      orphanLinks: [],
      lastSyncAt: `${w.today}T12:04:00.000Z`,
      lastError: null,
      lastErrorCode: null,
      bankUpdatedAt: `${w.today}T11:12:00.000Z`,
    },
  ];
}

export function handleDemoRequest(req: DemoRequest, now: Date, locale: AppLocale = currentLocale()): DemoResponse {
  const { status, body } = answerDemoRequest(req, now, locale);
  return { status, body: localizeDemo(body, locale) };
}

function answerDemoRequest(req: DemoRequest, now: Date, locale: AppLocale): DemoResponse {
  const { method, path, query } = parseRequest(req);
  // P48 04/05: the preview of a card purchase that gets another number of installments answers (saving it is refused below)
  const planOf = method === 'put' ? path.match(/^\/transactions\/([^/]+)\/installment-plan$/) : null;
  if (planOf) {
    const world = buildWorld(now);
    // P48 05: the installment 2/3 of the demo (the example of ticket 03) is planned from its whole series
    const parcel = installmentRefundExample(world);
    const series = parcel?.purchase.id === planOf[1] ? { installmentNumber: 2, totalInstallments: 3, total: parcel.total } : undefined;
    // P48 06: the state and total of each invoice come from the demo's own invoice answer (paid, closed or open)
    const invoiceOf = (month: string) => {
      const data = (invoice(world, month, {}).body as { data: { state: 'open' | 'closed' | 'paid'; statementTotal: number } }).data;
      return { state: data.state, statementTotal: data.statementTotal };
    };
    const answer = demoInstallmentPlan(world, planOf[1], req.data, series, invoiceOf);
    if ('plan' in answer) return ok(answer.plan);
    if (answer.code !== 'DEMO_READ_ONLY') return fail(answer.status, answer.code, 'Esta parte não está na demonstração.');
  }
  // P50 09: the card invoice OFX only checks; the demo answers an invented check, and closing it writes nothing
  if (method === 'post' && path === '/transactions/import/card-ofx/preview') return ok(demoCardOfxCheckPreview(buildWorld(now)));
  if (method === 'post' && path === '/transactions/import/card-ofx/confirm' && isRefsOnlyConfirm(req.data)) return ok(DEMO_CARD_OFX_REFS_ONLY);
  if (method !== 'get' && method !== 'head') {
    if (HARMLESS_WRITES.some((rule) => rule.test(`${method} ${path}`))) {
      // The app keeps what these answer as the user: answer the demo user, or the welcome tour would open.
      return ok(path.startsWith('/users/me') ? user(`${now.toISOString().slice(0, 10)}T12:00:00.000Z`) : {});
    }
    return fail(403, 'DEMO_READ_ONLY', DEMO_READ_ONLY_MESSAGE);
  }
  const world = buildWorld(now);
  for (const { route, regex } of COMPILED) {
    const match = path.match(regex);
    if (match) return route.answer(world, query, match.slice(1), locale);
  }
  return fail(404, 'DEMO_NOT_AVAILABLE', 'Esta parte não está na demonstração.');
}

/**
 * P46 #06: one pending capture of example, a purchase with an invented location ("Perto de: Rua de Exemplo, Centro"),
 * so the visitor sees what the location of a capture is. The point is in the middle of the Atlantic: never a real place.
 * The pending tab (and a list without a status) has it; the other tabs stay empty. Confirming it is refused like every
 * write of the demo.
 */
/**
 * P50 ticket 01: the example capture arrived DEMO_CAPTURE_AGE_DAYS days ago, so the Início and the Extrato show the line
 * of the Caixa over the limit (more than 2 days). Same count as before; captures are in no balance nor total.
 */
const DEMO_CAPTURE_AGE_DAYS = 3;

function demoCapturesCount(w: DemoWorld, q: Record<string, string>): { count: number; backlog?: CaptureBacklog } {
  const count = demoCaptures(w, q).length;
  if (q.status && q.status !== 'PENDING') return { count };
  return { count, backlog: { pending: count, oldestWaitingDays: count > 0 ? DEMO_CAPTURE_AGE_DAYS : null, overLimit: count > 0 } };
}

function demoCaptures(w: DemoWorld, q: Record<string, string>): CaptureItem[] {
  if (q.status && q.status !== 'PENDING') return [];
  const postedAt = `${addDays(w.today, -DEMO_CAPTURE_AGE_DAYS)}T12:00:00.000Z`;
  return [{
    id: 'demo-captura-padaria',
    package: 'com.nu.production',
    title: 'Compra no crédito aprovada',
    text: 'Compra de R$ 23,75 APROVADA em PADARIA EXEMPLO para o cartão com final 0000.',
    postedAt,
    status: 'PENDING',
    parsed: null,
    transactionId: null,
    suggestion: { type: 'EXPENSE', accountId: DEMO_CARD_ID, categoryName: CategoryName.FOOD, amount: 23.75, description: 'Padaria Exemplo', date: postedAt },
    transferPair: null,
    mayPayBills: false,
    location: { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: postedAt, address: 'Rua de Exemplo, Centro' },
  }, demoBankCardCapture(w), demoBankInstallmentsCapture(w), demoMergedCapture(w), demoMergedPixCapture(w), ...demoBankRefundCapture(w), ...demoBankAdjustCaptures(w)];
}

/**
 * P50 ticket 06: "O banco mostra diferente", invented. Two card purchases of the demo already in the books (paid in cash,
 * not taken by the other examples): the bank shows the first in 2x (the dialog asks the demo's preview of P48 04) and the
 * second with R$ 2,30 more. Applying or keeping is refused like every write of the demo. None when the demo lacks them.
 */
function demoBankAdjustCaptures(w: DemoWorld): CaptureItem[] {
  const refunded = (demoBankRefundCapture(w)[0]?.parsed as { refundOf?: { transactionId: string } } | undefined)?.refundOf?.transactionId;
  const takenIds = new Set([refundExample(w)?.purchase.id, installmentRefundExample(w)?.purchase.id, refunded]);
  const plain = w.transactions.filter(
    (t) => t.type === 'EXPENSE' && t.accountId === DEMO_CARD_ID && !t.paidByPerson && t.paid !== false && !t.recurringTransactionId && t.amount >= 20 && !takenIds.has(t.id) && canReplanInstallments(t, 'CREDIT'),
  );
  const sorted = [...plain].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  // P50 14: the item in installments is a purchase whose total is 1 cent off N equal installments of the bank (89,90 in
  // 3 x 29,97 = 89,91), so the demo shows the adjustment; without one, 2x of the plain division as before
  const oneCentOff = (t: (typeof sorted)[number]) => {
    const cents = Math.round(t.amount * 100);
    for (let n = 2; n <= 12; n++) for (const total of [cents + 1, cents - 1]) if (total % n === 0) return { n, each: total / n };
    return null;
  };
  const first = sorted.find((t) => oneCentOff(t) !== null) ?? sorted[0];
  const second = sorted.find((t) => t !== first);
  if (!first || !second) return [];
  const postedAt = `${addDays(w.today, -1)}T17:00:00.000Z`;
  const prumoOf = (t: typeof first) => ({ amountCents: Math.round(t.amount * 100), date: t.date.slice(0, 10), description: t.description });
  const totalCents = Math.round(first.amount * 100);
  const off = oneCentOff(first);
  const count = off?.n ?? 2;
  const bankInstallment = off?.each ?? Math.ceil(totalCents / 2);
  const bankTotal = off ? bankInstallment * count : totalCents;
  const bankInstallmentOf = off ? { installmentAmountCents: bankInstallment } : {};
  const otherCents = Math.round(second.amount * 100) + 230;
  const item = (id: string, cents: number, description: string, parsed: Record<string, unknown>, extra: Record<string, unknown> = {}): CaptureItem => ({
    id,
    package: 'open-finance',
    title: 'Open Finance',
    text: description,
    postedAt,
    status: 'PENDING',
    parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: cents, amount: cents / 100, description, merchant: description, accountId: DEMO_CARD_ID, source: 'open-finance', ...parsed },
    transactionId: null,
    suggestion: { type: 'EXPENSE', accountId: DEMO_CARD_ID, categoryName: null, amount: cents / 100, description, date: postedAt, ...extra } as CaptureItem['suggestion'],
    transferPair: null,
    mayPayBills: false,
    location: null,
  });
  return [
    item('demo-captura-banco-em-2x', bankTotal, first.description, {
      installments: count, installmentAmountCents: bankInstallment, adjust: { transactionId: first.id, kind: 'INSTALLMENTS', installments: count, ...bankInstallmentOf, prumo: prumoOf(first) },
    }, { installments: count, installmentAmount: bankInstallment / 100 }),
    item('demo-captura-banco-outro-valor', otherCents, second.description, {
      adjust: { transactionId: second.id, kind: 'AMOUNT', bankAmountCents: otherCents, prumo: prumoOf(second) },
    }),
  ];
}

/**
 * P50 ticket 05: the Mercado Pago e-mail of a Pix sent and the bank line of the same Pix, invented, joined in one capture
 * of the checking account: the same value, so no warning; the tap says "Notificação + banco".
 */
function demoMergedPixCapture(w: DemoWorld): CaptureItem {
  const postedAt = `${addDays(w.today, -1)}T13:20:00.000Z`;
  return {
    id: 'demo-captura-pix-banco',
    package: 'com.google.android.gm',
    title: 'Mercado Pago',
    text: 'Seu Pix foi enviado\nSeu Pix de R$ 45,00 foi enviado\nFULANO EXEMPLO\nMercado Pago',
    postedAt,
    status: 'PENDING',
    parsed: {
      kind: 'PIX_OUT', type: 'EXPENSE', method: 'PIX', amountCents: 4500, amount: 45, description: 'FULANO EXEMPLO',
      bank: { pluggyTransactionId: 'demo-linha-pix', amountCents: 4500, date: postedAt.slice(0, 10) },
    },
    transactionId: null,
    suggestion: { type: 'EXPENSE', accountId: DEMO_CHECKING_ID, categoryName: CategoryName.OTHER_EXPENSES, amount: 45, description: 'FULANO EXEMPLO', date: postedAt } as CaptureItem['suggestion'],
    transferPair: null,
    mayPayBills: false,
    location: null,
  };
}

/**
 * P50 ticket 07: a refund the bank listed on the card, invented, already pointing to a purchase of the demo (the next card
 * purchase of R$ 20 or more after the examples of P48 02 and 03): "Estorno de" shows on the tap and in the form. None when
 * the demo has no such purchase.
 */
function demoBankRefundCapture(w: DemoWorld): CaptureItem[] {
  const taken = new Set([refundExample(w)?.purchase.id, installmentRefundExample(w)?.purchase.id]);
  const purchase = w.transactions.find((t) => t.type === 'EXPENSE' && t.accountId === DEMO_CARD_ID && !t.paidByPerson && t.amount >= 20 && !taken.has(t.id));
  if (!purchase) return [];
  const postedAt = `${addDays(w.today, -1)}T16:00:00.000Z`;
  const cents = Math.round(purchase.amount * 100);
  const description = `Estorno de ${purchase.description}`;
  const origin = { transactionId: purchase.id, description: purchase.description, date: purchase.date.slice(0, 10), amountCents: cents, categoryName: purchase.categoryName ?? null };
  return [{
    id: 'demo-captura-banco-estorno',
    package: 'open-finance',
    title: 'Open Finance',
    text: description,
    postedAt,
    status: 'PENDING',
    parsed: {
      kind: 'REFUND', type: 'INCOME', method: 'CREDIT', amountCents: cents, amount: cents / 100, description, merchant: description,
      accountId: DEMO_CARD_ID, source: 'open-finance', refundOf: origin, refundCandidates: [origin],
    },
    transactionId: null,
    suggestion: { type: 'INCOME', accountId: DEMO_CARD_ID, categoryName: null, amount: cents / 100, description, date: postedAt },
    transferPair: null,
    mayPayBills: false,
    location: null,
  }];
}

/**
 * P50 ticket 04: the notification and the bank line of the same purchase, invented, joined in one capture: the
 * notification read R$ 34,90 and the bank has R$ 36,40, so the capture warns and the tap shows the two values.
 */
function demoMergedCapture(w: DemoWorld): CaptureItem {
  const postedAt = `${addDays(w.today, -1)}T18:10:00.000Z`;
  return {
    id: 'demo-captura-farmacia-banco',
    package: 'com.nu.production',
    title: 'Compra no crédito aprovada',
    text: 'Compra de R$ 34,90 APROVADA em FARMACIA EXEMPLO para o cartão com final 0000.',
    postedAt,
    status: 'PENDING',
    parsed: {
      kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 3490, amount: 34.9, description: 'FARMACIA EXEMPLO', merchant: 'FARMACIA EXEMPLO',
      cardLast4: '0000', warning: 'BANK_VALUE_DIFFERS', bank: { pluggyTransactionId: 'demo-linha-farmacia', amountCents: 3640, date: postedAt.slice(0, 10) },
    },
    transactionId: null,
    suggestion: {
      type: 'EXPENSE', accountId: DEMO_CARD_ID, categoryName: CategoryName.PHARMACY, amount: 36.4, description: 'FARMACIA EXEMPLO', date: postedAt,
      cardLast4: '0000', warning: 'BANK_VALUE_DIFFERS',
    } as CaptureItem['suggestion'],
    transferPair: null,
    mayPayBills: false,
    location: null,
  };
}

/**
 * P50 ticket 02: a card purchase only the bank saw (Open Finance), invented: it waits in the Caixa with the bank as its
 * origin and the demo card already chosen. Newer than the purchase above, so the oldest one stays the same.
 */
function demoBankCardCapture(w: DemoWorld): CaptureItem {
  const postedAt = `${addDays(w.today, -1)}T15:00:00.000Z`;
  return {
    id: 'demo-captura-banco-mercado',
    package: 'open-finance',
    title: 'Open Finance',
    text: 'Mercado Exemplo',
    postedAt,
    status: 'PENDING',
    parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 5630, amount: 56.3, description: 'Mercado Exemplo', merchant: 'Mercado Exemplo', accountId: DEMO_CARD_ID, source: 'open-finance' },
    transactionId: null,
    suggestion: { type: 'EXPENSE', accountId: DEMO_CARD_ID, categoryName: CategoryName.FOOD, amount: 56.3, description: 'Mercado Exemplo', date: postedAt },
    transferPair: null,
    mayPayBills: false,
    location: null,
  };
}

/**
 * P50 ticket 03: a purchase in 3x the bank listed (installment 1 of 3), invented: it waits in the Caixa in 3x with the
 * total, and the bank puts installment 1 in the bill after the one Prumo computes, so the form shows the warning.
 */
function demoBankInstallmentsCapture(w: DemoWorld): CaptureItem {
  const postedAt = `${addDays(w.today, -1)}T15:30:00.000Z`;
  const card = w.accounts.find((a) => a.id === DEMO_CARD_ID) as { closingDay?: number | null } | undefined;
  const prumoMonth = invoiceMonthOf(postedAt.slice(0, 10), card?.closingDay ?? null);
  const [y, m] = prumoMonth.split('-').map(Number);
  const bankMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return {
    id: 'demo-captura-banco-loja-3x',
    package: 'open-finance',
    title: 'Open Finance',
    text: 'Loja de Exemplo',
    postedAt,
    status: 'PENDING',
    parsed: {
      kind: 'CARD_PURCHASE', type: 'EXPENSE', method: 'CREDIT', amountCents: 11970, amount: 119.7, installments: 3, installmentAmountCents: 3990,
      billMonth: bankMonth, description: 'Loja de Exemplo', merchant: 'Loja de Exemplo', accountId: DEMO_CARD_ID, source: 'open-finance',
    },
    transactionId: null,
    suggestion: {
      type: 'EXPENSE', accountId: DEMO_CARD_ID, categoryName: CategoryName.CLOTHING, amount: 119.7, description: 'Loja de Exemplo', date: postedAt,
      installments: 3, installmentAmount: 39.9, bankInvoiceMonth: bankMonth,
    },
    transferPair: null,
    mayPayBills: false,
    location: null,
  };
}

/** The axios adapter of the demo: the same answers, shaped as an axios response; errors carry it as `response`. */
export async function demoAdapter(config: any, now: Date = new Date()): Promise<any> {
  const { status, body } = handleDemoRequest({ method: config.method, url: config.url, params: config.params, data: config.data }, now);
  const response = { data: body, status, statusText: status === 200 ? 'OK' : 'Demo', headers: {}, config, request: {} };
  if (status >= 200 && status < 300) return response;
  const error = Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true, name: 'AxiosError', code: status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST', config, request: {}, response,
  });
  throw error;
}

export { DEMO_CHECKING_ID };
