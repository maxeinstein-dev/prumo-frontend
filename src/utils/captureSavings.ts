/**
 * The draft of money put into, or taken out of, a savings of the bank that is part of a goal (written by the Open Finance
 * import with `savingsId`). It is neither spending nor income: POST /captures/:id/confirm-savings writes it as a transfer
 * with only the account side, so it has no category, no form and no one-tap confirm of an expense. No React here, so
 * tests/t231_cofrinho_na_reserva.mts runs it under tsx.
 */
import type { AppTextKey } from './appTexts';

export interface SavingsMove {
  /** true = from the account to the savings. */
  putAway: boolean;
  labelKey: AppTextKey;
}

/** The move a capture reading carries; null for every other capture (the old notice of a savings has no `savingsId`). */
export function savingsMoveOf(parsed: unknown): SavingsMove | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const { kind, savingsId, type } = parsed as { kind?: unknown; savingsId?: unknown; type?: unknown };
  if (kind !== 'SAVINGS_MOVE' || typeof savingsId !== 'string' || !savingsId) return null;
  return type === 'INCOME' ? { putAway: false, labelKey: 'appSavTakenBack' } : { putAway: true, labelKey: 'appSavPutAway' };
}

export const confirmSavingsPath = (captureId: string): string => `/captures/${captureId}/confirm-savings`;

/**
 * The title of a transfer with only one account in the app (money put into, or taken out of, a savings of the bank): its
 * description, which names the savings. null for every other entry.
 */
export function oneSidedTitle(tx: { type: string; description?: string; fromAccountId?: string | null; toAccountId?: string | null }): string | null {
  return tx.type === 'TRANSFER' && !!tx.fromAccountId !== !!tx.toAccountId ? tx.description?.trim() || null : null;
}
