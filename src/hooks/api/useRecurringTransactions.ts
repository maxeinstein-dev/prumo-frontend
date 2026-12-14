import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { CategoryType, RecurrenceFrequency, CategoryName } from '../../lib/enums';
import type { Transaction } from './useTransactions';
import type { ForecastDetail, ForecastStrategy } from '../../utils/forecastStrategy';
import { undoSkipRequest, unlinkRequest } from '../../utils/recurrenceOccurrence';

export interface RecurringTransaction {
  id: string;
  householdId: string;
  description: string;
  amount: number;
  categoryName: CategoryName;
  accountId: string;
  /** P44: the default payer (the account is then only a reference). */
  paidByPerson?: { id: string; name: string } | null;
  frequency: RecurrenceFrequency;
  startDate: string;
  endDate?: string;
  nextRunAt: string;
  isActive: boolean;
  /** Phase 5: the amount follows the most recent occurrence the user adjusts. Absent on an older server. */
  followLastAmount?: boolean;
  /** YYYY-MM-DD of the newest occurrence up to today + 31 days; null when none; absent on an older server. */
  lastOccurrenceDate?: string | null;
  /** Months between an occurrence's date and the month it refers to; null = same month. Absent on an older server. */
  competenceOffsetMonths?: number | null;
  /** How the amount of the next occurrence is forecast. Absent on an older server (= the last value). */
  forecastStrategy?: ForecastStrategy;
  forecastWindow?: number | null;
  dailyRate?: number | null;
  safetyBusinessDays?: number;
  nonWorkingDays?: string[];
  optionalHolidays?: string[];
  aliases?: string[];
  /** P19: default split of every occurrence (empty when none). */
  defaultShares?: import('../../utils/defaultSplit').DefaultShare[];
  earlyDiscountDay?: number | null;
  earlyDiscountType?: 'FIXED' | 'PERCENT' | null;
  earlyDiscountValue?: number | null;
  /** The discount of the next occurrence while it can still be had (list only). */
  earlyDiscount?: { limitDate: string; fullAmount: number; discountedAmount: number; savings: number } | null;
  /** What the next occurrence is expected to carry and how it was reached (list only). */
  forecast?: ForecastDetail | null;
  /** P34 L3: due dates the user skipped ("Pular este mês"), newest first; absent on an older server. */
  skippedDates?: string[];
  createdAt: string;
  updatedAt: string;
}

/** Sent back by the transaction update when it changed the amount of the recurrence the transaction belongs to. */
export interface RecurringUpdatedNotice {
  id: string;
  amount: number;
}

export interface ListRecurringTransactionsParams {
  householdId: string;
  isActive?: boolean;
  type?: CategoryType;
}

/**
 * List recurring transactions
 */
export interface RecurringTransactionsResponse {
  success: boolean;
  data: RecurringTransaction[];
}

export function useRecurringTransactions(params: ListRecurringTransactionsParams) {
  const { currentUser } = useAuth();
  const isAuthenticated = !!currentUser;
  
  return useQuery({
    queryKey: ['recurring-transactions', params],
    queryFn: async () => {
      const response = await apiClient.get<RecurringTransactionsResponse>('/recurring-transactions', params);
      return response.data!;
    },
    enabled: isAuthenticated && !!params.householdId, // Only fetch when authenticated and householdId is available
  });
}

/**
 * Get recurring transactions that are due
 */
export function useDueRecurringTransactions(householdId: string) {
  const { currentUser } = useAuth();
  const isAuthenticated = !!currentUser;
  
  return useQuery({
    queryKey: ['recurring-transactions', 'due', householdId],
    queryFn: async () => {
      const response = await apiClient.get<RecurringTransaction[]>('/recurring-transactions/due', { householdId });
      return response.data!;
    },
    enabled: isAuthenticated && !!householdId, // Only fetch when authenticated and householdId is available
  });
}

/**
 * Get recurring transaction by ID
 */
export function useRecurringTransaction(recurringId: string) {
  return useQuery({
    queryKey: ['recurring-transactions', recurringId],
    queryFn: async () => {
      const response = await apiClient.get<RecurringTransaction>(`/recurring-transactions/${recurringId}`);
      return response.data!;
    },
    enabled: !!recurringId,
  });
}

/**
 * Create recurring transaction mutation
 */
export function useCreateRecurringTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      householdId?: string; // Optional - backend will create personal household if not provided
      description?: string;
      amount: number;
      categoryName: CategoryName;
      accountId: string;
      paidByPersonId?: string; // P44: the default payer
      frequency: RecurrenceFrequency;
      startDate: string;
      nextRunAt: string;
      endDate?: string;
      isActive?: boolean;
      followLastAmount?: boolean;
      competenceOffsetMonths?: number | null;
      forecastStrategy?: ForecastStrategy;
      forecastWindow?: number | null;
      dailyRate?: number | null;
      safetyBusinessDays?: number;
      nonWorkingDays?: string[];
      optionalHolidays?: string[];
      aliases?: string[];
      /** P19: who takes a part of each occurrence; omitted = none. */
      defaultShares?: Array<{ personId: string; percent: number }>;
      earlyDiscountDay?: number | null;
      earlyDiscountType?: 'FIXED' | 'PERCENT' | null;
      earlyDiscountValue?: number | null;
    }) => {
      const response = await apiClient.post<RecurringTransaction>('/recurring-transactions', data);
      return response.data!;
    },
    onSuccess: () => {
      // The card statement forecast depends on the recurrences.
      queryClient.invalidateQueries({ queryKey: ['transactions', 'credit-card-invoice'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', 'card-commitment'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
      // P19: an occurrence generated right away may carry the default split
      queryClient.invalidateQueries({ queryKey: ['people'] });
      // Invalidate auth/me to refresh household list
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });
}

/**
 * Update recurring transaction mutation
 */
export function useUpdateRecurringTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: { id: string } & Partial<RecurringTransaction>) => {
      const response = await apiClient.patch<RecurringTransaction>(`/recurring-transactions/${id}`, data);
      return response.data!;
    },
    onSuccess: (_, variables) => {
      // The card statement forecast depends on the recurrences.
      queryClient.invalidateQueries({ queryKey: ['transactions', 'credit-card-invoice'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', 'card-commitment'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions', 'due'] });
      // P19: an occurrence generated right away may carry the default split
      queryClient.invalidateQueries({ queryKey: ['people'] });
    },
  });
}

/**
 * Delete recurring transaction mutation
 */
export function useDeleteRecurringTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (recurringId: string) => {
      const response = await apiClient.delete<{ id: string }>(`/recurring-transactions/${recurringId}`);
      return response.data!;
    },
    onSuccess: () => {
      // The card statement forecast depends on the recurrences.
      queryClient.invalidateQueries({ queryKey: ['transactions', 'credit-card-invoice'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', 'card-commitment'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions', 'due'] });
    },
  });
}

/**
 * Execute recurring transaction mutation
 */
export function useExecuteRecurringTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ recurringId, ...data }: { recurringId: string; date?: string; amount?: number; paid?: boolean }) => {
      const response = await apiClient.post<{ transaction: Transaction; nextRunAt?: string; skipped?: boolean; recurringTransaction?: RecurringTransaction }>(
        `/recurring-transactions/${recurringId}/execute`,
        data
      );
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions', 'due'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['people'] }); // P19: the occurrence may carry the default split
    },
  });
}


/**
 * Pay the next occurrence of a recurrence ahead (POST /recurring-transactions/:id/pay-next): creates the occurrence of its
 * nextRunAt already paid (the discounted amount until the limit day, the full one after) and moves the recurrence on.
 * Refreshes everything that shows money: balances, bills, cash flow, card commitment and the recurrences.
 */
export function usePayNextOccurrence() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ recurringId, ...body }: { recurringId: string; amount?: number; date?: string; accountId?: string }) => {
      const response = await apiClient.post<{ transaction: Transaction; nextRunAt?: string }>(`/recurring-transactions/${recurringId}/pay-next`, body);
      return response.data!;
    },
    // On success or failure: a 409 means the data on screen is stale, so it is refreshed either way.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] }); // lists, summaries, card invoice and commitment
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }); // cash flow, bills, home
      queryClient.invalidateQueries({ queryKey: ['people'] }); // P19: the occurrence may carry the default split
    },
  });
}


const refreshAfterOccurrenceAction = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
  queryClient.invalidateQueries({ queryKey: ['transactions'] });
  queryClient.invalidateQueries({ queryKey: ['accounts'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] }); // cash flow, bills, home
};

/** P34 L3: the entries the adoption rule takes for the next occurrence of a recurrence (read-only), asked when the dialog opens. */
export function useOccurrenceCandidates(recurringId: string | null) {
  return useQuery({
    queryKey: ['recurring-transactions', 'occurrence-candidates', recurringId],
    enabled: !!recurringId,
    staleTime: 0,
    queryFn: async () => {
      const response = await apiClient.get<{ dueDate: string; candidates: import('../../utils/recurrenceOccurrence').OccurrenceCandidate[] }>(
        `/recurring-transactions/${recurringId}/occurrence-candidates`,
      );
      return response.data!;
    },
  });
}

/** P34 L3: "Já paguei" with an entry that already exists: it becomes the next occurrence and the recurrence moves on. */
export function useLinkOccurrenceTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recurringId, transactionId }: { recurringId: string; transactionId: string }) => {
      const response = await apiClient.post<{ transaction: { id: string }; nextRunAt: string }>(`/recurring-transactions/${recurringId}/link-transaction`, { transactionId });
      return response.data!;
    },
    onSettled: () => refreshAfterOccurrenceAction(queryClient), // a 409 means the screen is stale: refreshed either way
  });
}

/** P34: the undo of a link: the entry leaves the recurrence, the pair is refused from now on and what the link changed is reverted. */
export function useUnlinkOccurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recurringId, transactionId }: { recurringId: string; transactionId: string }) => {
      const request = unlinkRequest(recurringId, transactionId);
      const response = await apiClient.post<{ transactionId: string; reverted: boolean }>(request.path, request.body);
      return response.data!;
    },
    onSettled: () => refreshAfterOccurrenceAction(queryClient),
  });
}

/** P34: "Desfazer pulo": the skipped month comes back as the next occurrence (only the latest skip). */
export function useUndoSkip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recurringId, dueDate }: { recurringId: string; dueDate: string }) => {
      const request = undoSkipRequest(recurringId, dueDate);
      const response = await apiClient.post<{ restoredDate: string; nextRunAt: string }>(request.path, request.body);
      return response.data!;
    },
    onSettled: () => refreshAfterOccurrenceAction(queryClient),
  });
}

/** P34 L3: "Pular este mês": the recurrence moves on without creating an entry; `dueDate` guards against a second tap. */
export function useSkipOccurrence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recurringId, dueDate }: { recurringId: string; dueDate?: string }) => {
      const response = await apiClient.post<{ skippedDate: string; nextRunAt: string }>(`/recurring-transactions/${recurringId}/skip`, dueDate ? { dueDate } : {});
      return response.data!;
    },
    onSettled: () => refreshAfterOccurrenceAction(queryClient),
  });
}
