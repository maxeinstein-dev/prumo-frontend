/**
 * Invented data of the demo mode (/demo). Nothing here comes from a real account: names are generic and amounts are
 * made up. Everything is built from "today", so the demo always shows the current month. Pure: no React, no storage,
 * no network (tests/t107_demo_mode.mts).
 */
import { CategoryName } from '../lib/enums';

export const DEMO_HOUSEHOLD_ID = 'demo-casa';
export const DEMO_USER_ID = 'demo-usuario';
export const DEMO_EMAIL = 'visitante@demo.prumo';

const CHECKING = 'demo-conta-corrente';
const SAVINGS = 'demo-reserva';
const CARD = 'demo-cartao';
const BROKER = 'demo-corretora';
export const DEMO_BROKER_ID = BROKER;
export const DEMO_BROKER_NAME = 'Corretora';
/** What the invented portfolio is worth (demoMore.ts adds it up the same; tests/t112_demo_more.mts checks). */
const BROKER_BALANCE = 6400;
export const DEMO_CARD_ID = CARD;
export const DEMO_CASH_ACCOUNT_IDS = [CHECKING, SAVINGS];
/** The invented person who paid a bill of the household (P44): no account of the visitor is debited. */
export const DEMO_PAYER = { id: 'demo-pessoa-julia', name: 'Júlia (exemplo)' };

const CARD_CLOSING_DAY = 25;
const CARD_DUE_DAY = 5;
const CARD_LIMIT = 6000;
const CHECKING_BALANCE = 4380.55;
const SAVINGS_BALANCE = 18200;

export type DemoTxType = 'INCOME' | 'EXPENSE' | 'TRANSFER';

export interface DemoTransaction {
  id: string;
  householdId: string;
  type: DemoTxType;
  description: string;
  amount: number;
  categoryName: CategoryName;
  /** Absent on an expense another person paid (it has no account). */
  accountId?: string;
  /** P44: the person who paid the expense (or who pays it by default, on a pending occurrence). */
  paidByPerson?: { id: string; name: string };
  recurringTransactionId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  date: string;
  paid: boolean;
  createdAt: string;
  updatedAt: string;
}

interface Template {
  key: string;
  day: number;
  type: 'INCOME' | 'EXPENSE';
  description: string;
  amount: number;
  categoryName: CategoryName;
  accountId?: string;
  /** The person who paid it: the line has no account (P44). */
  paidBy?: { id: string; name: string };
  /** With `paidBy` on a recurrence: the occurrence of the current month is still pending (to settle: who paid?). */
  pendingNow?: boolean;
  /** Months (0 = current, 1 = previous...) in which the line does not happen. */
  skip?: number[];
  /** Repeats every month and is forecast ahead (salary, rent, bills). */
  recurring?: boolean;
}

const TEMPLATES: Template[] = [
  { key: 'salario', day: 5, type: 'INCOME', description: 'Salário', amount: 7800, categoryName: CategoryName.SALARY, accountId: CHECKING, recurring: true },
  { key: 'freela', day: 20, type: 'INCOME', description: 'Projeto freelance', amount: 1200, categoryName: CategoryName.FREELANCE, accountId: CHECKING, skip: [1] },
  { key: 'aluguel', day: 10, type: 'EXPENSE', description: 'Aluguel', amount: 2100, categoryName: CategoryName.HOUSING, accountId: CHECKING, recurring: true },
  { key: 'luz', day: 12, type: 'EXPENSE', description: 'Conta de luz', amount: 186.4, categoryName: CategoryName.UTILITIES, accountId: CHECKING, recurring: true },
  { key: 'internet', day: 15, type: 'EXPENSE', description: 'Internet', amount: 119.9, categoryName: CategoryName.UTILITIES, accountId: CHECKING, recurring: true },
  { key: 'energia', day: 1, type: 'EXPENSE', description: 'Energia da casa', amount: 94.5, categoryName: CategoryName.UTILITIES, paidBy: DEMO_PAYER },
  // P44 L7: a bill the household splits; half is the user's part, the default payer is Júlia; this month's occurrence waits for the baixa
  { key: 'agua', day: 1, type: 'EXPENSE', description: 'Conta de água', amount: 44.2, categoryName: CategoryName.UTILITIES, accountId: CHECKING, recurring: true, paidBy: DEMO_PAYER, pendingNow: true },
  { key: 'mercado1', day: 3, type: 'EXPENSE', description: 'Supermercado', amount: 318.75, categoryName: CategoryName.GROCERIES, accountId: CHECKING },
  { key: 'mercado2', day: 11, type: 'EXPENSE', description: 'Supermercado', amount: 284.3, categoryName: CategoryName.GROCERIES, accountId: CHECKING },
  { key: 'mercado3', day: 18, type: 'EXPENSE', description: 'Feira', amount: 96.5, categoryName: CategoryName.GROCERIES, accountId: CHECKING },
  { key: 'mercado4', day: 26, type: 'EXPENSE', description: 'Supermercado', amount: 402.1, categoryName: CategoryName.GROCERIES, accountId: CHECKING },
  { key: 'combustivel1', day: 8, type: 'EXPENSE', description: 'Posto de combustível', amount: 230, categoryName: CategoryName.FUEL, accountId: CHECKING },
  { key: 'combustivel2', day: 22, type: 'EXPENSE', description: 'Posto de combustível', amount: 215.6, categoryName: CategoryName.FUEL, accountId: CHECKING },
  { key: 'farmacia', day: 14, type: 'EXPENSE', description: 'Farmácia', amount: 64.8, categoryName: CategoryName.PHARMACY, accountId: CHECKING },
  { key: 'restaurante1', day: 2, type: 'EXPENSE', description: 'Restaurante', amount: 89.9, categoryName: CategoryName.RESTAURANT, accountId: CARD },
  { key: 'restaurante2', day: 9, type: 'EXPENSE', description: 'Pizzaria', amount: 142.5, categoryName: CategoryName.RESTAURANT, accountId: CARD },
  { key: 'restaurante3', day: 16, type: 'EXPENSE', description: 'Padaria', amount: 37.2, categoryName: CategoryName.RESTAURANT, accountId: CARD },
  { key: 'restaurante4', day: 23, type: 'EXPENSE', description: 'Restaurante', amount: 110.3, categoryName: CategoryName.RESTAURANT, accountId: CARD },
  { key: 'video', day: 6, type: 'EXPENSE', description: 'Streaming de vídeo', amount: 39.9, categoryName: CategoryName.SUBSCRIPTIONS, accountId: CARD },
  { key: 'musica', day: 6, type: 'EXPENSE', description: 'Streaming de música', amount: 21.9, categoryName: CategoryName.SUBSCRIPTIONS, accountId: CARD },
  { key: 'loja', day: 13, type: 'EXPENSE', description: 'Loja online', amount: 249, categoryName: CategoryName.ONLINE_SHOPPING, accountId: CARD, skip: [2] },
  { key: 'cinema', day: 19, type: 'EXPENSE', description: 'Cinema', amount: 72, categoryName: CategoryName.ENTERTAINMENT, accountId: CARD },
  { key: 'academia', day: 7, type: 'EXPENSE', description: 'Academia', amount: 109.9, categoryName: CategoryName.HEALTHCARE, accountId: CARD },
];

const MONTHS_OF_HISTORY = 3;

export const round2 = (n: number): number => Math.round(n * 100) / 100;
const pad = (n: number): string => String(n).padStart(2, '0');

/** "YYYY-MM-DD" of a date, in UTC (the demo has no time zone of its own). */
export const ymd = (d: Date): string => d.toISOString().slice(0, 10);
export const monthKeyOf = (d: Date): string => ymd(d).slice(0, 7);
const daysInMonth = (year: number, month0: number): number => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

/** The month key `offset` months away from `key` ("2026-12", -1 -> "2026-11"). */
export function addMonths(key: string, offset: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return monthKeyOf(d);
}

function dateIn(key: string, day: number): string {
  const [y, m] = key.split('-').map(Number);
  return `${key}-${pad(Math.min(day, daysInMonth(y, m - 1)))}`;
}

export function addDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return ymd(d);
}

/** The closing date of the card invoice of `key`, and the purchases window that closes on it. */
export function invoiceWindow(key: string): { from: string; to: string; closingDate: string; dueDate: string } {
  const closingDate = dateIn(key, CARD_CLOSING_DAY);
  const from = addDays(dateIn(addMonths(key, -1), CARD_CLOSING_DAY), 1);
  return { from, to: closingDate, closingDate, dueDate: dateIn(addMonths(key, 1), CARD_DUE_DAY) };
}

/** The invoice month a card purchase of `date` belongs to. */
export function invoiceMonthOf(date: string): string {
  const key = date.slice(0, 7);
  return date > dateIn(key, CARD_CLOSING_DAY) ? addMonths(key, 1) : key;
}

export interface DemoWorld {
  today: string;
  month: string;
  transactions: DemoTransaction[];
  accounts: Array<Record<string, unknown>>;
}

function tx(over: Partial<DemoTransaction> & Pick<DemoTransaction, 'id' | 'type' | 'description' | 'amount' | 'categoryName' | 'date'>, stamp: string): DemoTransaction {
  return { householdId: DEMO_HOUSEHOLD_ID, paid: true, createdAt: stamp, updatedAt: stamp, ...over };
}

/** The whole invented account at `now`: every line up to today, newest first, and the account balances. */
export function buildWorld(now: Date): DemoWorld {
  const today = ymd(now);
  const month = monthKeyOf(now);
  const stamp = `${today}T12:00:00.000Z`;
  const lines: DemoTransaction[] = [];
  for (let back = MONTHS_OF_HISTORY - 1; back >= 0; back -= 1) {
    const key = addMonths(month, -back);
    for (const t of TEMPLATES) {
      if (t.skip?.includes(back)) continue;
      const date = dateIn(key, t.day);
      if (date > today) continue;
      lines.push(tx({ id: `demo-${key}-${t.key}`, type: t.type, description: t.description, amount: t.amount, categoryName: t.categoryName, accountId: t.paidBy ? undefined : t.accountId, ...(t.paidBy && { paidByPerson: t.paidBy }), ...(t.paidBy && t.recurring && { recurringTransactionId: `demo-rec-${t.key}` }), ...(t.pendingNow && back === 0 && { paid: false }), date }, stamp));
    }
  }
  // Card invoices already due are paid from the checking account on the due day.
  for (let back = MONTHS_OF_HISTORY; back >= 1; back -= 1) {
    const key = addMonths(month, -back);
    const { dueDate } = invoiceWindow(key);
    if (dueDate > today) continue;
    const total = invoiceExpenses(lines, key);
    if (total <= 0) continue;
    lines.push(tx({ id: `demo-${key}-fatura`, type: 'TRANSFER', description: 'Pagamento da fatura do cartão', amount: total, categoryName: CategoryName.TRANSFER, accountId: CHECKING, fromAccountId: CHECKING, toAccountId: CARD, date: dueDate }, stamp));
  }
  lines.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));

  const openTotal = round2(cardDebt(lines, today));
  const accounts = [
    account(CHECKING, 'Conta corrente', 'CHECKING', CHECKING_BALANCE, '#2563eb', stamp),
    account(SAVINGS, 'Reserva de emergência', 'SAVINGS', SAVINGS_BALANCE, '#16a34a', stamp),
    {
      ...account(CARD, 'Cartão de crédito', 'CREDIT', -openTotal, '#7c3aed', stamp),
      creditLimit: CARD_LIMIT,
      totalLimit: CARD_LIMIT,
      availableLimit: round2(CARD_LIMIT - openTotal),
      closingDay: CARD_CLOSING_DAY,
      dueDay: CARD_DUE_DAY,
      linkedAccountId: CHECKING,
    },
    account(BROKER, 'Corretora', 'INVESTMENT', BROKER_BALANCE, '#0f766e', stamp),
  ];
  return { today, month, transactions: lines, accounts };
}

function account(id: string, name: string, type: string, balance: number, color: string, stamp: string): Record<string, unknown> {
  return {
    id, householdId: DEMO_HOUSEHOLD_ID, name, type, balance, totalBalance: balance, availableBalance: balance, allocatedBalance: 0,
    color, icon: null, isActive: true, isPersonal: false, createdAt: stamp, updatedAt: stamp,
  };
}

/** Card purchases of the invoice of `key`. */
export function invoiceLines(lines: DemoTransaction[], key: string): DemoTransaction[] {
  const { from, to } = invoiceWindow(key);
  return lines.filter((t) => t.accountId === CARD && t.type === 'EXPENSE' && t.date >= from && t.date <= to);
}

/** The total of the card purchases of the invoice of `key` (also the card debt of a month on Patrimônio, P47 #09). */
export function invoiceExpenses(lines: DemoTransaction[], key: string): number {
  return round2(invoiceLines(lines, key).reduce((s, t) => s + t.amount, 0));
}

/** What is owed on the card: every purchase not covered by a payment yet. */
function cardDebt(lines: DemoTransaction[], today: string): number {
  const spent = lines.filter((t) => t.accountId === CARD && t.type === 'EXPENSE' && t.date <= today).reduce((s, t) => s + t.amount, 0);
  const paid = lines.filter((t) => t.toAccountId === CARD).reduce((s, t) => s + t.amount, 0);
  return spent - paid;
}

export { CHECKING as DEMO_CHECKING_ID, SAVINGS as DEMO_SAVINGS_ID, TEMPLATES as DEMO_TEMPLATES, CARD_LIMIT as DEMO_CARD_LIMIT };
