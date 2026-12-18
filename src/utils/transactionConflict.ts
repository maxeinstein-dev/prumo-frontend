/**
 * A PATCH of a transaction answers 409 when another request changed the same row at the same moment (the update
 * claims the row first). The decision stays by the status; the text is the one of the code when the server sends its
 * own (TRANSACTION_CHANGED_ELSEWHERE, TRANSACTION_BUSY, P49 ticket 04), else the conflict sentence of always. Pure, so
 * it also runs under `tsx`.
 */
import { getErrorMessage } from './apiError';
import { importTx } from './importTexts';
export const CONFLICT_MESSAGE =
  importTx('impTxConflict');

export const isConflict = (err: unknown): boolean => (err as { status?: number } | null)?.status === 409;

/** Text of a 409: the app's text of the code when the error has one of its own (not the generic CONFLICT). */
export function conflictMessage(err: unknown): string {
  const e = err as { code?: unknown; specific?: unknown; message?: unknown } | null;
  return e?.specific === true && e.code !== 'CONFLICT' && typeof e.message === 'string' && e.message ? e.message : CONFLICT_MESSAGE;
}

/** Text for the toast of a failed update: the conflict text, otherwise the text of the code or the screen's sentence. */
export function updateFailureMessage(err: unknown, fallback = importTx('impTxUpdateFailed')): string {
  if (isConflict(err)) return conflictMessage(err);
  return getErrorMessage(err, fallback);
}
