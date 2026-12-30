/**
 * Invented data of the demo for Metas, Investimentos and Pessoas. Built from the same "today" as demoData.ts, and kept
 * coherent with the other tabs: the portfolio adds up to what Economias shows under Investimentos, the goal keeps part
 * of the reserve account, and each person's ledger ends at that person's balance (tests/t112_demo_more.mts).
 * Pure: no React, no storage, no network.
 */
import type { AnalysisData } from '../utils/analysis';
import type { SavingsGoal, SavingsGoalsSummary } from '../hooks/api/useSavingsGoals';
import type { LedgerEntry, Person, PersonBalance, PersonMonth } from '../hooks/api/usePeople';
import type { AccountPositions, Movement, Position, PositionDetail } from '../utils/investments';
import type { AssetClass, BenchmarksData, EvolutionData, Figures, PortfolioClass, PortfolioData, PortfolioPosition } from '../utils/portfolio';
import { retirementNumbers, retirementTargetCents, simulateMonthly } from '../utils/retirement';
import { DEMO_BROKER_ID, DEMO_BROKER_NAME, DEMO_CARD_ID, DEMO_HOUSEHOLD_ID, DEMO_PAYER, DEMO_SAVINGS_ID, DEMO_USER_ID, addMonths, invoiceMonthOf, round2, type DemoWorld } from './demoData';

const stampOf = (w: DemoWorld) => `${w.today}T12:00:00.000Z`;

/* ---------- Metas ---------- */

export const DEMO_GOAL_ID = 'demo-meta-viagem';
const DEMO_EMERGENCY_ID = 'demo-meta-reserva';

const NO_PLAN = (w: DemoWorld): SavingsGoal['thisMonth'] => ({ month: w.month, status: 'none', date: null, plannedAmount: 0, contributedAmount: 0 });

/** Invented premises; the numbers come from the same math the app previews with. R$ 400,00 were kept last month. */
function demoRetirement(w: DemoWorld): SavingsGoal {
  const incomeCents = 300000;
  const realRatePct = 5;
  const balanceCents = 1450000;
  const keptCents = 40000;
  const months = 264;
  const now = retirementNumbers({ incomeCents, realRatePct, months, balanceCents }).requiredCents ?? 0;
  const before = retirementNumbers({ incomeCents, realRatePct, months: months + 1, balanceCents: balanceCents - keptCents }).requiredCents ?? 0;
  const view = { incomeToday: incomeCents / 100, realRatePct, monthsLeft: months };
  return {
    id: 'demo-meta-aposentadoria', householdId: DEMO_HOUSEHOLD_ID, name: 'Aposentadoria', targetAmount: retirementTargetCents(incomeCents, realRatePct) / 100,
    currentAmount: balanceCents / 100, targetDate: `${addMonths(w.month, months)}-01`, kind: 'RETIREMENT', thisMonth: NO_PLAN(w),
    retirement: {
      ...view, monthlyIncome: incomeCents / 100, incomeMonth: w.month, targetAge: 60, status: 'contribute', requiredMonthly: now / 100,
      previous: {
        month: addMonths(w.month, -1), requiredMonthly: before / 100, change: Math.abs(now - before) / 100, contributed: keptCents / 100,
        direction: now < before ? 'down' : 'up', reason: now < before ? 'kept' : 'kept_less',
      },
      pace: { months: 6, average: keptCents / 100, incomeAtDate: (simulateMonthly({ view, balanceCents, monthlyCents: keptCents }) ?? 0) / 100 },
      priorityGoal: { id: DEMO_EMERGENCY_ID, name: 'Seis meses de despesas' },
    },
    createdAt: stampOf(w), updatedAt: stampOf(w),
  };
}

export function demoGoals(w: DemoWorld): SavingsGoal[] {
  return [{
    id: DEMO_EMERGENCY_ID, householdId: DEMO_HOUSEHOLD_ID, name: 'Seis meses de despesas', targetAmount: 12000, currentAmount: 7800,
    kind: 'EMERGENCY', thisMonth: NO_PLAN(w), coverage: { months: 3.9, targetMonths: 6, monthlySpending: 2000, averageMonths: 6 }, createdAt: stampOf(w), updatedAt: stampOf(w),
  }, {
    id: DEMO_GOAL_ID, householdId: DEMO_HOUSEHOLD_ID, name: 'Viagem de férias', targetAmount: 8000, currentAmount: 3200,
    targetDate: `${addMonths(w.month, 7)}-01`, accountId: DEMO_SAVINGS_ID, kind: 'RESERVE', monthlyContribution: 500,
    contributionDay: 10,
    thisMonth: { month: w.month, status: 'pending', date: null, plannedAmount: 500, contributedAmount: 0 },
    createdAt: stampOf(w), updatedAt: stampOf(w),
  }, demoRetirement(w)];
}

export function demoGoalsSummary(w: DemoWorld): SavingsGoalsSummary {
  const goals = demoGoals(w);
  const accounts = w.accounts
    .filter((a) => goals.some((g) => g.accountId === a.id))
    .map((a) => {
      const allocated = round2(goals.filter((g) => g.accountId === a.id).reduce((s, g) => s + g.currentAmount, 0));
      const balance = Number(a.balance);
      return { accountId: String(a.id), name: String(a.name), type: String(a.type), balance, allocated, free: round2(balance - allocated) };
    });
  return { accounts, totalAllocated: round2(accounts.reduce((s, a) => s + a.allocated, 0)) };
}

/* ---------- Investimentos ---------- */

interface Holding {
  id: string;
  kind: Position['kind'];
  assetClass: AssetClass;
  ticker: string | null;
  name: string;
  indexer: Position['indexer'];
  rate: number | null;
  maturityYears: number | null;
  quantity: number | null;
  avgPrice: number | null;
  cost: number;
  value: number;
  income12m: number;
  openedMonthsAgo: number;
  sector: string | null;
}

/** Three invented holdings worth R$ 6.400,00 in all (the figure Economias shows). */
const HOLDINGS: Holding[] = [
  { id: 'demo-pos-tesouro', kind: 'FIXED_INCOME', assetClass: 'TREASURY', ticker: null, name: 'Tesouro Selic', indexer: 'SELIC', rate: 100, maturityYears: 3, quantity: null, avgPrice: null, cost: 2500, value: 2780, income12m: 0, openedMonthsAgo: 14, sector: 'Renda fixa' },
  { id: 'demo-pos-cdb', kind: 'FIXED_INCOME', assetClass: 'FIXED_INCOME', ticker: null, name: 'CDB 110% do CDI (exemplo)', indexer: 'CDI', rate: 110, maturityYears: 2, quantity: null, avgPrice: null, cost: 1800, value: 1975, income12m: 0, openedMonthsAgo: 11, sector: 'Renda fixa' },
  { id: 'demo-pos-fii', kind: 'STOCK_EXCHANGE', assetClass: 'REAL_ESTATE_FUND', ticker: 'DEMO11', name: 'Fundo imobiliário de exemplo', indexer: null, rate: null, maturityYears: null, quantity: 17, avgPrice: 92.5, cost: 1572.5, value: 1645, income12m: 140.24, openedMonthsAgo: 9, sector: 'Logística' },
];

export const DEMO_PORTFOLIO_VALUE = round2(HOLDINGS.reduce((s, h) => s + h.value, 0));

const cents = (reais: number) => Math.round(reais * 100);
const pct1 = (n: number) => Math.round(n * 10) / 10;
const dayIn = (w: DemoWorld, monthsAgo: number, day = 15) => `${addMonths(w.month, -monthsAgo)}-${String(day).padStart(2, '0')}`;

function figuresOf(cost: number, value: number, income: number): Figures {
  const costCents = cents(cost);
  const valueCents = cents(value);
  const incomeCents = cents(income);
  const gain = valueCents - costCents;
  const profit = gain + incomeCents;
  return {
    valueCents, costCents, contributedCents: costCents, withdrawnCents: 0, incomeCents, income12mCents: incomeCents,
    profitCents: profit, capitalGainCents: gain, unrealizedCents: gain, realizedCents: 0,
    variationPct: costCents ? pct1((gain / costCents) * 100) : null, returnPct: costCents ? pct1((profit / costCents) * 100) : null,
  };
}

function sumFigures(list: Figures[]): Figures {
  const total = (k: keyof Figures) => list.reduce((s, f) => s + Number(f[k] ?? 0), 0);
  const costCents = total('costCents');
  const gain = total('capitalGainCents');
  const profit = total('profitCents');
  return {
    valueCents: total('valueCents'), costCents, contributedCents: total('contributedCents'), withdrawnCents: 0,
    incomeCents: total('incomeCents'), income12mCents: total('income12mCents'), profitCents: profit, capitalGainCents: gain,
    unrealizedCents: gain, realizedCents: 0,
    variationPct: costCents ? pct1((gain / costCents) * 100) : null, returnPct: costCents ? pct1((profit / costCents) * 100) : null,
  };
}

function lastQuoteOf(h: Holding, w: DemoWorld): Position['lastQuote'] {
  return h.quantity ? { price: round2(h.value / h.quantity), date: w.today } : null;
}

function positionOf(h: Holding, w: DemoWorld): Position {
  return {
    id: h.id, accountId: DEMO_BROKER_ID, savingsGoalId: null, kind: h.kind, ticker: h.ticker, name: h.name,
    indexer: h.indexer, rate: h.rate, maturityDate: h.maturityYears ? `${Number(w.today.slice(0, 4)) + h.maturityYears}-01-01` : null,
    anchor: null, closedAt: null, sector: h.sector, quantity: h.quantity, avgPrice: h.avgPrice, costAmount: h.cost,
    incomeLast12Months: h.income12m, currentValue: h.value, result: round2(h.value - h.cost + h.income12m),
    valueDate: w.today, valueMark: h.quantity ? 'MARKET' : 'ESTIMATED', estimated: !h.quantity, noQuote: false,
    ratesCarried: false, ratesMissing: false, lastQuote: lastQuoteOf(h, w), assetClass: h.assetClass,
    effectiveAssetClass: h.assetClass, createdAt: `${dayIn(w, h.openedMonthsAgo)}T12:00:00.000Z`,
  };
}

export function demoAccountPositions(w: DemoWorld): AccountPositions {
  const positions = HOLDINGS.map((h) => positionOf(h, w));
  const positionsCost = round2(HOLDINGS.reduce((s, h) => s + h.cost, 0));
  const positionsValue = DEMO_PORTFOLIO_VALUE;
  return {
    summary: {
      accountId: DEMO_BROKER_ID, accountName: DEMO_BROKER_NAME, accountBalance: positionsValue, cashBalance: 0, positionsCost,
      totalAtCost: positionsCost, valuedAt: w.today, positionsValue, positionsResult: round2(positionsValue - positionsCost),
      totalValue: positionsValue, hasEstimates: positions.some((p) => p.estimated), hasNoQuote: false,
    },
    positions,
  };
}

export function demoPositionDetail(w: DemoWorld, id: string): PositionDetail | null {
  const h = HOLDINGS.find((x) => x.id === id);
  if (!h) return null;
  const opened = dayIn(w, h.openedMonthsAgo);
  const movements: Movement[] = [
    { id: `${h.id}-abertura`, positionId: h.id, type: 'BUY', date: opened, quantity: h.quantity, unitPrice: h.avgPrice, amount: h.cost, notes: null, sourceRef: null, createdAt: `${opened}T12:00:00.000Z` },
  ];
  if (h.income12m > 0) {
    // One payment a month since the purchase (the month of the purchase and the current one excluded), adding up to
    // the 12-month income the screens show.
    const count = h.openedMonthsAgo - 1;
    for (let i = count; i >= 1; i -= 1) {
      const date = dayIn(w, i, 14);
      movements.unshift({ id: `${h.id}-provento-${i}`, positionId: h.id, type: 'INCOME', date, quantity: null, unitPrice: null, amount: round2(h.income12m / count), notes: null, sourceRef: null, createdAt: `${date}T12:00:00.000Z` });
    }
  }
  return { ...positionOf(h, w), movements };
}

const GROUP_OF: Record<AssetClass, PortfolioData['groups'][number]['group']> = {
  TREASURY: 'FIXED_INCOME', FIXED_INCOME: 'FIXED_INCOME', REAL_ESTATE_FUND: 'VARIABLE_INCOME', STOCK: 'VARIABLE_INCOME', OTHER: 'OTHER',
  ETF: 'VARIABLE_INCOME', BDR: 'VARIABLE_INCOME', CRYPTO: 'VARIABLE_INCOME',
};

const industryOf = (h: Holding) => (h.assetClass === 'REAL_ESTATE_FUND' && h.sector ? { name: h.sector, source: 'USER' as const } : null);

/** 'YYYY-MM': the end of the latest quarter whose report is already out (up to 45 days after it). */
function lastReportedQuarter(month: string): string {
  const out = addMonths(month, -2);
  return addMonths(out, -(Number(out.slice(5, 7)) % 3));
}

/** Graham e Gordon: what the invented fund is and what to look at first, with invented numbers and premises. */
export function demoPositionAnalysis(w: DemoWorld, id: string): AnalysisData | null {
  const h = HOLDINGS.find((x) => x.id === id);
  if (!h) return null;
  const fund = h.assetClass === 'REAL_ESTATE_FUND';
  const none = { positionId: h.id, assetClass: h.assetClass, industry: industryOf(h), sameIndustry: { held: 0, studied: 0 }, profitFalling: null, ownerUserId: DEMO_USER_ID };
  if (!fund || !h.quantity) return { ...none, type: null, types: [], focus: [], gordon: null, premises: null };
  // R$ 7.92 a year on a quota, 8.2% on the price, against an invented rate of 6% over the inflation.
  const incomePerQuota = 7.92;
  const [realRatePct, riskPoints, growthPct] = [6, 2, 1];
  const valueAt = (required: number) => Math.round(((incomePerQuota * (1 + growthPct / 100)) / ((required - growthPct) / 100)) * 100);
  const required = realRatePct + riskPoints;
  return {
    ...none,
    type: { type: 'FII_PROPERTY', source: 'SUGGESTED' },
    types: ['FII_PROPERTY', 'FII_CREDIT'],
    focus: [{ indicator: 'DY_MINUS_IPCA', value: round2((incomePerQuota / (h.value / h.quantity)) * 100 - realRatePct), ref: addMonths(w.month, -1), missing: null }],
    vacancy: { pct: 6.4, ref: `${lastReportedQuarter(w.month)}-30`, missing: null, emptyCount: 1, emptyPoints: 4.2 },
    premises: { riskPoints, growthPct },
    gordon: { requiredPct: required, riskPoints, growthPct, realRatePct, ipcaPct: null, lowCents: valueAt(required + 1), highCents: valueAt(required - 1) },
  };
}

export function demoPortfolio(w: DemoWorld): PortfolioData {
  const totalCents = cents(DEMO_PORTFOLIO_VALUE);
  const share = (c: number) => pct1((c / totalCents) * 100);
  const classes: PortfolioClass[] = (['TREASURY', 'FIXED_INCOME', 'REAL_ESTATE_FUND'] as AssetClass[]).map((assetClass) => {
    const held = HOLDINGS.filter((h) => h.assetClass === assetClass);
    const classCents = cents(held.reduce((s, h) => s + h.value, 0));
    const positions: PortfolioPosition[] = held.map((h) => ({
      ...figuresOf(h.cost, h.value, h.income12m), id: h.id, accountId: DEMO_BROKER_ID, accountName: DEMO_BROKER_NAME, kind: h.kind,
      assetClass, ticker: h.ticker, name: h.name, indexer: h.indexer, rate: h.rate,
      maturityDate: h.maturityYears ? `${Number(w.today.slice(0, 4)) + h.maturityYears}-01-01` : null, quantity: h.quantity,
      avgPrice: h.avgPrice, lastQuote: lastQuoteOf(h, w), valueMark: h.quantity ? 'MARKET' : 'ESTIMATED', valueDate: w.today,
      estimated: !h.quantity, noQuote: false, sharePct: share(cents(h.value)), shareInClassPct: pct1((cents(h.value) / classCents) * 100),
      sector: h.sector, industry: industryOf(h),
    }));
    return {
      ...sumFigures(positions), assetClass, plannedPct: null, status: null, missingCents: 0, positionsCount: positions.length,
      sharePct: share(classCents), positions,
    };
  });
  const groups = (['FIXED_INCOME', 'VARIABLE_INCOME'] as const).map((group) => {
    const inGroup = classes.filter((c) => GROUP_OF[c.assetClass] === group);
    const valueCents = inGroup.reduce((s, c) => s + c.valueCents, 0);
    return { group, valueCents, sharePct: share(valueCents), plannedPct: null, classes: inGroup };
  });
  return {
    asOf: w.today,
    since: dayIn(w, Math.max(...HOLDINGS.map((h) => h.openedMonthsAgo))),
    hasPlan: false,
    summary: { ...sumFigures(classes), positionsCount: HOLDINGS.length, cashCents: 0, hasEstimates: true, hasNoQuote: false },
    groups,
    owners: [{ userId: DEMO_USER_ID, name: 'Visitante', accountsCount: 1 }],
    ownerUserId: null,
  };
}

export function demoEvolution(w: DemoWorld): EvolutionData {
  const costCents = cents(HOLDINGS.reduce((s, h) => s + h.cost, 0));
  const valueCents = cents(DEMO_PORTFOLIO_VALUE);
  const points = Array.from({ length: 12 }, (_, i) => {
    const monthsAgo = 11 - i;
    const held = HOLDINGS.filter((h) => h.openedMonthsAgo >= monthsAgo);
    const applied = cents(held.reduce((s, h) => s + h.cost, 0));
    const value = monthsAgo === 0 ? valueCents : Math.round(applied + (valueCents - costCents) * (held.length / HOLDINGS.length) * ((12 - monthsAgo) / 12));
    return { date: `${addMonths(w.month, -monthsAgo)}-01`, appliedCents: applied, gainCents: value - applied, valueCents: value, empty: held.length === 0, noQuote: false, estimated: true };
  });
  return {
    granularity: 'month', short: false, points,
    returns: { last12mPct: pct1(((valueCents - costCents) / costCents) * 100), last12mAvailableFrom: points[0].date, totalPct: pct1(((valueCents - costCents) / costCents) * 100), since: points[0].date },
    assetClass: null, period: '12m',
  };
}

export function demoBenchmarks(w: DemoWorld): BenchmarksData {
  const from = `${addMonths(w.month, -12)}-01`;
  return {
    asOf: w.today, since: from, days: 365,
    total: {
      last12m: { from, to: w.today, pct: 11.4, benchmark: 'CDI', benchmarkPct: 10.8, pctOfCdi: 105.6, diffPoints: 0.6 },
      last12mAvailableFrom: from, sinceStart: null, annualizedPct: 11.4,
    },
    byClass: [],
    ifixAvailable: false,
  };
}

/* ---------- Pessoas ---------- */

export const DEMO_ME_ID = 'demo-pessoa-eu';
const ME: Person = { id: DEMO_ME_ID, householdId: DEMO_HOUSEHOLD_ID, name: 'Visitante', aliases: [], userId: DEMO_USER_ID, isActive: true, isMe: true };
const JULIA: Person = { id: DEMO_PAYER.id, householdId: DEMO_HOUSEHOLD_ID, name: DEMO_PAYER.name, aliases: [], userId: null, isActive: true };
const TIAGO: Person = { id: 'demo-pessoa-tiago', householdId: DEMO_HOUSEHOLD_ID, name: 'Tiago (exemplo)', aliases: [], userId: null, isActive: true };

export function demoPeople(): Person[] {
  return [ME, JULIA, TIAGO];
}

/** `month`: the month it counts in (the due month of the invoice for a card purchase, the one a settlement is about), as the server decides. */
type Move = Omit<LedgerEntry, 'signed'> & { month: string };
const SIGN: Record<LedgerEntry['direction'], number> = { THEY_OWE_ME: 1, PAID: 1, I_OWE_THEM: -1, RECEIVED: -1 };

/** Oldest first; split from real demo transactions of the previous month (they always exist). */
function movesOf(w: DemoWorld, personId: string): Move[] {
  const prev = addMonths(w.month, -1);
  const tx = (key: string) => w.transactions.find((t) => t.id === `demo-${prev}-${key}`);
  /** The invoice closes in one month and is due in the next (invoiceWindow). */
  const dueMonth = (date: string): string => addMonths(invoiceMonthOf(date), 1);
  const share = (id: string, key: string, description: string, direction: LedgerEntry['direction'], amount: number): Move => {
    const t = tx(key);
    const date = t?.date ?? `${prev}-10`;
    return { kind: 'share', id, month: t?.accountId === DEMO_CARD_ID ? dueMonth(date) : date.slice(0, 7), date, description, direction, amount, transactionId: t?.id ?? null, transactionAmount: t ? t.amount : null, note: null, source: 'manual' };
  };
  if (personId === JULIA.id) {
    const before = addMonths(prev, -1);
    const moves: Move[] = [
      // A settled month: the fair of two months ago, paid at the beginning of the next month
      { kind: 'share', id: 'demo-div-feira', month: before, date: `${before}-12`, description: 'Feira da semana (metade)', direction: 'THEY_OWE_ME', amount: 48, transactionId: null, transactionAmount: null, note: null, source: 'manual' },
      { kind: 'settlement', id: 'demo-acerto-julia-antes', month: before, competenceMonth: before, date: `${prev}-03`, description: 'Pix recebido', direction: 'RECEIVED', amount: 48, transactionId: null, transactionAmount: null, note: null, source: null },
      share('demo-div-pizza', 'restaurante2', 'Pizzaria (metade)', 'THEY_OWE_ME', 71.25),
      share('demo-div-cinema', 'cinema', 'Cinema (metade)', 'THEY_OWE_ME', 36),
      // P44: the electricity bill Júlia paid for the household: the share "I owe" is kept by the server (source 'payer')
      { kind: 'share', id: 'demo-div-energia', month: prev, date: tx('energia')?.date ?? `${prev}-01`, description: 'Energia da casa (Júlia pagou)', direction: 'I_OWE_THEM', amount: tx('energia')?.amount ?? 94.5, transactionId: tx('energia')?.id ?? null, transactionAmount: tx('energia')?.amount ?? null, note: null, source: 'payer' },
      { kind: 'settlement', id: 'demo-acerto-julia', month: prev, date: `${prev}-25`, description: 'Pix enviado', direction: 'PAID', amount: 21.85, transactionId: null, transactionAmount: null, note: null, source: null },
      // A purchase in 3 installments on the card, split in half: the first one is due this month, the others later
      ...[0, 1, 2].map((i): Move => {
        const date = `${addMonths(prev, i)}-06`;
        return { kind: 'share', id: `demo-div-mala-${i + 1}`, month: dueMonth(date), date, description: 'Mala de viagem (metade)', direction: 'THEY_OWE_ME', amount: 60, transactionId: null, transactionAmount: null, note: null, source: 'manual', installmentNumber: i + 1, totalInstallments: 3 };
      }),
    ];
    return moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  if (personId === TIAGO.id) {
    return [{ kind: 'share', id: 'demo-div-mercado', month: prev, date: `${prev}-18`, description: 'Feira (Tiago pagou)', direction: 'I_OWE_THEM', amount: 42, transactionId: null, transactionAmount: null, note: null, source: 'manual' }];
  }
  return [];
}

const monthTotals = (moves: readonly Move[]) => {
  const total = (d: LedgerEntry['direction']) => round2(moves.filter((m) => m.direction === d).reduce((s, m) => s + m.amount, 0));
  const f = { owedToMe: total('THEY_OWE_ME'), iOwe: total('I_OWE_THEM'), received: total('RECEIVED'), paid: total('PAID') };
  return { ...f, balance: round2(f.owedToMe - f.iOwe - f.received + f.paid) };
};

/** The months with something in them, newest first, each with the entries that add up to it (newest first). */
export function demoMonths(w: DemoWorld, personId: string): PersonMonth[] {
  const moves = movesOf(w, personId);
  return [...new Set(moves.map((m) => m.month))].sort().reverse().map((month) => {
    const own = moves.filter((m) => m.month === month);
    const entries = own.map(({ month: _month, ...m }) => ({ ...m, competenceMonth: m.competenceMonth ?? null, signed: round2(SIGN[m.direction] * m.amount) }));
    return { month, ...monthTotals(own), entries: entries.reverse() };
  });
}

/** With `month`, also what was left before it, what is owed of it and what comes after, as the server splits it. */
export function demoPeopleBalances(w: DemoWorld, month?: string) {
  return [JULIA, TIAGO].map((person): PersonBalance & { upToMonth?: PersonBalance['inMonth'] } => {
    const moves = movesOf(w, person.id);
    const of = (keep: (m: string) => boolean) => monthTotals(moves.filter((m) => keep(m.month)));
    return {
      person, ...monthTotals(moves), openShares: moves.filter((m) => m.kind === 'share').length,
      ...(month && {
        upToMonth: { month, ...of((m) => m <= month) },
        inMonth: { month, ...of((m) => m === month) },
        previousBalance: of((m) => m < month).balance,
        futureBalance: of((m) => m > month).balance,
      }),
    };
  });
}

/* ---------- Proventos e rendimentos (GET /investments/income) ---------- */

/**
 * Invented income for the window of `months` months from `from`: the fund DEMO11 pays every month (a little more in some),
 * a second invented fund pays every third month, some months carry income with no asset, and the reserve account yields
 * every month. Months after the current one carry nothing.
 */
export function demoIncomeSummary(w: DemoWorld, from: string, months: number) {
  const asset = (positionId: string | null, ticker: string | null, name: string, amountCents: number) => ({ positionId, ticker, name, amountCents });
  const list = Array.from({ length: months }, (_, i) => addMonths(from, i));
  const byMonth = list.map((month, i) => {
    const future = month > w.month;
    const assets = future ? [] : [
      asset('demo-pos-fii', 'DEMO11', 'Fundo imobiliário de exemplo', 1100 + (i % 4) * 35),
      ...(i % 3 === 2 ? [asset('demo-pos-fii2', 'EXEM11', 'Segundo fundo de exemplo', 2400)] : []),
      ...(i % 4 === 1 ? [asset(null, null, 'Sem ativo', 380)] : []),
    ];
    const accounts = future ? [] : [{ accountId: DEMO_SAVINGS_ID, name: 'Reserva de emergência', amountCents: 2100 + (i % 3) * 60 }];
    const assetsCents = assets.reduce((s, a) => s + a.amountCents, 0);
    const accountYieldCents = accounts.reduce((s, a) => s + a.amountCents, 0);
    return { month, totalCents: assetsCents + accountYieldCents, accountYieldCents, assetsCents, assets, accounts };
  });
  const sum = <T extends { amountCents: number }>(rows: T[], key: (r: T) => string, make: (r: T) => T): T[] => {
    const out = new Map<string, T>();
    for (const r of rows) {
      const k = key(r);
      const prev = out.get(k);
      out.set(k, prev ? { ...prev, amountCents: prev.amountCents + r.amountCents } : make(r));
    }
    return [...out.values()].sort((a, b) => b.amountCents - a.amountCents);
  };
  return {
    from, months, byMonth,
    totals: {
      totalCents: byMonth.reduce((s, m) => s + m.totalCents, 0),
      accountYieldCents: byMonth.reduce((s, m) => s + m.accountYieldCents, 0),
      assetsCents: byMonth.reduce((s, m) => s + m.assetsCents, 0),
      assets: sum(byMonth.flatMap((m) => m.assets), (a) => a.ticker ?? '', (a) => ({ ...a })),
      accounts: sum(byMonth.flatMap((m) => m.accounts), (a) => a.accountId, (a) => ({ ...a })),
    },
  };
}
