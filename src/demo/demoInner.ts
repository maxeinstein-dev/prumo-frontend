/**
 * Invented data of the demo for the inner screens (P47 #09): Patrimônio, Renda and its calendar, and the groups of
 * Gastos in Ajustes. Built from the same world as the tabs and kept coherent with them: the net salary of the sample job
 * is the "Salário" that reaches the checking account (demoData), and the last month of Patrimônio adds up to the
 * accounts, the portfolio and the card invoice the other screens show (tests/t112_demo_more.mts).
 * Pure: no React, no storage, no network.
 */
import type { CategoryGroupList } from '../utils/incomeSplit';
import type { Employment, HouseholdPayrollEvents, MonthIncome, PayrollEvents } from '../utils/income';
import type { NetWorthItem, NetWorthMonth, NetWorthResponse } from '../utils/netWorth';
import { CategoryName } from '../lib/enums';
import { DEMO_BROKER_ID, DEMO_CARD_ID, DEMO_CHECKING_ID, DEMO_HOUSEHOLD_ID, DEMO_SAVINGS_ID, addMonths, invoiceExpenses, round2, type DemoWorld } from './demoData';
import { DEMO_ME_ID, DEMO_PORTFOLIO_VALUE } from './demoMore';

const stampOf = (w: DemoWorld) => `${w.today}T12:00:00.000Z`;
const lastDay = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/* ---------- Renda: one sample job ---------- */

export const DEMO_JOB_ID = 'demo-trabalho';
const JOB_BENEFIT_ID = 'demo-trabalho-vale';
/** The payslip of every month (invented): gross - INSS - IRRF = the net "Salário" of demoData (7800). */
const PAYSLIP = { gross: 10400, inss: 951.63, irrf: 1648.37, fgts: 832, net: 7800 };
const BENEFIT_PER_DAY = 38;
const BENEFIT_DAYS = 21;
const PAY_DAY = 5;

export function demoEmployments(w: DemoWorld): Employment[] {
  const stamp = stampOf(w);
  return [{
    id: DEMO_JOB_ID, householdId: DEMO_HOUSEHOLD_ID, personId: DEMO_ME_ID, regime: 'CLT', employer: 'Empresa de exemplo',
    admissionDate: '2022-03-01', endDate: null, dependents: 0, payDay: PAY_DAY, accountId: DEMO_CHECKING_ID, recurringTransactionId: null,
    bracketMethod: 'DEDUCTION', rounding: 'ROUND',
    thirteenthFirstMonth: 11, thirteenthFirstDay: 30, thirteenthSecondMonth: 12, thirteenthSecondDay: 20,
    uf: 'SP', city: 'São Paulo', optionalHolidaysOff: false, isActive: true, createdAt: stamp, updatedAt: stamp,
    salaries: [{ id: 'demo-trabalho-salario', amount: PAYSLIP.gross, startDate: '2022-03-01' }],
    items: [{
      id: JOB_BENEFIT_ID, name: 'Vale-refeição', kind: 'EARNING', inInssBase: false, inIrrfBase: false, inFgtsBase: false,
      calcMode: 'PER_BUSINESS_DAY', marginDays: 0, payDay: 1, referenceMonthOffset: 0, accountId: null, isAvailableCash: false,
      recurringTransactionId: null, values: [{ id: 'demo-trabalho-vale-valor', amount: BENEFIT_PER_DAY, startDate: '2022-03-01' }],
    }],
    vacations: [], fgtsBalances: [], fgtsWithdrawals: [], fgtsModes: [],
  }];
}

/** The months 'YYYY-MM' from the month of `from` to the month of `to`, both included. */
function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && out.length < 36; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** The forecast of the sample job between `from` and `to` ('YYYY-MM-DD'): salary, meal voucher and the 13th. */
export function demoPayrollEvents(w: DemoWorld, from: string | undefined, to: string | undefined): HouseholdPayrollEvents {
  const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : `${w.month}-01`;
  const end = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : lastDay(addMonths(w.month, 5));
  const months = monthsBetween(start, end);
  const inWindow = (day: string) => day >= start && day <= end;
  const salary: PayrollEvents['salary'] = months
    .map((month) => ({ month, paymentDate: `${month}-${String(PAY_DAY).padStart(2, '0')}` }))
    .filter((s) => inWindow(s.paymentDate))
    .map(({ month, paymentDate }) => ({
      competence: addMonths(month, -1), paymentDate, gross: PAYSLIP.gross, workedDays: 30, vacationDays: 0,
      net: PAYSLIP.net, liquid: PAYSLIP.net, benefit: 0, estimated: paymentDate > w.today,
      payroll: {
        salary: PAYSLIP.gross, extraEarnings: 0, fixedDeductions: 0, inss: PAYSLIP.inss, irrfAmount: PAYSLIP.irrf, fgts: PAYSLIP.fgts,
        net: PAYSLIP.net, warnings: [], tables: { inss: 'demo', irrf: 'demo', fgts: 'demo' },
      },
    }));
  const benefits: PayrollEvents['benefits'] = months
    .map((month) => `${month}-01`)
    .filter(inWindow)
    .map((paymentDate) => ({
      itemId: JOB_BENEFIT_ID, name: 'Vale-refeição', referenceMonth: paymentDate.slice(0, 7), paymentDate,
      ratePerDay: BENEFIT_PER_DAY, weekdays: BENEFIT_DAYS, holidayDays: 0, vacationDays: 0, marginDays: 0, countedDays: BENEFIT_DAYS,
      amount: round2(BENEFIT_PER_DAY * BENEFIT_DAYS), estimated: true, isAvailableCash: false, accountId: null, recurringTransactionId: null,
      holidays: [], warnings: [],
    }));
  const half = round2(PAYSLIP.gross / 2);
  const thirteenth: PayrollEvents['thirteenth'] = [...new Set(months.map((m) => Number(m.slice(0, 4))))].flatMap((year) => {
    const detail = {
      avos: 12, total: PAYSLIP.gross,
      first: { date: `${year}-11-30`, amount: half },
      second: { date: `${year}-12-20`, gross: half, inss: PAYSLIP.inss, irrf: PAYSLIP.irrf, net: round2(half - PAYSLIP.inss - PAYSLIP.irrf) },
      warnings: [],
    };
    return [
      // P48 09: a first installment already paid comes as received two days later, a little less (previsto × recebido)
      { year, installment: 1 as const, date: detail.first.date, net: half, estimated: detail.first.date > w.today, thirteenth: detail,
        received: detail.first.date <= w.today ? { transactionId: `demo-13-${year}`, date: `${year}-12-02`, amount: round2(half - 37.5) } : null },
      { year, installment: 2 as const, date: detail.second.date, net: detail.second.net, estimated: detail.second.date > w.today, thirteenth: detail, received: null },
    ].filter((t) => inWindow(t.date));
  });
  const monthIncome: MonthIncome[] = months.map((month) => {
    const salaryOf = salary.filter((s) => s.paymentDate.startsWith(month)).reduce((s, e) => s + e.net, 0);
    const thirteenthOf = thirteenth.filter((t) => t.date.startsWith(month)).reduce((s, e) => s + e.net, 0);
    return {
      month, salary: round2(salaryOf), benefits: 0, thirteenth: round2(thirteenthOf), vacation: 0, birthday: 0,
      total: round2(salaryOf + thirteenthOf), estimated: month > w.month ? round2(salaryOf + thirteenthOf) : 0,
    };
  });
  return {
    from: start, to: end, today: w.today,
    employments: [{
      employmentId: DEMO_JOB_ID, salary, thirteenth, vacations: [], birthdayWithdrawals: [],
      fgts: { basis: null, months: [] }, benefits, months: monthIncome,
    }],
  };
}

/* ---------- Patrimônio ---------- */

const balanceOf = (w: DemoWorld, id: string): number => Number(w.accounts.find((a) => a.id === id)?.balance ?? 0);
const nameOf = (w: DemoWorld, id: string): string => String(w.accounts.find((a) => a.id === id)?.name ?? '');

/**
 * The household's worth over `count` months ending in the current one. The last month is today's: the checking and the
 * reserve accounts, the portfolio and the card invoice (negative). Earlier months walk the checking account back by
 * each month's surplus; the reserve and the portfolio stay (invented).
 */
export function demoNetWorth(w: DemoWorld, count: number): NetWorthResponse {
  const months = Array.from({ length: count }, (_, i) => addMonths(w.month, i - count + 1));
  const flows = months.map((month) => {
    const lines = w.transactions.filter((t) => t.paid && t.date.slice(0, 7) === month && t.accountId === DEMO_CHECKING_ID);
    const income = round2(lines.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0));
    const expense = round2(lines.filter((t) => t.type === 'EXPENSE').reduce((s, t) => s + t.amount, 0));
    return { income, expense, surplus: round2(income - expense) };
  });
  const reserve = balanceOf(w, DEMO_SAVINGS_ID);
  let checking = balanceOf(w, DEMO_CHECKING_ID);
  const rows: NetWorthMonth[] = new Array(count);
  for (let i = count - 1; i >= 0; i -= 1) {
    const cardDebt = -invoiceExpenses(w.transactions, months[i]);
    const f = flows[i];
    rows[i] = {
      month: months[i], cash: round2(checking), investments: DEMO_PORTFOLIO_VALUE, reserves: reserve, fgts: 0, cardDebt: round2(cardDebt),
      total: round2(checking + DEMO_PORTFOLIO_VALUE + reserve + cardDebt),
      savings: { income: f.income, expense: f.expense, surplus: f.surplus, contributed: 0, rate: f.income > 0 ? round2(f.surplus / f.income) : null },
    };
    checking = round2(checking - f.surplus);
  }
  const last = rows[count - 1];
  const composition: NetWorthItem[] = [
    { kind: 'cash', id: DEMO_CHECKING_ID, name: nameOf(w, DEMO_CHECKING_ID), amount: last.cash, estimated: false, valuationDate: null },
    { kind: 'reserve', id: DEMO_SAVINGS_ID, name: nameOf(w, DEMO_SAVINGS_ID), amount: last.reserves, estimated: false, valuationDate: null },
    { kind: 'investment', id: DEMO_BROKER_ID, name: nameOf(w, DEMO_BROKER_ID), amount: last.investments, estimated: false, valuationDate: w.today },
    { kind: 'card', id: DEMO_CARD_ID, name: nameOf(w, DEMO_CARD_ID), amount: last.cardDebt, estimated: false, valuationDate: null },
  ];
  return { currency: 'BRL', incomeBasis: 'realized', months: rows, composition };
}

/* ---------- Ajustes: the groups of Gastos ---------- */

const category = (categoryName: CategoryName, name: string) => ({ categoryName, name, isSystem: true });

export function demoCategoryGroups(): CategoryGroupList {
  return {
    groups: [
      { id: 'demo-grupo-casa', name: 'Casa', sortOrder: 0, color: null, isHousing: true, categories: [category(CategoryName.HOUSING, 'Moradia'), category(CategoryName.UTILITIES, 'Contas')] },
      {
        id: 'demo-grupo-dia', name: 'Dia a dia', sortOrder: 1, color: null, isHousing: false,
        categories: [category(CategoryName.GROCERIES, 'Supermercado'), category(CategoryName.RESTAURANT, 'Restaurante'), category(CategoryName.FUEL, 'Combustível'), category(CategoryName.PHARMACY, 'Farmácia')],
      },
      {
        id: 'demo-grupo-lazer', name: 'Lazer e assinaturas', sortOrder: 2, color: null, isHousing: false,
        categories: [category(CategoryName.ENTERTAINMENT, 'Lazer'), category(CategoryName.SUBSCRIPTIONS, 'Assinaturas'), category(CategoryName.ONLINE_SHOPPING, 'Compras Online')],
      },
    ],
    ungrouped: [category(CategoryName.HEALTHCARE, 'Saúde')],
  };
}
