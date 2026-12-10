/**
 * P19: default split of a recurrence and the one-tap split of a new expense. Pure functions: the form, the pills and
 * what is sent. The amounts themselves are computed by the server (one place for the money arithmetic).
 */

import { decimalText, moneyPlain, parseTypedNumber } from './locale';
import { peopleTx } from './peopleTexts';

/** One person of the default split of a recurrence, as the server answers it. */
export interface DefaultShare {
  personId: string;
  personName: string;
  /** Percent of the real occurrence amount, or null when `amount` is set. */
  percent: number | null;
  /** Fixed reais, or null when `percent` is set. */
  amount: number | null;
}

/** What the recurrence form edits: one person and a percent. */
export interface DefaultSplitDraft {
  personId: string;
  /** As typed ("50", "33,33"); empty with a person = 100%. */
  percent: string;
  /** False when the stored split has more than one person or a fixed amount: the form shows it and keeps it. */
  editable: boolean;
}

export type DefaultSharesToSend =
  | { ok: true; value: Array<{ personId: string; percent: number }> | null | undefined }
  | { ok: false; error: 'percent' };

export function draftFromDefaultShares(shares: readonly DefaultShare[] | undefined | null): DefaultSplitDraft {
  if (!shares || shares.length === 0) return { personId: '', percent: '', editable: true };
  const [only] = shares;
  if (shares.length > 1 || only!.percent == null) return { personId: only!.personId, percent: '', editable: false };
  return { personId: only!.personId, percent: String(only!.percent).replace('.', ','), editable: true };
}

/** "50" / "33,33" -> number with at most 2 decimals in (0, 100]; null when it is not one. */
function parsePercent(text: string): number | null {
  const value = parseTypedNumber(text, { maxDecimals: 2 });
  return value !== null && value > 0 && value <= 100 ? value : null;
}

/**
 * The `defaultShares` field of the create/update body: a list replaces the split, null clears it, undefined leaves it
 * alone (and is not sent). Only expenses carry a split; a stored one is cleared when the recurrence is an income.
 */
export function defaultSharesToSend(draft: DefaultSplitDraft, stored: readonly DefaultShare[] | undefined | null, isExpense: boolean): DefaultSharesToSend {
  const hadSplit = (stored?.length ?? 0) > 0;
  if (!draft.editable) return { ok: true, value: undefined };
  if (!isExpense || !draft.personId) return { ok: true, value: hadSplit ? null : undefined };
  const percent = draft.percent.trim() ? parsePercent(draft.percent) : 100;
  if (percent === null) return { ok: false, error: 'percent' };
  // Unchanged split: not sent, so editing another field never trips on a person deactivated since
  const only = stored?.length === 1 ? stored[0]! : null;
  if (only && only.personId === draft.personId && only.percent === percent) return { ok: true, value: undefined };
  return { ok: true, value: [{ personId: draft.personId, percent }] };
}

function reais(value: number): string {
  return moneyPlain(Math.round(value * 100));
}

/** One line for the list of recurrences ("É de Mãe", "Ana 50%"); null when there is no split. */
export function defaultSplitSummary(shares: readonly DefaultShare[] | undefined | null): string | null {
  if (!shares || shares.length === 0) return null;
  if (shares.length === 1 && shares[0]!.percent === 100) return peopleTx('pplDsOwnedBy', { name: shares[0]!.personName });
  return shares
    .map((s) => (s.percent != null ? `${s.personName} ${decimalText(s.percent)}%` : `${s.personName} ${reais(s.amount ?? 0)}`))
    .join(', ');
}

// ---- One-tap split of a new expense (capture confirm, add sheet) -------------------------------------------------

export type QuickSplit = 'mine' | 'half' | 'theirs';

export interface QuickSplitPerson {
  id: string;
  name: string;
  isActive: boolean;
  /** "You": never someone to split with. */
  isMe?: boolean;
}

/** The people a split can name: "you" is left out (the server refuses her with PERSON_IS_SELF). */
export function withoutMe<P extends { isMe?: boolean }>(people: readonly P[]): P[] {
  return people.filter((p) => !p.isMe);
}

/** The person the pills offer: the last one used when still active, else the first active one; null when none. "You" is never offered. */
export function quickSplitPerson<P extends QuickSplitPerson>(people: readonly P[], lastPersonId: string | null | undefined): P | null {
  const active = withoutMe(people).filter((p) => p.isActive);
  return active.find((p) => p.id === lastPersonId) ?? active[0] ?? null;
}

export function quickSplitLabel(choice: QuickSplit, person: { name: string } | null): string {
  if (choice === 'mine' || !person) return peopleTx('pplDsMine');
  return choice === 'half' ? peopleTx('pplDsHalf', { name: person.name }) : peopleTx('pplDsOwnedBy', { name: person.name });
}

export interface QuickSplitBody {
  strategy: 'equal' | 'percent';
  entries: Array<{ personId: string; percent?: number }>;
}

/** The split sent with the expense (POST /captures/:id/confirm `shares`, or PUT shares after the add sheet). */
export function quickSplitBody(choice: QuickSplit, person: { id: string } | null, type: string): QuickSplitBody | undefined {
  if (choice === 'mine' || !person || type !== 'EXPENSE') return undefined;
  if (choice === 'half') return { strategy: 'equal', entries: [{ personId: person.id }] };
  return { strategy: 'percent', entries: [{ personId: person.id, percent: 100 }] };
}

/** The split the quick sheet hands to the full form: only "Metade com" and "É de" travel ("Só meu" is no split). */
export interface QuickSplitPrefill {
  choice: 'half' | 'theirs';
  personId: string;
}

export function quickSplitPrefill(choice: QuickSplit, person: { id: string } | null, type: string): QuickSplitPrefill | undefined {
  if (choice === 'mine' || !person || type !== 'EXPENSE') return undefined;
  return { choice, personId: person.id };
}

/**
 * The PUT /transactions/:id/shares body of the split chosen at creation. For a purchase in installments the PUT goes to
 * the FIRST installment with `nextInstallments`, and the server repeats the split on the later ones in the same database
 * transaction (each by its own amount): one request, so the installments are never left half split.
 */
export function sharesInputForPurchase(body: QuickSplitBody, installments: number): QuickSplitBody & { direction: 'THEY_OWE_ME'; nextInstallments?: true } {
  return { direction: 'THEY_OWE_ME', ...body, ...(installments > 1 && { nextInstallments: true as const }) };
}

/**
 * What the capture confirm adds to the body: "É um acerto com <pessoa>" sends the settlement (an expense: I paid the
 * person; an income: the person paid me) and no split; otherwise the quick split as before. A purchase in installments
 * is never a settlement.
 */
export function confirmExtras(input: { settlement: boolean; split: QuickSplit; person: { id: string } | null; type: string; installments: number }): {
  shares?: QuickSplitBody;
  settlement?: { personId: string };
} {
  if (input.settlement) {
    if (!input.person || input.installments !== 1 || (input.type !== 'EXPENSE' && input.type !== 'INCOME')) return {};
    return { settlement: { personId: input.person.id } };
  }
  const shares = quickSplitBody(input.split, input.person, input.type);
  return shares ? { shares } : {};
}

const LAST_PERSON_KEY = 'prumo.quickSplit.lastPerson';

interface SmallStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): SmallStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The last person a split was made with on this device (a convenience: null when storage is blocked). */
export function readLastSplitPerson(storage: SmallStorage | null = defaultStorage()): string | null {
  try {
    return storage?.getItem(LAST_PERSON_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeLastSplitPerson(personId: string, storage: SmallStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(LAST_PERSON_KEY, personId);
  } catch {
    // blocked storage: the pills fall back to the first active person
  }
}
