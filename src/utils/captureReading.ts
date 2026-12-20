/**
 * Pure logic of what the notification reader understood (P01, lote D1c): the reading shown on a capture, the one-tap
 * confirm body, the reparse summary and the card-ending rules. No React, so tools/fe-tests/t49_capture_reading.mts runs
 * it under tsx (CAPTURE_READING_MODULE points it at a mutated copy).
 *
 * Money: the suggestion's `amount` is already in reais (the server derives it from the integer cents). The screen shows
 * it as it came and never computes it again from `parsed.amountCents`.
 */
import { appTx, type AppTextKey } from './appTexts';
import { appLabel, buildConfirmBody, draftFromSuggestion, type CaptureItem, type CaptureSuggestion, type ConfirmBodyResult } from './captureInbox';

/** The warnings the server sends (buildSuggestion); BANK_VALUE_DIFFERS since P50 04 (the bank has another value). */
export const CAPTURE_WARNINGS = ['POSSIBLE_OWN_TRANSFER', 'BANK_VALUE_DIFFERS'] as const;
export type CaptureWarning = (typeof CAPTURE_WARNINGS)[number];

/** How the money moved, as the reader names it (parsed.method), in the language in effect; null for an unknown one. */
export function methodText(method: string): string | null {
  switch (method) {
    case 'CREDIT': return appTx('appRdMethodCredit');
    case 'NUPAY': return 'NuPay';
    case 'PIX': return 'Pix';
    case 'TRANSFER': return appTx('appRdMethodTransfer');
    default: return null;
  }
}

/** The suggestion as GET /captures sends it since backend#52 (older answers have no cardLast4/warning). */
export type ReadSuggestion = CaptureSuggestion & { cardLast4?: string | null; warning?: string | null };

export interface CaptureReading {
  /** Reais, exactly the suggestion's amount. */
  amount: number | null;
  type: 'INCOME' | 'EXPENSE' | null;
  /** Where the money went, only as the reader read it (never the suggested description). */
  merchant: string | null;
  /** What names the capture in a list: the merchant, else the suggested description. */
  title: string | null;
  accountId: string | null;
  cardLast4: string | null;
  method: string | null;
  installments: number | null;
  warning: CaptureWarning | null;
  /** A notice or promotion with no transaction (reader kind IGNORE): the server dismisses it by itself. */
  notice: boolean;
  /** The reader took the capture for a refund (kind REFUND): the server confirms it as an income that cancels an expense. */
  refund: boolean;
}

const field = (parsed: unknown, key: string): unknown =>
  parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[key] : undefined;

const nonEmpty = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const CARD_LAST4 = /^\d{4}$/;

/** What the screen shows of a capture's reading. Fields of the wrong shape are dropped, never guessed. */
export function readingOf(item: Pick<CaptureItem, 'parsed'> & { suggestion: ReadSuggestion }): CaptureReading {
  const s = item.suggestion;
  // P50 04: a notification that took the bank data has the installments of the bank
  const bank = bankField(item.parsed);
  const installments = bank ? bank.installments : field(item.parsed, 'installments');
  const last4 = s.cardLast4;
  return {
    amount: typeof s.amount === 'number' && Number.isFinite(s.amount) ? s.amount : null,
    type: s.type === 'INCOME' || s.type === 'EXPENSE' ? s.type : null,
    merchant: nonEmpty(field(item.parsed, 'merchant')),
    title: nonEmpty(field(item.parsed, 'merchant')) ?? nonEmpty(s.description),
    accountId: s.accountId ?? null,
    cardLast4: typeof last4 === 'string' && CARD_LAST4.test(last4) ? last4 : null,
    method: nonEmpty(field(item.parsed, 'method')),
    installments: typeof installments === 'number' && Number.isInteger(installments) && installments > 0 ? installments : null,
    notice: field(item.parsed, 'kind') === 'IGNORE',
    refund: field(item.parsed, 'kind') === 'REFUND',
    warning: (CAPTURE_WARNINGS as readonly string[]).includes(s.warning ?? '') ? (s.warning as CaptureWarning) : null,
  };
}

/** P50 02: package of the captures the Open Finance import writes (the bank, not a phone app). */
export const OPEN_FINANCE_PACKAGE = 'open-finance';

/** The bank data a notification took (`parsed.bank`, P50 04), when it has a valid shape; null otherwise. */
function bankField(parsed: unknown): Record<string, unknown> | null {
  const bank = field(parsed, 'bank');
  if (!bank || typeof bank !== 'object') return null;
  const cents = (bank as Record<string, unknown>).amountCents;
  return typeof cents === 'number' && Number.isSafeInteger(cents) && cents > 0 ? (bank as Record<string, unknown>) : null;
}

export interface BankMerge {
  /** Reais the notification read; null when it read none. */
  notificationAmount: number | null;
  /** Reais the bank has (the total of a purchase in installments). */
  bankAmount: number;
  /** The bank has another value (not the notification's, nor one installment of it). */
  differs: boolean;
}

/**
 * P50 04: the notification and the bank line of the same purchase are one capture, the notification's, with the bank data.
 * Both values, for the tap; null for a capture without bank data (and for a bank draft, which is the bank itself).
 */
export function bankMergeOf(item: Pick<CaptureItem, 'package' | 'parsed'>): BankMerge | null {
  if (item.package === OPEN_FINANCE_PACKAGE) return null;
  const bank = bankField(item.parsed);
  if (!bank) return null;
  const read = field(item.parsed, 'amountCents');
  const cents = typeof read === 'number' && Number.isSafeInteger(read) && read > 0 ? read : null;
  const bankCents = bank.amountCents as number;
  const differs = cents !== null && cents !== bankCents && cents !== bank.installmentAmountCents;
  return { notificationAmount: cents === null ? null : cents / 100, bankAmount: bankCents / 100, differs };
}

/**
 * Where a capture came from, in the language in effect: the bank for an Open Finance capture, "Notificação + banco" for a
 * notification that took the bank data (P50 04), else the app's name.
 */
export function captureOrigin(pkg: string, parsed?: unknown): string {
  if (pkg === OPEN_FINANCE_PACKAGE) return appTx('appRdOriginBank');
  return bankField(parsed) ? appTx('appRdOriginNotifBank') : appLabel(pkg);
}

/** P50 13: the title of the text block: "Texto do banco" when only the bank saw it (no notification), else the notification's. */
export function rawTextTitleKey(pkg: string): 'captureRawText' | 'captureRawTextBank' {
  return pkg === OPEN_FINANCE_PACKAGE ? 'captureRawTextBank' : 'captureRawText';
}

/** P50 02: a card purchase only the bank saw (an Open Finance capture of kind CARD_PURCHASE). */
export function isBankCardPurchase(item: Pick<CaptureItem, 'package' | 'parsed'>): boolean {
  return item.package === OPEN_FINANCE_PACKAGE && field(item.parsed, 'kind') === 'CARD_PURCHASE';
}

/** The text of a warning, or null when there is none. */
export function warningText(warning: CaptureWarning | null | undefined): string | null {
  if (warning === 'BANK_VALUE_DIFFERS') return appTx('appRdWarnBankValue');
  return warning === 'POSSIBLE_OWN_TRANSFER' ? appTx('appRdWarnOwnTransfer') : null;
}

/** The category a one-tap confirm takes when the server suggests none (it never does today). */
export function fallbackCategory(type: 'INCOME' | 'EXPENSE'): string {
  return type === 'INCOME' ? 'OTHER_INCOME' : 'OTHER_EXPENSES';
}

/**
 * The body of a one-tap confirm: value, type and account must be there; the category is the suggested one or "Outras
 * despesas/receitas"; the day is the capture's local day. Otherwise the fields still missing (the form opens).
 */
export function oneTapConfirmBody(suggestion: CaptureSuggestion, todayKey: string): ConfirmBodyResult {
  const draft = draftFromSuggestion(suggestion, todayKey);
  // P50 03: a purchase in installments never goes in one tap (it would post the whole total at once): the form opens in Nx.
  if (typeof suggestion.installments === 'number' && suggestion.installments >= 2) return { ok: false, missing: [] };
  // P50 13: the bank shows another value than the notification: the form opens with both values ("Completar").
  if ((suggestion as ReadSuggestion).warning === 'BANK_VALUE_DIFFERS') return { ok: false, missing: [] };
  if ((draft.type === 'INCOME' || draft.type === 'EXPENSE') && !draft.categoryName) {
    draft.categoryName = fallbackCategory(draft.type);
  }
  return buildConfirmBody(draft);
}

/** True when one tap can confirm the capture. */
export function canConfirmInOneTap(suggestion: CaptureSuggestion): boolean {
  return oneTapConfirmBody(suggestion, '0000-01-01').ok;
}

export interface ReparseResult {
  scanned: number;
  updated: number;
  understood: number;
  dismissed: number;
  notUnderstood: number;
  parserVersion: number;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? appTx(one as AppTextKey) : appTx(many as AppTextKey)}`;

/** The toast after POST /captures/reparse. */
export function reparseSummary(r: ReparseResult): string {
  if (!r.scanned) return appTx('appRdSumNothing', { version: r.parserVersion });
  const parts = [
    plural(r.understood, 'appRdUnderstoodOne', 'appRdUnderstoodMany'),
    plural(r.dismissed, 'appRdDismissedOne', 'appRdDismissedMany'),
    plural(r.notUnderstood, 'appRdNotUnderstoodOne', 'appRdNotUnderstoodMany'),
  ];
  return appTx('appRdSummary', { updated: r.updated, scanned: r.scanned, parts: parts.join(', ') });
}

export interface CardRule {
  package: string;
  cardLast4: string;
  accountId: string;
}

/** The PUT takes at most this many rules. */
export const MAX_CARD_RULES = 100;

/** The rows the screen edits, from the server's rules (only the keys the PUT takes). */
export function cardRulesDraft(rules: ReadonlyArray<CardRule>): CardRule[] {
  return rules.map((rule) => ({ package: rule.package, cardLast4: rule.cardLast4, accountId: rule.accountId }));
}

const clean = (rule: CardRule): CardRule => ({
  package: rule.package.trim(),
  cardLast4: rule.cardLast4.trim(),
  accountId: rule.accountId.trim(),
});

export type CardRuleError = 'digits' | 'account' | 'duplicate' | 'tooMany';

/** The first problem of each row, in row order. An empty list means the PUT can go. */
export function cardRulesErrors(rows: ReadonlyArray<CardRule>): Array<{ index: number; error: CardRuleError }> {
  const errors: Array<{ index: number; error: CardRuleError }> = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const rule = clean(row);
    if (!CARD_LAST4.test(rule.cardLast4)) errors.push({ index, error: 'digits' });
    else if (!rule.accountId) errors.push({ index, error: 'account' });
    else if (seen.has(`${rule.package}|${rule.cardLast4}`)) errors.push({ index, error: 'duplicate' });
    else if (index >= MAX_CARD_RULES) errors.push({ index, error: 'tooMany' });
    seen.add(`${rule.package}|${rule.cardLast4}`);
  });
  return errors;
}

/** The body of PUT /captures/card-rules (it replaces every rule): trimmed, sorted by app then ending. */
export function buildCardRulesBody(rows: ReadonlyArray<CardRule>): { rules: CardRule[] } {
  const rules = rows.map(clean).sort((a, b) => a.package.localeCompare(b.package) || a.cardLast4.localeCompare(b.cardLast4));
  return { rules };
}

/** True when saving the rows would change what the server has. */
export function isCardRulesChanged(rows: ReadonlyArray<CardRule>, server: ReadonlyArray<CardRule>): boolean {
  return JSON.stringify(buildCardRulesBody(rows)) !== JSON.stringify(buildCardRulesBody(cardRulesDraft(server)));
}
