/**
 * Query keys of the Economias tab and of the sheets that open from it (Investimentos, Patrimônio). Pure, so
 * tests/t104_offline_economias.mts runs them under tsx.
 *
 * The saved copy (utils/offlineCache.ts) keeps only keys that carry the current household id: that is what stops a read
 * of one household from being saved under another one after a switch. The reads that were keyed by the account or the
 * position id alone were never saved, so those sheets opened empty offline. They now carry the household at the END of
 * the key, so the prefixes the mutations invalidate (['investments'], ['valuations', accountId]) still match.
 */

export const savingsScreenKey = (householdId: string | null | undefined, month: string) =>
  ['dashboard', 'savings', householdId ?? null, month] as const;

export const accountPositionsKey = (accountId: string | null | undefined, householdId: string | null | undefined) =>
  ['investments', 'positions', accountId ?? null, householdId ?? null] as const;

export const positionDetailKey = (positionId: string | null | undefined, householdId: string | null | undefined) =>
  ['investments', 'position', positionId ?? null, householdId ?? null] as const;

export const accountValuationsKey = (accountId: string | null | undefined, householdId: string | null | undefined) =>
  ['valuations', accountId ?? null, householdId ?? null] as const;

export const positionRatingKey = (positionId: string, owner: string | undefined, householdId: string | null | undefined) =>
  ['investments', 'position-rating', positionId, owner ?? null, householdId ?? null] as const;
