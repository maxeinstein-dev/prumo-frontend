/**
 * P50 ticket 06: "O banco mostra diferente". A purchase Prumo already has on the card (confirmed from a notification, or
 * typed by hand) that the bank lists in installments, or with another value, comes to the Caixa as a capture of the bank
 * line whose reading carries `adjust`: the purchase it is about and the fix the server offers. It is never confirmed as a
 * new purchase: "Virar parcelada em Nx" (with the preview of P48 04) or "Usar o valor do banco" sends
 * POST /captures/:id/apply-adjust { action: 'apply' }, "Deixar como está" sends { action: 'keep' }. Nothing is fixed by
 * itself. No React here, so tests/t221_banco_mostra_diferente.mts runs it under tsx.
 */
import type { AppTextKey } from './appTexts';

export interface CaptureAdjust {
  /** The purchase already in the books. */
  transactionId: string;
  kind: 'INSTALLMENTS' | 'AMOUNT';
  /** INSTALLMENTS: how many installments the bank shows. */
  installments: number | null;
  /** INSTALLMENTS, P50 14: each installment as the bank charges it, when Prumo's total is a few cents off N x it. */
  installmentAmountCents?: number;
  /** AMOUNT: the value the bank shows, in cents. */
  bankAmountCents: number | null;
  /** AMOUNT: the purchase cannot take the bank value (split with people, occurrence of a recurrence): only "keep". */
  blocked: 'split' | 'recurrence' | null;
  /** What Prumo had when the item was made; null from a reading without it. */
  prumo: { amountCents: number; date: string; description: string } | null;
}

const isCents = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

/** The fix a capture reading carries; null for every other capture. */
export function captureAdjustOf(parsed: unknown): CaptureAdjust | null {
  const raw = parsed && typeof parsed === 'object' ? (parsed as { adjust?: unknown }).adjust : undefined;
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.transactionId !== 'string' || !a.transactionId) return null;
  const p = a.prumo && typeof a.prumo === 'object' ? (a.prumo as Record<string, unknown>) : null;
  const prumo = p && isCents(p.amountCents) ? { amountCents: p.amountCents, date: typeof p.date === 'string' ? p.date : '', description: typeof p.description === 'string' ? p.description : '' } : null;
  if (a.kind === 'INSTALLMENTS' && typeof a.installments === 'number' && Number.isInteger(a.installments) && a.installments > 1) {
    const bank = isCents(a.installmentAmountCents) ? { installmentAmountCents: a.installmentAmountCents } : {};
    return { transactionId: a.transactionId, kind: 'INSTALLMENTS', installments: a.installments, ...bank, bankAmountCents: null, blocked: null, prumo };
  }
  if (a.kind === 'AMOUNT' && isCents(a.bankAmountCents)) {
    const blocked = a.blocked === 'split' || a.blocked === 'recurrence' ? a.blocked : null;
    return { transactionId: a.transactionId, kind: 'AMOUNT', installments: null, bankAmountCents: a.bankAmountCents, blocked, prumo };
  }
  return null;
}

/** The capture is the item "O banco mostra diferente": no one tap, no confirm form, its own actions. */
export function isBankAdjust(item: { parsed: unknown }): boolean {
  return captureAdjustOf(item.parsed) !== null;
}

export const applyAdjustPath = (captureId: string): string => `/captures/${captureId}/apply-adjust`;

export type AdjustAction = 'apply' | 'keep';

/** P48 06: `acknowledgePaidInvoices` goes only with an apply the user confirmed after the warning of a paid invoice. */
export function applyAdjustBody(action: AdjustAction, acknowledgePaidInvoices = false): { action: AdjustAction; acknowledgePaidInvoices?: true } {
  if (action === 'apply' && acknowledgePaidInvoices) return { action, acknowledgePaidInvoices: true };
  return { action };
}

/** The text of the fix ("Virar parcelada em 2x", "Usar o valor do banco"); null when only "Deixar como está" is offered. */
export function adjustAction(adjust: CaptureAdjust): { key: AppTextKey; vars: Record<string, number> } | null {
  if (adjust.kind === 'INSTALLMENTS') return { key: 'appBadApplyInstallments', vars: { n: adjust.installments ?? 0 } };
  if (adjust.blocked) return null;
  return { key: 'appBadApplyAmount', vars: {} };
}

/**
 * P50 14: what the preview of P48 04 is asked with for an item in installments: the bank installment when the item carries
 * it (the total takes the few cents); null for an item of value.
 */
export function adjustPlanRequest(adjust: CaptureAdjust): { transactionId: string; installments: number; installmentAmountCents?: number } | null {
  if (adjust.kind !== 'INSTALLMENTS' || !adjust.installments) return null;
  return {
    transactionId: adjust.transactionId,
    installments: adjust.installments,
    ...(adjust.installmentAmountCents ? { installmentAmountCents: adjust.installmentAmountCents } : {}),
  };
}
