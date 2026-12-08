/**
 * The API of the demo mode: answers the routes the screens read with the invented data of demoData.ts. Read-only:
 * every write is refused with 403 and a demo message (never 401, which would end the session and open the login).
 * Pure: no React, no storage, no network (tests/t107_demo_mode.mts).
 */
import {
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

function user(stamp: string): Record<string, unknown> {
  return {
    id: DEMO_USER_ID, email: DEMO_EMAIL, firebaseUid: DEMO_USER_ID, displayName: 'Visitante', isPremium: false,
    onboardingCompleted: true, theme: null, baseCurrency: 'BRL', locale: 'pt-BR', country: 'BR', dashboardPreferences: null,
    createdAt: stamp, updatedAt: stamp,
  };
}

function household(stamp: string): Record<string, unknown> {
  return { id: DEMO_HOUSEHOLD_ID, name: 'Casa de exemplo', role: 'OWNER', joinedAt: stamp, createdAt: stamp, updatedAt: stamp };
}

const dateOnly = (value: string | undefined): string | undefined => (value ? value.slice(0, 10) : undefined);

function page<T>(items: T[], query: Record<string, string>, fallbackLimit: number): { data: T[]; pagination: { nextCursor: string | null; hasMore: boolean; total: number } } {
  const limit = Math.max(1, Number(query.limit) || fallbackLimit);
  const start = Math.max(0, Number(query.cursor) || 0);
  const slice = items.slice(start, start + limit);
  const hasMore = start + limit < items.length;
  return { data: slice, pagination: { nextCursor: hasMore ? String(start + limit) : null, hasMore, total: items.length } };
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
    if (query.paid === 'false') return false; // everything in the demo is already paid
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

function overview(world: DemoWorld, key: string): Record<string, unknown> {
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
      return { month: k, income: s.totalIncome, expense: s.totalExpense };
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
const WATCH_LIMITS: Record<string, number> = { GROCERIES: 1300, RESTAURANT: 300, ENTERTAINMENT: 150 };

function elapsedShare(world: DemoWorld, key: string): number {
  if (key < world.month) return 1;
  if (key > world.month) return 0;
  const [y, m] = key.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(world.today.slice(8, 10)) / days;
}

function savingsOf(world: DemoWorld, key: string): Record<string, unknown> {
  const s = summaryOf(world.transactions.filter((t) => inMonth(t, key)));
  return { savedCents: Math.round(s.balance * 100), goalCents: 150000, accumulatedCents: 1820000, estimated: false };
}

function home(world: DemoWorld, key: string): Record<string, unknown> {
  const share = elapsedShare(world, key);
  const month = world.transactions.filter((t) => inMonth(t, key) && t.type === 'EXPENSE');
  const categories = Object.entries(WATCH_LIMITS).map(([categoryName, limit]) => {
    const paidCents = Math.round(sum(month.filter((t) => t.categoryName === categoryName)) * 100);
    const forecastCents = share > 0 ? Math.round(paidCents / share) : paidCents;
    const limitCents = limit * 100;
    const state = paidCents > limitCents ? 'over' : forecastCents > limitCents ? 'forecast' : 'ahead';
    const pacePercent = share > 0 ? Math.round((paidCents / limitCents / share) * 100) : null;
    return { categoryName, state, paidCents, forecastCents, limitCents, pacePercent };
  }).filter((c) => c.state !== 'ahead' || (c.pacePercent ?? 0) > 100);
  return { month: key, elapsedPercent: Math.round(share * 100), savings: savingsOf(world, key), watch: { items: [], categories } };
}

function savingsScreen(world: DemoWorld, key: string): Record<string, unknown> {
  const income = sum(world.transactions.filter((t) => inMonth(t, key) && t.type === 'INCOME'));
  return {
    month: key,
    savings: savingsOf(world, key),
    accumulated: {
      totalCents: 1820000 + 640000 + 320000,
      goals: { cents: 320000, count: 1 },
      investments: { cents: 640000, estimated: false },
      otherAssets: { cents: 0, estimated: false },
      debt: null,
    },
    income: { receivedCents: Math.round(income * 100), expectedCents: 900000 },
    confirmed: null,
  };
}

interface FlowEvent {
  date: string;
  description: string;
  amount: number;
  source: 'pending' | 'recurrence' | 'payroll' | 'invoice' | 'reserve';
  certainty: 'confirmed' | 'expected' | 'estimated';
  overdue: boolean;
  originalDate: string;
  sourceId: string;
  accountId: string | null;
  invoiceMonth: string | null;
}

function cashFlow(world: DemoWorld, days: number): Record<string, unknown> {
  const from = world.today;
  const to = addDays(from, days - 1);
  const events: FlowEvent[] = [];
  for (let offset = 0; offset <= Math.ceil(days / 28) + 1; offset += 1) {
    const key = addMonths(world.month, offset);
    for (const t of DEMO_TEMPLATES) {
      if (t.accountId === DEMO_CARD_ID) continue;
      const [y, m] = key.split('-').map(Number);
      const date = `${key}-${String(Math.min(t.day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0')}`;
      if (date <= from || date > to) continue;
      const signed = t.type === 'INCOME' ? t.amount : -t.amount;
      events.push({
        date, description: t.description, amount: round2(signed), source: 'recurrence',
        certainty: t.recurring ? (t.type === 'INCOME' ? 'expected' : 'confirmed') : 'estimated',
        overdue: false, originalDate: date, sourceId: `demo-rec-${t.key}`, accountId: DEMO_CHECKING_ID, invoiceMonth: null,
      });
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
  const paged = page(lines, query, 25);
  return ok({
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
  }, { pagination: paged.pagination });
}

function commitment(world: DemoWorld, months: number): Record<string, unknown> {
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
  return {
    accountId: DEMO_CARD_ID,
    months: list,
    totals: {
      posted: totalOf('posted'), postedInstallments: 0, postedRecurrences: 0, postedPurchases: totalOf('posted'),
      forecast: totalOf('forecast'), expectedTotal, expectedIncome: income, incomeShare: round2(expectedTotal / income),
    },
  };
}

function recurring(world: DemoWorld, query: Record<string, string>): Record<string, unknown>[] {
  const stamp = `${world.today}T12:00:00.000Z`;
  const list = DEMO_TEMPLATES.filter((t) => t.recurring || SUBSCRIPTION_KEYS.includes(t.key)).map((t) => {
    const thisMonth = `${world.month}-${String(t.day).padStart(2, '0')}`;
    const nextRunAt = thisMonth > world.today ? thisMonth : `${addMonths(world.month, 1)}-${String(t.day).padStart(2, '0')}`;
    return {
      id: `demo-rec-${t.key}`, householdId: DEMO_HOUSEHOLD_ID, description: t.description, amount: t.amount, categoryName: t.categoryName,
      accountId: t.accountId, frequency: 'MONTHLY', startDate: `${addMonths(world.month, -2)}-01`, nextRunAt, isActive: true,
      lastOccurrenceDate: nextRunAt, competenceOffsetMonths: null, defaultShares: [], createdAt: stamp, updatedAt: stamp,
    };
  });
  return query.isActive === 'false' ? [] : list;
}

const ROUTES: Array<[RegExp, (world: DemoWorld, query: Record<string, string>, match: RegExpMatchArray) => DemoResponse]> = [
  [/^\/users\/me$/, (w) => ok(user(`${w.today}T12:00:00.000Z`))],
  [/^\/auth\/me$/, (w) => ok({ ...user(`${w.today}T12:00:00.000Z`), households: [household(`${w.today}T12:00:00.000Z`)] })],
  [/^\/households$/, (w) => ok([household(`${w.today}T12:00:00.000Z`)])],
  [/^\/categories$/, () => ok([])],
  [/^\/accounts$/, (w) => ok({ accounts: w.accounts, totals: [{ currency: 'BRL', amount: round2(w.accounts.reduce((s, a) => s + Number(a.balance), 0)) }] })],
  [/^\/accounts\/available$/, (w) => ok({ accounts: w.accounts, hasPersonalAccounts: false })],
  [/^\/transactions$/, (w, q) => {
    const p = page(filterTransactions(w, q), q, 25);
    return ok(p.data, { pagination: p.pagination });
  }],
  [/^\/transactions\/credit-cards\/([^/]+)\/invoice\/(\d{4}-\d{2})$/, (w, q, m) => (m[1] === DEMO_CARD_ID ? invoice(w, m[2], q) : fail(404, 'NOT_FOUND', 'Cartão não encontrado'))],
  [/^\/transactions\/credit-cards\/([^/]+)\/commitment$/, (w, q) => ok(commitment(w, Math.min(12, Math.max(1, Number(q.months) || 6))))],
  [/^\/budgets$/, () => ok([])],
  [/^\/recurring-transactions$/, (w, q) => ok(recurring(w, q))],
  [/^\/savings-goals$/, (w) => ok([{
    id: 'demo-meta-viagem', householdId: DEMO_HOUSEHOLD_ID, name: 'Viagem de férias', targetAmount: 8000, currentAmount: 3200,
    targetDate: `${addMonths(w.month, 7)}-01`, createdAt: `${w.today}T12:00:00.000Z`, updatedAt: `${w.today}T12:00:00.000Z`,
  }])],
  [/^\/captures\/count$/, () => ok({ count: 0 })],
  [/^\/captures$/, () => ok([], { pagination: { nextCursor: null, hasMore: false } })],
  [/^\/open-finance\/balances$/, () => ok({ balances: [] })],
  [/^\/open-finance\/cards$/, () => ok({ cards: [] })],
  [/^\/open-finance\/investments$/, () => ok({ accounts: [] })],
  [/^\/dashboard\/overview$/, (w, q) => ok(overview(w, q.month || w.month))],
  [/^\/dashboard\/home$/, (w, q) => ok(home(w, q.month || w.month))],
  [/^\/dashboard\/savings$/, (w, q) => ok(savingsScreen(w, q.month || w.month))],
  [/^\/dashboard\/cash-flow$/, (w, q) => ok(cashFlow(w, Math.min(90, Math.max(1, Number(q.days) || 30))))],
  [/^\/people$/, () => ok([])],
  [/^\/notifications\/unread\/count$/, () => ok({ count: 0 })],
  [/^\/notifications$/, () => ok([])],
];

/** Answers one request of the demo at `now`. */
export function handleDemoRequest(req: DemoRequest, now: Date): DemoResponse {
  const { method, path, query } = parseRequest(req);
  if (method !== 'get' && method !== 'head') {
    if (HARMLESS_WRITES.some((rule) => rule.test(`${method} ${path}`))) {
      // The app keeps what these answer as the user: answer the demo user, or the welcome tour would open.
      return ok(path.startsWith('/users/me') ? user(`${now.toISOString().slice(0, 10)}T12:00:00.000Z`) : {});
    }
    return fail(403, 'DEMO_READ_ONLY', DEMO_READ_ONLY_MESSAGE);
  }
  const world = buildWorld(now);
  for (const [pattern, answer] of ROUTES) {
    const match = path.match(pattern);
    if (match) return answer(world, query, match);
  }
  return fail(404, 'DEMO_NOT_AVAILABLE', 'Esta parte não está na demonstração.');
}

/** The axios adapter of the demo: the same answers, shaped as an axios response; errors carry it as `response`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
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
