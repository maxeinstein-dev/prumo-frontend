import type { GoalCoverage, GoalSavings } from '../utils/goalPositions';
import { TransactionType, CategoryType } from '../lib/enums';
import type { ForecastDetail, ForecastStrategy } from '../utils/forecastStrategy';

export interface TransactionSplit {
  userId: string;
  amount: number;
  accountId?: string; // Account to pay from (optional)
}

export interface Transaction {
  id?: string;
  userId?: string;
  description: string;
  amount: number;
  type: TransactionType;
  category?: string; // Display name (for lists). Optional for transfers.
  categoryName?: string; // Enum or "CUSTOM:uuid" for API and forms.
  date: Date;
  paid?: boolean; // Flag para indicar se a transação já foi paga/recebida
  accountId?: string;
  fromAccountId?: string; // Para transferências
  toAccountId?: string; // Para transferências
  relatedEntityId?: string; // Para alocações (ID do cartão de crédito)
  isSplit?: boolean; // Indica se a transação é dividida entre membros
  splits?: TransactionSplit[]; // Array de splits quando isSplit é true
  recurringTransactionId?: string;
  installmentId?: string;
  installmentNumber?: number;
  totalInstallments?: number;
  attachmentUrl?: string;
  notes?: string;
  /** Reference month 'YYYY-MM' (competencia): the month the money belongs to when it is not the month of `date`; null/absent = the month of the date. */
  competenceMonth?: string | null;
  /** Estorno: an INCOME that cancels an expense; it is not income (the totals and budgets take it off the spending). */
  isRefund?: boolean;
  /** P48 ticket 01: the purchase this refund gives back (null = a loose refund, or not a refund). */
  refundOfTransactionId?: string | null;
  /** P48 ticket 01, on a purchase: how much was refunded and how much can still be (the server's numbers; absent from an older server). */
  refundedAmount?: number;
  refundableAmount?: number;
  /** P48 ticket 03: what the refunds are counted against: the row, or the sum of its installments (the whole purchase). */
  purchaseTotal?: number;
  /** Where the row came from (ofx:, pluggy:, notif:, maxfin:); null = typed by hand. A bank or notification row really left the account. */
  sourceRef?: string | null;
  /** P44: the person who paid this expense (no account; the share "I owe" is kept by the server). */
  paidByPersonId?: string;
  paidByPersonName?: string;
  /** Statement of one account: the signed effect of the row on that account (a transfer: -amount at the origin, +amount at the destination). */
  accountAmount?: number;
  /** P48 07: sent only on creation ("Lançar a partir deste" in the Fluxo): the entry IS this occurrence of the recurrence. */
  occurrenceOf?: { recurringId: string; dueDate: string };
  /** P48 08: sent only on creation ("Lançar a partir deste" on a 13th, vacation or FGTS withdrawal): the entry covers that event. */
  payrollEvent?: { employmentId: string; key: string };
  /** P48 08: the key of the event of an employment the entry covers (read); null = none. */
  payrollEventKey?: string | null;
  /** The forecast the entry came from (read); null = none. */
  plannedAmount?: number | null;
}

export interface Category {
  id?: string;
  userId?: string;
  name: string;
  description?: string;
}

export interface CategoryData {
  name: string;
  receita: number;
  despesa: number;
  total: number;
}

export interface MonthlyComparison {
  month: string;
  receita: number;
  despesa: number;
  saldo: number;
}

export interface Budget {
  id?: string;
  userId?: string;
  category: string;
  categoryName?: string; // Enum or "CUSTOM:uuid" for API and forms.
  /** The ceiling in reais for the month; null = a percentage of an income base that is not defined (never zero). */
  amount: number | null;
  /** P27 L6: `fixed` (an amount typed) or `share` (a percentage of the income base), and that percentage. */
  limitForm?: 'fixed' | 'share';
  incomeSharePercent?: number | null;
  month: Date;
  type: TransactionType;
  /** How the budget is measured: the full spending (WHOLE, kept together) or the own share (OWN_SHARE, kept separately). */
  measure?: 'WHOLE' | 'OWN_SHARE';
}

export interface RecurringTransaction {
  id?: string;
  userId?: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: string;
  categoryName?: string; // Enum or "CUSTOM:uuid" for API and forms.
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
  startDate: Date;
  endDate?: Date;
  nextDueDate: Date;
  accountId?: string;
  /** P44: the default payer (a person who pays this bill); the occurrence is born pending and the baixa asks who paid. */
  paidByPersonId?: string | null;
  paidByPersonName?: string | null;
  isActive: boolean;
  /** The amount follows the most recent occurrence the user adjusts (phase 5). */
  followLastAmount?: boolean;
  /** YYYY-MM-DD of the newest occurrence up to today + 31 days; null when none; undefined when the server does not say. */
  lastOccurrenceDate?: string | null;
  /** Months between an occurrence's date and the month it refers to (1 = the following month); null/absent = same month. */
  competenceOffsetMonths?: number | null;
  /** P34 L3: due dates the user skipped ("Pular este mês"), newest first. */
  skippedDates?: string[];
  /** The employment benefit feeding this recurrence (absent on an older server). */
  linkedBenefit?: { name: string; referenceMonthOffset: number } | null;
  /** Early-payment discount: limit day of the month (1-31), kind and value (reais or %); the three together or none. */
  earlyDiscountDay?: number | null;
  earlyDiscountType?: 'FIXED' | 'PERCENT' | null;
  earlyDiscountValue?: number | null;
  /** The discount of the next occurrence while it can still be had (list only); null/absent otherwise. */
  earlyDiscount?: { limitDate: string; fullAmount: number; discountedAmount: number; savings: number } | null;
  /** How the amount of the next occurrence is forecast; absent (an older server) or 'LAST' = the last value. */
  forecastStrategy?: ForecastStrategy;
  /** CONSERVATIVE: how many confirmed values to look at; null = the default of the kind (6 income, 3 expense). */
  forecastWindow?: number | null;
  /** PER_BUSINESS_DAY: amount per business day. */
  dailyRate?: number | null;
  /** PER_BUSINESS_DAY: business days discounted from the month. */
  safetyBusinessDays?: number;
  /** PER_BUSINESS_DAY: "dias sem vale", 'MM-DD' (every year) or 'YYYY-MM-DD'. */
  nonWorkingDays?: string[];
  /** PER_BUSINESS_DAY: optional holidays that do not count ('CARNIVAL', 'CORPUS_CHRISTI'). */
  optionalHolidays?: string[];
  /** Other names the bank or card machine prints for this charge (empty list when none). */
  aliases?: string[];
  /** P19: default split of every occurrence (empty when none); the form sends a list, null clears. */
  defaultShares?: import('../utils/defaultSplit').DefaultShare[];
  /** P19, form -> context only: what to send as `defaultShares` (list, null clears, undefined keeps). */
  defaultSharesToSend?: Array<{ personId: string; percent: number }> | null;
  /** Server-computed: what the next occurrence is expected to carry and how it was reached. */
  forecast?: ForecastDetail | null;
}

import { AccountType } from '../constants/accountTypes';

export interface Account {
  id?: string;
  userId?: string;
  name: string;
  type: AccountType;
  balance: number; // Legacy field - mantido para compatibilidade
  /** P36: the day the opening balance is from ('YYYY-MM-DD', or an ISO at midnight UTC from the server); the Patrimônio counts the account from it. */
  openingBalanceDate?: string | null;
  totalBalance?: number; // Saldo total (available + allocated)
  availableBalance?: number; // Saldo disponível para uso
  allocatedBalance?: number; // Saldo alocado como garantia
  color?: string;
  icon?: string;
  // Campos específicos para cartões de crédito
  creditLimit?: number; // Limite do cartão
  totalLimit?: number; // Limite total (creditLimit + allocatedBalance)
  availableLimit?: number; // Limite disponível (totalLimit - dívida atual)
  dueDay?: number; // Dia de vencimento da fatura (1-31)
  closingDay?: number; // Dia de fechamento da fatura (1-31)
  linkedAccountId?: string; // Cartão: conta que paga a fatura (o Fluxo desconta a fatura dela; também dá a cor)
  // Campos para contas compartilhadas
  isPersonal?: boolean; // true se for conta pessoal compartilhada
  accountOwnerId?: string | null; // ID do dono da conta (null para contas da household, userId para contas compartilhadas)
}

export interface SavingsGoal {
  id?: string;
  userId?: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: Date;
  accountId?: string;
  /** P03 plan: reserve or provision, monthly contribution, its day (1..28) and the due month of a provision. */
  kind?: GoalKind;
  monthlyContribution?: number | null;
  contributionDay?: number | null;
  dueMonth?: string | null;
  /** Where this month's contribution stands (read only). */
  thisMonth?: GoalThisMonth;
  /** P21 L4: the value comes from the open investment positions linked to the goal (read only). */
  fromPositions?: boolean;
  positionsCount?: number;
  /** The savings of the bank linked to the goal. */
  savings?: GoalSavings[];
  /** EMERGENCY only; null while there is no spending to compare with. */
  coverage?: GoalCoverage | null;
  valueDate?: string | null;
  estimated?: boolean;
  noQuote?: boolean;
  /** RETIREMENT: the numbers of the server (read only) and the premises the form sends. */
  retirement?: GoalRetirement | null;
  monthlyIncome?: number;
  realRatePct?: number;
  targetAge?: number | null;
}

import { User } from 'firebase/auth';
import type { GoalKind, GoalThisMonth } from '../utils/savingsGoalsPlan';
import type { GoalRetirement } from '../utils/retirement';

export interface AuthContextType {
  currentUser: User | null;
  signup: (email: string, password: string, referralCode?: string) => Promise<{ user: User }>;
  login: (email: string, password: string) => Promise<{ user: User }>;
  loginWithGoogle: (referralCode?: string) => Promise<{ user: User }>;
  /** Ends the session; remoteSignOutFailed means Firebase could not be signed out (the screen warns). */
  logout: () => Promise<{ remoteSignOutFailed: boolean }>;
  /** Backend sign-in mode, once known (local: email and password against the backend itself). */
  authMode?: 'local' | 'firebase';
  /** Whether new local accounts can be created (AUTH_ALLOW_REGISTRATION); true outside local mode. */
  registrationEnabled?: boolean;
}

/** Minimal custom category for display/color/icon resolution. */
export interface CustomCategoryInfo {
  id: string;
  name: string;
  type?: CategoryType;
  color?: string | null;
  icon?: string | null;
}

export interface TransactionsContextType {
  transactions: Transaction[];
  categories: Category[];
  /** Custom categories (isSystem=false) for resolution in getCategoryDisplayName, etc. */
  customCategories: CustomCategoryInfo[];
  budgets: Budget[];
  recurringTransactions: RecurringTransaction[];
  accounts: Account[];
  savingsGoals: SavingsGoal[];
  loading: boolean;
  /** Per list: the request failed and there is no data to show (a failure, not an empty list). */
  loadFailed: { transactions: boolean; accounts: boolean; budgets: boolean; recurring: boolean; savingsGoals: boolean };
  /** Asks again for the lists that failed to load. */
  retryLoad: () => void;
  /** Resolves with the id of the created transaction (undefined when the server did not answer one). */
  addTransaction: (transaction: Omit<Transaction, 'id' | 'userId'>) => Promise<string | undefined | void>;
  /** Like addTransaction, also saying whether the server linked the entry to a recurrence (P34 L3). */
  addTransactionLinked: (transaction: Omit<Transaction, 'id' | 'userId'>) => Promise<{ id?: string; linked: { id: string; description: string; differentAccount: boolean } | null; coversPayrollEvent?: boolean }>;
  /** Undo of that link (PATCH with recurringTransactionId null). */
  unlinkRecurrence: (recurringId: string, transactionId: string) => Promise<void>;
  /** P48 08: the entry stops covering the event of the employment (PATCH with payrollEvent null); the forecast comes back. */
  uncoverPayrollEvent: (transactionId: string) => Promise<void>;
  /** Resolves with the notice of the recurrence the server updated (phase 5), when it did. */
  updateTransaction: (id: string, transaction: Partial<Transaction>) => Promise<TransactionUpdateOutcome | void>;
  /** P48 ticket 02: `refunds` says what happens to the refunds linked to a purchase (without it the server refuses one that has any). */
  deleteTransaction: (id: string, options?: { refunds?: 'delete' | 'keep' }) => Promise<void>;
  addCategory: (category: Omit<Category, 'id' | 'userId'>) => Promise<void>;
  updateCategory: (id: string, category: Partial<Category>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  addBudget: (budget: Omit<Budget, 'id' | 'userId'>) => Promise<void>;
  updateBudget: (id: string, budget: Partial<Budget>) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addRecurringTransaction: (recurring: Omit<RecurringTransaction, 'id' | 'userId'>) => Promise<string>;
  updateRecurringTransaction: (id: string, recurring: Partial<RecurringTransaction>) => Promise<void>;
  deleteRecurringTransaction: (id: string) => Promise<void>;
  addAccount: (account: Omit<Account, 'id' | 'userId'>) => Promise<void>;
  updateAccount: (id: string, account: Partial<Account>) => Promise<void>;
  deleteAccount: (id: string, deleteTransactions?: boolean) => Promise<void>;
  addSavingsGoal: (goal: Omit<SavingsGoal, 'id' | 'userId'>) => Promise<void>;
  updateSavingsGoal: (id: string, goal: Partial<SavingsGoal>) => Promise<void>;
  deleteSavingsGoal: (id: string) => Promise<void>;
  createInstallments: (transaction: Omit<Transaction, 'id' | 'userId'>, installments: number) => Promise<string[]>;
  createTransfer: (data: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description?: string;
    date: Date;
    notes?: string;
    /** Only an aporte (into an investment account) carries one (P24). */
    categoryName?: string;
  }) => Promise<void>;
  exportToCSV: () => void;
  processRecurringTransactions: () => Promise<void>;
}

export type WidgetId = 
  | 'creditCards'
  | 'trends'
  | 'forecast'
  | 'savingsGoals'
  | 'projectedBalance'
  | 'balanceEvolution'
  | 'monthlyComparison'
  | 'insights'
  | 'budgetVsRealized'
  | 'fixedVsVariable'
  | 'dailyCashFlow'
  | 'spendingHeatmap'
  | 'incomeSplit';

export interface WidgetConfig {
  id: WidgetId;
  enabled: boolean;
  order: number;
}

export interface DashboardPreferences {
  widgets: WidgetConfig[];
  updatedAt?: Date;
}

/** What an edit of a transaction tells beyond the saved row: the recurrence that took the new amount, and what became of the split (P37 L2). */
export interface TransactionUpdateOutcome {
  recurringUpdated?: { id: string; amount: number };
  /** The parts with people followed the new amount. */
  sharesRecalculated?: { amount: number; myPart: number; shares: Array<{ personId: string; amount: number }> };
  /** The parts did not follow (exact values, or an older split): the user adjusts the division. */
  sharesOutOfSync?: { amount: number; theirTotal: number; myPart: number };
}
