/**
 * What belongs to the signed-in account in the browser storage, as an explicit list (P35 L1).
 *
 * Logout and an expired session remove exactly these keys. Everything else stays: the "already seen" marks
 * (recurringTransactionsHelpSeen, accountsHelpSeen, monthlyRecapLastShown), the preferences (theme, language, demo blur,
 * auth mode) and the over-the-air state (`prumo.liveUpdate.*`). A new key that holds account data (a token, a name, an
 * amount, an id of a household) must be added here; tests/t133_sessao_login.mts keeps the list from rotting.
 */
export const SESSION_STORAGE_KEYS = [
  'prumo_token',
  'prumo_user',
  'user_data',
  'user_data_timestamp',
  'household_id',
  'household_id_timestamp',
  // The saved copy of the account's data (utils/offlineCache.ts): financial data, it must leave with the session.
  'prumo_offline_cache',
  'prumo.maxfin.categoryChoices',
  'prumo.maxfin.accounts',
  'prumo.people.settlementAccount',
  'prumo.quickSplit.lastPerson',
] as const;

/** Keys that carry the household id in their name. */
export const SESSION_STORAGE_KEY_PREFIXES = ['prumo.addSheet.recent.'] as const;

export interface KeyedStorage {
  readonly length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

/** Removes the account's keys from the storage; never throws (a blocked storage keeps nothing to remove). */
export function clearSessionStorage(storage: KeyedStorage): void {
  try {
    const doomed: string[] = [...SESSION_STORAGE_KEYS];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && SESSION_STORAGE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) doomed.push(key);
    }
    for (const key of doomed) storage.removeItem(key);
  } catch {
    // Storage unavailable: nothing was kept.
  }
}
