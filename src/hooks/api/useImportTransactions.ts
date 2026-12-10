import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, axiosInstance } from '../../utils/api';
import type { ApiResponse } from '../../utils/api';
import { confirmTimeoutMs, type ImportSkippedReason } from '../../utils/importStatement';
import { loadCsvMapping, saveCsvMapping } from '../../utils/statementChecks';

export type ImportTransactionType = 'INCOME' | 'EXPENSE';

export interface ImportPreviewRow {
  index: number;
  date: string;
  description: string;
  amount: number;
  type: ImportTransactionType;
  duplicate: boolean;
  /** The same line (type, day, amount, description) shows up more than once in the file: it comes unchecked, to be confirmed. */
  repeatedInFile?: boolean;
}

/** The balance the file prints for itself (OFX): signed amount and the day it is from ('YYYY-MM-DD'). */
export interface ImportFileBalance {
  amount: number;
  asOf: string;
}

/** Positions (0-based) of the three columns of a CSV. */
export interface CsvColumnMapping {
  date: number;
  description: number;
  /** With `debit`, the credit column (what comes in). */
  amount: number;
  /** Optional separate debit column (what goes out). */
  debit?: number;
}

/** A CSV whose header names no known columns: the header cells and the server's guess for each column (null: no guess). */
export interface CsvMappingRequest {
  headers: string[];
  suggested: { date: number | null; description: number | null; amount: number | null; debit?: number | null };
}

/** A line of the file the server could not read: its position (CSV line or OFX entry) and why. */
export interface ImportSkippedRow {
  line: number;
  reason: ImportSkippedReason;
}

export interface ImportPreview {
  rows: ImportPreviewRow[];
  total: number;
  duplicateCount: number;
  newCount: number;
  repeatedInFileCount?: number;
  /** The balance the file prints (OFX), or null. Sent back on confirm so the server compares it with the account. */
  fileBalance?: ImportFileBalance | null;
  /** CSV with an unknown header: no rows, and the dialog asks which column is which. */
  needsMapping?: CsvMappingRequest;
  /** The preview was read with a column mapping (the user's or a saved one). */
  mappingUsed?: CsvColumnMapping;
  /** The header cells of that CSV, so the columns can be chosen again. */
  csvHeaders?: string[];
  /** Lines left out of the preview (the first 100; `skippedCount` has the total). Absent on a backend that predates it. */
  skipped?: ImportSkippedRow[];
  skippedCount?: number;
}

/** The balance of the file against the account's on the same day (more than one cent apart is `matches: false`). */
export interface ImportBalanceCheck {
  fileBalance: number;
  asOf: string;
  appBalance: number;
  /** app minus file */
  difference: number;
  matches: boolean;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  ids: string[];
  balanceCheck?: ImportBalanceCheck | null;
}

export interface ImportPreviewParams {
  householdId?: string;
  accountId: string;
  file: File;
  /** The columns of a CSV whose header the server does not know, as the user chose them (saved for the next file with that header). */
  mapping?: { columns: CsvColumnMapping; headers: string[] };
}

export interface ConfirmImportRow {
  date: string;
  description: string;
  amount: number;
  type: ImportTransactionType;
}

export interface ConfirmImportParams {
  householdId?: string;
  accountId: string;
  rows?: ConfirmImportRow[];
  importId?: string;
  /** The balance the preview showed for the file: the server compares it with the account's after the import. */
  fileBalance?: ImportFileBalance;
}

/**
 * Upload a .csv/.ofx file and get the parsed preview.
 * Sends multipart FormData WITHOUT a manual Content-Type: the browser sets
 * `multipart/form-data; boundary=...` automatically. This must bypass
 * `apiClient.post` because the shared axios instance defaults to
 * `Content-Type: application/json`, under which axios would JSON-stringify
 * the FormData and destroy the file upload. The response interceptor
 * (formatted {message, status} Error) still applies since it lives on
 * the shared axios instance.
 */
export function useImportPreview() {
  return useMutation({
    mutationFn: async ({ householdId, accountId, file, mapping }: ImportPreviewParams): Promise<ImportPreview> => {
      const send = async (columns?: CsvColumnMapping) => {
        const formData = new FormData();
        formData.append('accountId', accountId);
        if (householdId) {
          formData.append('householdId', householdId);
        }
        if (columns) formData.append('mapping', JSON.stringify(columns));
        formData.append('file', file);

        const response = await axiosInstance.post<ApiResponse<ImportPreview>>(
          '/transactions/import/preview',
          formData,
          {
            // Remove the instance JSON default so the browser sets multipart + boundary.
            headers: { 'Content-Type': undefined as unknown as string },
          },
        );
        return response.data.data!;
      };

      const first = await send(mapping?.columns);
      if (mapping) {
        // The user's choice is remembered once the server could read the file with it.
        // Only a choice that read at least one line is remembered: a wrong one would come back with every file of that header.
        if (first.needsMapping === undefined && first.rows.length > 0) saveCsvMapping(localStorage, mapping.headers, mapping.columns);
        return first.needsMapping === undefined ? { ...first, mappingUsed: mapping.columns, csvHeaders: mapping.headers } : first;
      }
      if (!first.needsMapping) return first;
      // A header seen before: the same columns are used again, with no question.
      const saved = loadCsvMapping(localStorage, first.needsMapping.headers);
      if (!saved) return first;
      const second = await send(saved);
      return second.needsMapping === undefined ? { ...second, mappingUsed: saved, csvHeaders: first.needsMapping.headers } : first;
    },
  });
}

/**
 * Confirm the import of the previewed rows. Send EVERY row of the preview, duplicates included: the server decides
 * which ones are already on the account with the rule the preview used (the Nth identical row is a duplicate only when
 * the account holds N), which gives the same answer only when it sees the same list. The wait grows with the number
 * of rows because the server saves them one by one (about 25 ms each).
 */
export function useConfirmImport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ householdId, accountId, rows, importId, fileBalance }: ConfirmImportParams) => {
      const response = await apiClient.post<ImportResult>(
        '/transactions/import/confirm',
        {
          ...(householdId ? { householdId } : {}),
          accountId,
          ...(rows ? { rows } : {}),
          ...(importId ? { importId } : {}),
          ...(fileBalance ? { fileBalance } : {}),
        },
        { timeout: confirmTimeoutMs(rows?.length ?? 0) },
      );
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/**
 * Alias consumed by ImportTransactionsDialog (parallel lane).
 * Same mutation as useConfirmImport.
 */
export const useImportTransactions = useConfirmImport;
