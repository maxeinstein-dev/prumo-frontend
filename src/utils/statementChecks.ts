/**
 * Statement import checks (P38 L3), pure: which lines of the file are imported (a line repeated in the file waits for the
 * user), when the confirm has nothing to import, the warning when the balance of the file is not the account's, and the
 * memory of the CSV column mapping for the next file with the same header.
 */
import { importTx } from './importTexts';
import type { ConfirmImportRow, CsvColumnMapping, ImportBalanceCheck, ImportPreview, ImportPreviewRow } from '../hooks/api/useImportTransactions';

type PreviewRows = Pick<ImportPreview, 'rows'>;

/** The lines the user has to confirm: repeated in the file and not already on the account (those are plain duplicates). */
export function statementRepeatedRows(preview: PreviewRows): ImportPreviewRow[] {
  return preview.rows.filter((row) => row.repeatedInFile === true && !row.duplicate);
}

/** How many of those are still unchecked. */
export function statementRepeatedPending(preview: PreviewRows, confirmed: ReadonlySet<number>): number {
  return statementRepeatedRows(preview).filter((row) => !confirmed.has(row.index)).length;
}

const isLeftOut = (row: ImportPreviewRow, confirmed: ReadonlySet<number>): boolean =>
  row.repeatedInFile === true && !row.duplicate && !confirmed.has(row.index);

/**
 * What a confirm sends: the whole file, except the repeated lines the user did not confirm. What is already on the account
 * always goes, because the server finds it by occurrence and only counts like the preview over the same list.
 */
export function statementImportRows(preview: PreviewRows, confirmed: ReadonlySet<number>): ConfirmImportRow[] {
  return preview.rows.filter((row) => !isLeftOut(row, confirmed)).map(({ date, description, amount, type }) => ({ date, description, amount, type }));
}

/** How many lines the confirm will import. */
export function statementImportCount(preview: PreviewRows, confirmed: ReadonlySet<number>): number {
  return preview.rows.filter((row) => !row.duplicate && !isLeftOut(row, confirmed)).length;
}

/** The confirm button is enabled only with a line to import and no confirm running. */
export function statementCanConfirm(preview: PreviewRows, confirmed: ReadonlySet<number>, busy: boolean): boolean {
  return !busy && statementImportCount(preview, confirmed) > 0;
}

/** The warning for a balance that is not the account's; null when they match or the file printed no balance. */
export function statementBalanceWarning(
  balanceCheck: ImportBalanceCheck | null | undefined,
  money: (amount: number) => string,
  day: (isoDay: string) => string,
): string | null {
  if (!balanceCheck || balanceCheck.matches) return null;
  return importTx('impStatementBalanceDiff', {
    date: day(balanceCheck.asOf),
    file: money(balanceCheck.fileBalance),
    app: money(balanceCheck.appBalance),
    diff: money(balanceCheck.difference),
  });
}

// ---- CSV column mapping ------------------------------------------------------------------------------------------------

const MAPPING_KEY = 'prumo.csvMappings.v1';

type MappingStore = Pick<Storage, 'getItem' | 'setItem'>;

const normalizeHeader = (cell: string): string => cell.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** The header as the key of the memory: names without case, accents or spaces around, and the number of columns. */
export function csvHeaderSignature(headers: readonly string[]): string {
  return headers.map(normalizeHeader).join('|');
}

export function isValidCsvMapping(
  mapping: { date: number | null; description: number | null; amount: number | null; debit?: number | null },
  columns: number,
): mapping is CsvColumnMapping {
  const chosen = [mapping.date, mapping.description, mapping.amount, ...(mapping.debit === null || mapping.debit === undefined ? [] : [mapping.debit])];
  if (chosen.some((at) => at === null || !Number.isInteger(at) || at < 0 || at >= columns)) return false;
  return new Set(chosen).size === chosen.length;
}

function readAll(store: MappingStore | null | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(MAPPING_KEY) ?? '{}');
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The mapping saved for a file with this header, or null (nothing saved, another header, unreadable storage). */
export function loadCsvMapping(store: MappingStore | null | undefined, headers: readonly string[]): CsvColumnMapping | null {
  const saved = readAll(store)[csvHeaderSignature(headers)] as Partial<CsvColumnMapping> | undefined;
  if (!saved || typeof saved !== 'object') return null;
  const candidate = { date: saved.date ?? null, description: saved.description ?? null, amount: saved.amount ?? null, debit: saved.debit ?? null };
  if (!isValidCsvMapping(candidate, headers.length)) return null;
  return { date: candidate.date, description: candidate.description, amount: candidate.amount, ...(candidate.debit === null ? {} : { debit: candidate.debit }) } as CsvColumnMapping;
}

/** Remembers the mapping for the next file with this header. A storage that refuses is not an error: the user just chooses again. */
export function saveCsvMapping(store: MappingStore | null | undefined, headers: readonly string[], mapping: CsvColumnMapping): void {
  try {
    if (!store) return;
    store.setItem(MAPPING_KEY, JSON.stringify({ ...readAll(store), [csvHeaderSignature(headers)]: mapping }));
  } catch {
    /* private mode or a full storage: the mapping is just not remembered */
  }
}
