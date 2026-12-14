/**
 * Pure logic of the mobile add sheet (lote R2, below 768 px). No React here.
 * Amounts are in cents while typing and in reais when they leave for the form, as the form itself does.
 */
import { appTx } from './appTexts';
import type { QuickSplitPrefill } from './defaultSplit';

import { effectiveClosingDay } from './closingDay';
import { invoiceMonthOf, monthWithYear } from './installmentScreens';

/** Minimal storage shape, so the functions take localStorage or a stub. */
export interface RecentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** How many recent values a list keeps. */
export const RECENT_LIMIT = 8;

/** Only the digits count; at most 11 digits, as the prototype does. */
export function amountDigitsToCents(raw: string): number {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 11);
  return digits ? parseInt(digits, 10) : 0;
}

/** The amount as typed in the field: no currency symbol, `decimalPlaces` after the separator. */
export function formatAmountInput(cents: number, decimalPlaces: number, locale: string): string {
  const divisor = decimalPlaces === 0 ? 1 : 100;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(cents / divisor);
}

/** The options with the recently used ones first (in recency order); the rest keep the default order. */
export function orderByRecent(options: readonly string[], recent: readonly string[]): string[] {
  const inOptions = recent.filter((value, index) => options.includes(value) && recent.indexOf(value) === index);
  const rest = options.filter((value) => !inOptions.includes(value));
  return [...inOptions, ...rest];
}

/** The list after `value` was used: it goes to the front, without duplicates, and the list is capped. */
export function rememberRecent(list: readonly string[], value: string, limit: number = RECENT_LIMIT): string[] {
  return [value, ...list.filter((item) => item !== value)].slice(0, limit);
}

/** Storage key: each household, each type (expense or income) and each kind (category or account) apart. */
export function recentStorageKey(householdId: string, type: 'EXPENSE' | 'INCOME', kind: 'category' | 'account'): string {
  return `prumo.addSheet.recent.${householdId}.${type}.${kind}`;
}

/** The saved list; a broken or blocked storage gives an empty list and never throws. */
export function readRecent(storage: RecentStorage | null, key: string): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Saves the list; a blocked storage is ignored (the sheet still works, without history). */
export function writeRecent(storage: RecentStorage | null, key: string, list: readonly string[]): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(list));
  } catch {
    // Private window or blocked site data: no history, nothing else changes.
  }
}

/** The date for the "Hoje" and "Ontem" pills; the time of day is kept. */
export function dateChipDate(chip: 'today' | 'yesterday', now: Date): Date {
  const date = new Date(now.getTime());
  if (chip === 'yesterday') date.setDate(date.getDate() - 1);
  return date;
}

/**
 * Paid by default: a date today or earlier is paid, a future date is pending. The form opens paid for today's date;
 * the sheet also takes "Ontem", which must not show as late, so only a future date stays pending.
 */
export function paidForDate(date: Date, now: Date): boolean {
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return date.getTime() < startOfTomorrow.getTime();
}

/** The state of the sheet, as the screen keeps it. */
export interface AddSheetState {
  type: 'EXPENSE' | 'INCOME';
  amountCents: number;
  description: string;
  category: string;
  accountId: string;
  date: Date;
  /** The situation the user tapped (true = paid or received); null while untouched, so the date decides. */
  paidChoice?: boolean | null;
  /** P44: the person who paid (an expense only); null/absent = "Eu", with the account. */
  paidByPersonId?: string | null;
}

/**
 * Whether the lançamento starts paid: the user's tap wins; without a tap the date decides
 * (today or earlier paid, a later date pending).
 */
export function situationPaid(date: Date, now: Date, choice: boolean | null | undefined): boolean {
  if (choice === true || choice === false) return choice;
  return paidForDate(date, now);
}

/** The two situation pills of the sheet, in the words of the type. */
export function situationLabels(type: 'EXPENSE' | 'INCOME'): { paid: string; pending: string } {
  return type === 'INCOME'
    ? { paid: appTx('appAddReceived'), pending: appTx('appAddToReceive') }
    : { paid: appTx('appAddPaid'), pending: appTx('appAddPending') };
}

/** The message the sheet shows when "Lançar" has no amount; null when the amount is fine. */
export function sheetCreateError(state: Pick<AddSheetState, 'amountCents'>): string | null {
  return state.amountCents > 0 ? null : appTx('appAddAmountPositive');
}

/** The plain transaction the sheet creates: the same fields and defaults the form sends for a simple lançamento. */
export function toTransactionInput(state: AddSheetState, now: Date) {
  // P44: an expense another person paid has no account and is born paid (the money left their pocket, not an account)
  const payer = state.type === 'EXPENSE' && state.paidByPersonId ? state.paidByPersonId : null;
  return {
    description: state.description.trim(),
    amount: state.amountCents / 100,
    type: state.type,
    category: state.category,
    date: state.date,
    paid: payer ? true : situationPaid(state.date, now, state.paidChoice),
    accountId: payer ? '' : state.accountId,
    ...(payer && { paidByPersonId: payer }),
    installments: 1,
    fromAccountId: '',
    toAccountId: '',
  };
}

/**
 * What the full form offers for the account (P31 L4, decision 3): installments only on a credit card, a recurrence on
 * any account. The button of the sheet and the form read this, so the label cannot promise what the form does not show.
 */
export function fullFormOffers(accountType: string | undefined): { installments: boolean; recurring: boolean } {
  return { installments: accountType === 'CREDIT', recurring: true };
}

/** The button that opens the full form: it names only what the form will offer for the account. */
export function fullFormLabel(accountType: string | undefined, paidByPerson = false): string {
  // P44: an expense another person paid is neither in installments nor split: only the repeat is offered
  return !paidByPerson && fullFormOffers(accountType).installments ? appTx('appAddInstallRepeatSplit') : appTx('appAddRepeat');
}

/** What the full form opens with when "Parcelar, repetir ou dividir" is chosen (with the split chosen in the sheet, if any). */
export function toFullFormPrefill(state: AddSheetState, now: Date, split?: QuickSplitPrefill) {
  return {
    ...(split && { split }),
    type: state.type,
    amount: state.amountCents / 100,
    description: state.description.trim(),
    category: state.category,
    accountId: state.type === 'EXPENSE' && state.paidByPersonId ? '' : state.accountId,
    ...(state.type === 'EXPENSE' && state.paidByPersonId && { paidByPersonId: state.paidByPersonId }),
    date: state.date,
    paid: situationPaid(state.date, now, state.paidChoice),
  };
}

/** What the full form opens with when "Transferência" is chosen: the amount and the description carry over. */
export function toTransferPrefill(state: AddSheetState, now: Date) {
  return {
    type: 'TRANSFER' as const,
    amount: state.amountCents / 100,
    description: state.description.trim(),
    category: '',
    accountId: '',
    fromAccountId: '',
    toAccountId: '',
    date: state.date,
    paid: situationPaid(state.date, now, state.paidChoice),
  };
}

/** The accounts the sheet offers: every account the form offers, which leaves out investments. */
export function sheetAccounts<T extends { type: string }>(accounts: readonly T[]): T[] {
  return accounts.filter((account) => account.type !== 'INVESTMENT');
}

/** The state of the account row: the accounts in hand, still loading, or the search ended with none. */
export type AccountsRowState = 'loading' | 'empty' | 'ready';

export function accountsRowState(loading: boolean, count: number): AccountsRowState {
  if (count > 0) return 'ready';
  return loading ? 'loading' : 'empty';
}

/** The text the row shows in place of the pills; null when the pills are there. */
export function accountsRowMessage(state: AccountsRowState): string | null {
  if (state === 'loading') return appTx('appAddLoadingAccounts');
  if (state === 'empty') return appTx('appAddNoAccounts');
  return null;
}

/** "Lançar" before the accounts arrive asks to wait (the form would say the account is required). */
export function accountsNotReadyError(state: AccountsRowState, accountId: string): string | null {
  return state === 'loading' && !accountId ? appTx('appAddWaitAccounts') : null;
}

/**
 * The account the sheet suggests for a type: the last one used for that type (the history is kept per type), and an
 * income never suggests a card. A refund ("É estorno", an income that gives a purchase back) is read like an expense: the
 * card is the common case, and the caller passes the expense history. Without history, the first fitting account.
 */
export function suggestedAccountId<T extends { id?: string; type: string }>(
  accounts: readonly T[],
  type: 'EXPENSE' | 'INCOME',
  recentIds: readonly string[],
  isRefund = false,
): string {
  const fits = (account: T) => type === 'EXPENSE' || isRefund || account.type !== 'CREDIT';
  const fitting = accounts.filter(fits);
  for (const id of recentIds) {
    const found = fitting.find((account) => account.id === id);
    if (found) return found.id ?? '';
  }
  return fitting[0]?.id ?? '';
}

/** Whether the sheet holds something the user typed or chose (an amount, a description or a category). */
export function sheetHasData(state: Pick<AddSheetState, 'amountCents' | 'description' | 'category'>): boolean {
  return state.amountCents > 0 || state.description.trim() !== '' || state.category !== '';
}

/** What the check before sending calls the lançamento: a refund is an income marked "É estorno". */
export function summaryKind(type: 'EXPENSE' | 'INCOME', isRefund: boolean): 'Despesa' | 'Receita' | 'Estorno' {
  if (type === 'INCOME') return isRefund ? 'Estorno' : 'Receita';
  return 'Despesa';
}

/**
 * The invoice a card lançamento falls in ("Fatura de janeiro de 2027"), by the rule the app already has (the closing day
 * starts the next invoice); null for an account that is not a card.
 */
export function summaryInvoiceLine(
  account: { type: string; closingDay?: number | null; dueDay?: number | null } | null | undefined,
  date: Date,
): string | null {
  if (!account || account.type !== 'CREDIT') return null;
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return appTx('appSumInvoiceOf', { month: monthWithYear(invoiceMonthOf(day, effectiveClosingDay(account))) });
}
