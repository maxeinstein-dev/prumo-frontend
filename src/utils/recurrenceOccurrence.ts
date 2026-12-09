import { dayMonth, dayMonthYear } from './locale';
import { appTx } from './appTexts';

/**
 * P34 L3, pure: the notice of an entry that the server linked to a recurrence, the actions on ONE occurrence of a
 * recurrence ("Já paguei", "Pular este mês"), the history of the skips, and the frequency the edit form opens with.
 * No React, so tests/t123_recurrence_occurrence.mts runs it under tsx. The texts go through appTx (src/utils/appTexts.ts),
 * so they follow the language in effect (Portuguese when there is no English text).
 */

/** What POST /transactions answers when the new entry was taken as the occurrence of a recurrence (P34 L1). */
export interface LinkedRecurring {
  id: string;
  description: string;
  /** The entry sits on another account than the recurrence's. */
  differentAccount: boolean;
}

/**
 * The undo of the link: the unlink route of the recurrence. A bare PATCH of recurringTransactionId would leave the occurrence
 * covered in the forecast and let the job link the same entry again; the route refuses the pair and reverts what the link changed.
 */
export function unlinkRequest(recurringId: string, transactionId: string): { path: string; body: { transactionId: string } } {
  return { path: `/recurring-transactions/${recurringId}/unlink-transaction`, body: { transactionId } };
}

/** "Desfazer pulo": the skipped day goes back to the unskip route. */
export function undoSkipRequest(recurringId: string, dueDate: string): { path: string; body: { dueDate: string } } {
  return { path: `/recurring-transactions/${recurringId}/unskip`, body: { dueDate } };
}

export function linkedRecurringOf(created: unknown): LinkedRecurring | null {
  const raw = (created as { linkedRecurring?: unknown } | null | undefined)?.linkedRecurring as
    | { id?: unknown; description?: unknown; differentAccount?: unknown }
    | null
    | undefined;
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description : appTx('appOccRecurrenceWord'),
    differentAccount: raw.differentAccount === true,
  };
}

export interface CreatedNotice {
  message: string;
  /** Present only when the entry was linked: the button of the notice. */
  undo: { label: string } | null;
}

/** The notice after an entry is created: the ordinary text, or "ligado a X (recorrente)" with Desfazer. */
export function createdNotice(baseText: string, linked: LinkedRecurring | null): CreatedNotice {
  if (!linked) return { message: baseText, undo: null };
  const message = linked.differentAccount
    ? appTx('appOccLinkedNoticeOther', { description: linked.description })
    : appTx('appOccLinkedNotice', { description: linked.description });
  return { message, undo: { label: appTx('appOccUndo') } };
}

const day10 = (value: string): string => value.slice(0, 10);

export interface OccurrenceActions {
  canMarkPaid: boolean;
  canSkip: boolean;
}

/**
 * The routes act on the NEXT occurrence of the recurrence (its nextRunAt): only that one can be marked paid or skipped,
 * and only while the recurrence is active and has not ended before it. A later occurrence waits for its turn.
 */
export function occurrenceActions(
  recurrence: { isActive?: boolean; nextRunAt: string; endDate?: string | null } | undefined,
  dueDate: string,
): OccurrenceActions {
  const none = { canMarkPaid: false, canSkip: false };
  if (!recurrence || recurrence.isActive === false) return none;
  if (day10(recurrence.nextRunAt) !== dueDate) return none;
  if (recurrence.endDate && day10(recurrence.endDate) < dueDate) return none;
  return { canMarkPaid: true, canSkip: true };
}

/** 'YYYY-MM-DD' as 'DD/MM' or, with `withYear`, 'DD/MM/YYYY'. */
const shortDay = (day: string, withYear = false): string => (withYear ? dayMonthYear(day) : dayMonth(day));

export interface OccurrenceCandidate {
  transactionId: string;
  description: string | null;
  amount: number;
  date: string;
  paid: boolean;
  accountName?: string | null;
  differentAccount?: boolean;
}

/** One line of the short list of entries that may be the occurrence. */
export function candidateLine(candidate: OccurrenceCandidate, money: (value: number) => string): { title: string; detail: string } {
  const otherAccount = appTx('appOccOtherAccount');
  const account = candidate.accountName
    ? `${candidate.accountName}${candidate.differentAccount ? ` (${otherAccount})` : ''}`
    : candidate.differentAccount
      ? otherAccount
      : '';
  const parts = [shortDay(day10(candidate.date)), money(candidate.amount), account, candidate.paid ? appTx('appOccPaid') : appTx('appOccPending')].filter(Boolean);
  return { title: candidate.description?.trim() || appTx('appOccBlankTitle'), detail: parts.join(' · ') };
}

/** The history of "Pular este mês" on a recurrence (dates newest first); null when it was never skipped. */
export function skippedHistoryText(dates: readonly string[] | undefined | null): string | null {
  if (!dates || dates.length === 0) return null;
  return appTx('appOccSkippedOn', { dates: dates.map((d) => shortDay(day10(d), true)).join(', ') });
}

export function skipConfirmText(description: string, dueDate: string, nextRunAt: string): string {
  return appTx('appOccSkipConfirm', { description, date: shortDay(dueDate, true), next: shortDay(day10(nextRunAt), true) });
}

/** The values of the frequency box of the recurrence form: the ones its field holds (the API's enum). */
export const FREQUENCY_OPTION_VALUES = ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type FrequencyFormValue = (typeof FREQUENCY_OPTION_VALUES)[number];

/** The frequency the form shows for a stored recurrence (any case); an unknown or absent one starts monthly. */
export function frequencyFormValue(raw: unknown): FrequencyFormValue {
  const upper = typeof raw === 'string' ? raw.toUpperCase() : '';
  return (FREQUENCY_OPTION_VALUES as readonly string[]).includes(upper) ? (upper as FrequencyFormValue) : 'MONTHLY';
}

const pad = (n: number, size = 2): string => String(n).padStart(size, '0');
const utcDay = (y: number, m: number, d: number): string => {
  const x = new Date(Date.UTC(y, m, d));
  return `${pad(x.getUTCFullYear(), 4)}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
};

/**
 * The day a recurrence moves to after the occurrence of `day` (the server's rule). A monthly one keeps its anchor day (the day
 * of its start date): a short month clamps to its last day and the next one returns to the anchor, as on the server.
 */
export function nextOccurrenceAfter(day: string, frequency: string, anchorDay?: number): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1;
  const d = Number(day.slice(8, 10));
  switch (frequency.toUpperCase()) {
    case 'DAILY': return utcDay(y, m, d + 1);
    case 'WEEKLY': return utcDay(y, m, d + 7);
    case 'BIWEEKLY': return utcDay(y, m, d + 14);
    case 'YEARLY': return utcDay(y + 1, m, Math.min(d, new Date(Date.UTC(y + 1, m + 1, 0)).getUTCDate()));
    default: return utcDay(y, m + 1, Math.min(Math.max(anchorDay ?? 0, d), new Date(Date.UTC(y, m + 2, 0)).getUTCDate()));
  }
}

/**
 * The skip that "Desfazer pulo" can still undo: the newest of the history, and only while the recurrence stands right after
 * it (nothing was generated, paid or skipped since). Null otherwise.
 */
export function latestUndoableSkip(skippedDates: readonly string[] | undefined | null, nextRunAt: string, frequency: string, anchorDay?: number): string | null {
  const latest = skippedDates?.[0];
  if (!latest) return null;
  const skipped = day10(latest);
  return nextOccurrenceAfter(skipped, frequency, anchorDay) === day10(nextRunAt) ? skipped : null;
}

/** A 'YYYY-MM-DD' day with the year, in the language in effect. */
export const dayWithYear = (day: string): string => dayMonthYear(day);
