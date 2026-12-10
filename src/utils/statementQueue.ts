/**
 * Bank statements imported as a queue: what a confirm sends for a preview and whether "apply the default to the
 * rest" can go on with it. Pure, like cardOfxQueue.ts.
 */
import { importTx } from './importTexts';
import { countLabel } from './maxfinPayload';
import type { ConfirmImportRow, ImportPreview } from '../hooks/api/useImportTransactions';
import { statementImportCount, statementImportRows, statementRepeatedPending } from './statementChecks';

const NO_CONFIRMED: ReadonlySet<number> = new Set();

/**
 * Every row of the preview goes in, duplicates included. The server finds the rows already on the account by occurrence
 * (the Nth identical row is a duplicate only when the account holds N) and skips them, and it only counts like the
 * preview when it sees the same list: sending just the "new" rows made it count over a subset, so three identical rows
 * in the file with one on the account imported 1 instead of 2.
 */
export function statementConfirmRows(preview: Pick<ImportPreview, 'rows'>, confirmed: ReadonlySet<number> = NO_CONFIRMED): ConfirmImportRow[] {
  return statementImportRows(preview, confirmed);
}


/** How many rows of the preview are not on the account yet (what a confirm will import). */
export function statementNewCount(preview: Pick<ImportPreview, 'rows'>, confirmed: ReadonlySet<number> = NO_CONFIRMED): number {
  return statementImportCount(preview, confirmed);
}

export function STATEMENT_EMPTY_FILE(): string {
  return importTx('impStatementEmptyFile');
}
export function STATEMENT_NOTHING_NEW(): string {
  return importTx('impStatementNothingNew');
}

export type StatementDefaultPlan =
  | { ok: true; rows: ConfirmImportRow[]; newCount: number }
  /** Every row is already in Prumo: nothing to import (left out). */
  | { ok: false; code: 'nothing-new'; reason: string }
  /** No row at all: the file is empty or could not be parsed (stops the loop). */
  | { ok: false; code: 'empty'; reason: string }
  /** Lines repeated in the file wait for the user to confirm them: the loop stops on this file (P38 L3). */
  | { ok: false; code: 'repeated'; reason: string }
  /** A CSV with an unknown header: the user says which column is which (P38 L3). */
  | { ok: false; code: 'needs-mapping'; reason: string };

/** The default for a statement is to import what is new. A file with only duplicates is up to date; one with no rows at all is an error. */
export function planStatementDefaultApply(preview: Pick<ImportPreview, 'rows'> & { needsMapping?: unknown }, confirmed: ReadonlySet<number> = NO_CONFIRMED): StatementDefaultPlan {
  if (preview.needsMapping) return { ok: false, code: 'needs-mapping', reason: importTx('impStatementNeedsMapping') };
  const pending = statementRepeatedPending(preview, confirmed);
  if (pending > 0) return { ok: false, code: 'repeated', reason: importTx('impStatementRepeatedPending', { count: pending }) };
  if (preview.rows.length === 0) return { ok: false, code: 'empty', reason: STATEMENT_EMPTY_FILE() };
  const newCount = statementNewCount(preview, confirmed);
  if (newCount === 0) return { ok: false, code: 'nothing-new', reason: STATEMENT_NOTHING_NEW() };
  return { ok: true, rows: statementConfirmRows(preview, confirmed), newCount };
}

export function STATEMENT_NOTHING_NEW_NOTE(): string {
  return importTx('impStatementNothingNewNote');
}
export function STATEMENT_NOTHING_NEW_QUEUE_NOTE(): string {
  return importTx('impStatementNoNewsShort');
}

export interface StatementQueueControls {
  canContinue: boolean;
  applyRestEnabled: boolean;
  note: string | null;
  blockerText: string | null;
}

/**
 * What the buttons of the statement queue do for the file on screen. A file whose rows are all in Prumo never stalls the
 * queue: "Continuar para o próximo" and "aplicar o padrão nas restantes" stay available. A file with no row at all (empty,
 * unparseable) or a failed confirm keeps them disabled, with the reason as text.
 */
export function statementQueueControls(input: {
  busy: boolean;
  preview: (Pick<ImportPreview, 'rows'> & { needsMapping?: unknown }) | null;
  confirmError: string | null;
  confirmed?: ReadonlySet<number>;
}): StatementQueueControls {
  if (input.busy || !input.preview) return { canContinue: false, applyRestEnabled: false, note: null, blockerText: null };
  if (input.confirmError !== null) {
    return { canContinue: false, applyRestEnabled: false, note: null, blockerText: importTx('impPreviewRefresh') };
  }
  const plan = planStatementDefaultApply(input.preview, input.confirmed);
  if (plan.ok) return { canContinue: false, applyRestEnabled: true, note: null, blockerText: null };
  if (plan.code === 'nothing-new') return { canContinue: true, applyRestEnabled: true, note: STATEMENT_NOTHING_NEW_NOTE(), blockerText: null };
  return { canContinue: false, applyRestEnabled: false, note: null, blockerText: plan.reason };
}

/** "3 transações importadas" for the progress list. */
export function statementImportNote(imported: number): string {
  return countLabel(imported, importTx('impTxImportedOne'), importTx('impTxImportedMany'));
}
