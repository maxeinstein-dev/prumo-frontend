/**
 * Pure logic of the screens of P37 L2: what the "Desfazer acerto" confirmation offers, by where the settlement's entry
 * came from, and the notices shown after the amount of a split purchase is edited. No React and no axios, so it runs
 * under `tsx` too. The server rules are in the backend (settlements list `transactionOrigin`, DELETE
 * `?deleteTransaction=true`, PATCH `sharesRecalculated` / `sharesOutOfSync`).
 */
import { peopleTx } from './peopleTexts';

/** Where the entry of a settlement came from: made by the settlement, came from outside (bank), or there is none. */
export type SettlementOrigin = 'settlement' | 'bank' | null;

export interface UndoChoice {
  /** The "also delete the entry" option is drawn. */
  offered: boolean;
  checkedByDefault: boolean;
  /** Ticking it shows the warning that a new import brings the entry back. */
  warnsWhenChecked: boolean;
}

/**
 * An entry the settlement created is deleted along by default; one that came from the bank is kept unless the user
 * asks (and is warned); with no entry, or a server that does not say (undefined), the option does not exist.
 */
export function undoChoice(origin: SettlementOrigin | undefined): UndoChoice {
  if (origin === 'settlement') return { offered: true, checkedByDefault: true, warnsWhenChecked: false };
  if (origin === 'bank') return { offered: true, checkedByDefault: false, warnsWhenChecked: true };
  return { offered: false, checkedByDefault: false, warnsWhenChecked: false };
}

/** The DELETE path of an undo: `deleteTransaction=true` only when the option is ticked (otherwise the request is the old one). */
export function settlementDeletePath(settlementId: string, householdId: string | undefined, deleteTransaction: boolean): string {
  const base = `/settlements/${encodeURIComponent(settlementId)}`;
  if (!deleteTransaction) return base;
  const query = [householdId ? `householdId=${encodeURIComponent(householdId)}` : null, 'deleteTransaction=true'].filter(Boolean).join('&');
  return `${base}?${query}`;
}

/** What the server says after the amount of a split purchase changed (PATCH /transactions/:id). */
export interface SplitEditAnswer {
  sharesRecalculated?: { amount: number; myPart: number; shares: Array<{ personId: string; amount: number }> } | null;
  sharesOutOfSync?: { amount: number; theirTotal: number; myPart: number } | null;
}

export interface SplitEditNotices {
  /** The parts followed the new amount: a short note, or null. */
  recalculated: string | null;
  /** The parts did not follow: the warning that leads to the division, or null. */
  outOfSync: string | null;
}

export function splitEditNotices(
  answer: SplitEditAnswer | null | undefined,
  nameOf: (personId: string) => string | undefined,
  money: (value: number) => string,
): SplitEditNotices {
  let recalculated: string | null = null;
  const shares = answer?.sharesRecalculated?.shares;
  if (shares && shares.length > 0) {
    const label = (id: string): string => nameOf(id) || peopleTx('pplEditUnknownPerson');
    recalculated = shares.length === 1
      ? peopleTx('pplEditRecalcOne', { name: label(shares[0].personId), amount: money(shares[0].amount) })
      : peopleTx('pplEditRecalcMany', { list: shares.map((share) => `${label(share.personId)} ${money(share.amount)}`).join(', ') });
  }
  const sync = answer?.sharesOutOfSync;
  const outOfSync = sync ? peopleTx('pplEditOutOfSync', { theirTotal: money(sync.theirTotal), myPart: money(sync.myPart) }) : null;
  return { recalculated, outOfSync };
}
