/**
 * P36 L4: "Saldo desde" of an account, the day its opening balance is from (openingBalanceDate). The Patrimônio counts
 * the account from that day on, so money that already existed before the account was created can be told apart.
 * Pure: no React. Days are 'YYYY-MM-DD'.
 */

const DAY = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The day of what the API sends (an ISO at midnight UTC, or a plain day): its first 10 characters; null when none or junk. */
export function readOpeningDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return DAY.test(day) && (value.length === 10 || value[10] === 'T') ? day : null;
}

/**
 * What the form adds to the create or update body. A card has no "saldo desde". Creating: the day, when there is one.
 * Editing: the new day when it changed, null (clear it) when it was emptied, nothing when it did not change.
 */
export function openingDatePayload(input: {
  mode: 'create' | 'edit';
  isCredit: boolean;
  value: string | null;
  current: string | null;
}): { openingBalanceDate?: string | null } {
  if (input.isCredit) return {};
  const value = input.value && DAY.test(input.value) ? input.value : null;
  if (input.mode === 'create') return value ? { openingBalanceDate: value } : {};
  if (value === input.current) return {};
  return { openingBalanceDate: value };
}
