/**
 * Bank statement import (.ofx / .csv) rules that do not depend on the browser: how long a confirm may take, why a line
 * of the file was left out and what to tell the user when a confirm fails. Pure, like statementQueue.ts, so
 * tools/fe-tests can exercise it on its own (t25_generic_import.mts).
 */
import { getErrorMessage } from './apiError';
import { errorText } from './errorTexts';
import { importTx } from './importTexts';

/** The shared client gives up after 30 s; a big confirm needs more because the server saves about 25 ms per new row. */
export const CONFIRM_BASE_TIMEOUT_MS = 30_000;
export const CONFIRM_PER_ROW_MS = 100;
export const CONFIRM_MAX_TIMEOUT_MS = 5 * 60_000;

/** How long to wait for the confirm of `rowCount` rows: 30 s plus 100 ms per row, at most 5 minutes. */
export function confirmTimeoutMs(rowCount: number): number {
  const rows = Number.isFinite(rowCount) && rowCount > 0 ? Math.floor(rowCount) : 0;
  return Math.min(CONFIRM_BASE_TIMEOUT_MS + CONFIRM_PER_ROW_MS * rows, CONFIRM_MAX_TIMEOUT_MS);
}

export type ImportSkippedReason = 'invalid-date' | 'invalid-amount' | 'ambiguous-amount' | 'column-count';

/** Why a line of the file was left out, in words for the user. */
export function skippedReasonText(reason: string): string {
  switch (reason) {
    case 'invalid-date':
      return importTx('impStatementDateInvalid');
    case 'invalid-amount':
      return importTx('impStatementAmountInvalid');
    case 'ambiguous-amount':
      return importTx('impStatementAmountAmbiguous');
    case 'column-count':
      return importTx('impStatementColumnCount');
    default:
      return importTx('impStatementUnreadable');
  }
}

/** "Linha 7" for a CSV, "Lançamento 7" for an OFX (the server counts the entries of the OFX in order). */
export function skippedLineLabel(line: number, fileName?: string | null): string {
  return fileName?.toLowerCase().endsWith('.ofx') ? importTx('impStatementEntryLine', { line }) : importTx('impStatementLine', { line });
}

/** "2 linhas do arquivo foram ignoradas" (the list shows the reason of each one). */
export function skippedSummary(count: number): string {
  return count === 1 ? importTx('impStatementIgnoredOne') : importTx('impStatementIgnoredMany', { count });
}

/** The text of IMPORT_ALREADY_RUNNING (P49 ticket 17): a 409 of the confirm is still read by its status. */
export const IMPORT_BUSY_MESSAGE =
  errorText('err_IMPORT_ALREADY_RUNNING');

export const IMPORT_TIMEOUT_MESSAGE =
  importTx('impStatementTimeout') +
  importTx('impStatementTimeoutRetry');

/**
 * What to tell the user when a confirm fails. A timeout does not mean nothing was imported (the server keeps going),
 * so it never reads as "0 importadas"; a 409 means another import of the account is running. Any other refusal gives the
 * text of its code, or this sentence (with the code when the app does not know it yet).
 */
export function confirmFailureMessage(err: unknown, fallback = importTx('impCouldNotConfirm')): string {
  const failure = err as { status?: number; message?: string } | null | undefined;
  if (failure?.status === 409) return IMPORT_BUSY_MESSAGE;
  if (/timeout/i.test(failure?.message ?? '')) return IMPORT_TIMEOUT_MESSAGE;
  return getErrorMessage(err, fallback);
}
