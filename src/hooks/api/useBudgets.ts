import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../utils/api';
import { CategoryName, CategoryType } from '../../lib/enums';
import { useAuth } from '../../context/AuthContext';
import { incomeBaseRevertPath, type IncomeBaseView } from '../../utils/spendingScreen';

export interface Budget {
  id: string;
  householdId: string;
  categoryName: CategoryName | 'GENERAL';
  /** The ceiling in reais, already resolved for the month asked; null = a percentage with no income base (never 0). */
  monthlyLimit: number | null;
  /** P27 L6: `fixed` (an amount typed) or `share` (a percentage of the income base), and that percentage (12.5 = 12,5%). */
  limitForm?: 'fixed' | 'share';
  incomeSharePercent?: number | null;
  month: string;
  type: CategoryType;
  measure?: 'WHOLE' | 'OWN_SHARE';
  /** Last month in force ('YYYY-MM-DD', first day); null or absent = no end. */
  endMonth?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetSummary {
  budgets: Array<{
    budgetId: string;
    categoryName: CategoryName | 'GENERAL';
    categoryColor?: string;
    type?: CategoryType;
    /** Null = a percentage with no income base in force: there is no ceiling to compare with. */
    monthlyLimit: number | null;
    limitForm?: 'fixed' | 'share';
    incomeSharePercent?: number | null;
    spending: number;
    /** Spending minus what other people owe on those expenses (absent on an older API). */
    ownSpent?: number;
    /** How the budget is measured, and the amount the limit is compared with. */
    measure?: 'WHOLE' | 'OWN_SHARE';
    measured?: number;
    /** P26 L4: the average a reduced budget started from (reais); null for one set by hand, absent on an older API. */
    referenceAmount?: number | null;
    /** First month in force and last one ('YYYY-MM'; null = no end). Absent on an older API. */
    month?: string;
    endMonth?: string | null;
    /** Null together with `monthlyLimit`. */
    remaining: number | null;
    percentage: number;
    isOverBudget: boolean;
  }>;
  totalLimit: number;
  totalSpending: number;
  totalOwnSpending?: number;
  /** P39 L1: how a new ceiling of the month is measured (the measure of the other budgets); absent on an older API. */
  usualMeasure?: 'WHOLE' | 'OWN_SHARE';
}

export interface ListBudgetsParams {
  householdId?: string; // Optional - backend will use personal household if not provided
  startDate?: string;
  endDate?: string;
  categoryName?: CategoryName | 'GENERAL';
}

export interface BudgetSummaryParams {
  householdId: string;
  /** Planning month 'YYYY-MM' (reference month when set); or a date range. */
  month?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * List budgets
 */
export function useBudgets(params?: ListBudgetsParams) {
  const { currentUser } = useAuth();
  const isAuthenticated = !!currentUser;
  
  return useQuery({
    queryKey: ['budgets', params],
    queryFn: async () => {
      const response = await apiClient.get<Budget[]>('/budgets', params || {});
      return response.data!;
    },
    enabled: isAuthenticated && (!params || !!params.householdId), // Only fetch when authenticated and householdId is available
  });
}

/**
 * Get budget by ID
 */
export function useBudget(budgetId: string) {
  const { currentUser } = useAuth();
  const isAuthenticated = !!currentUser;
  
  return useQuery({
    queryKey: ['budgets', budgetId],
    queryFn: async () => {
      const response = await apiClient.get<Budget>(`/budgets/${budgetId}`);
      return response.data!;
    },
    enabled: isAuthenticated && !!budgetId, // Only fetch when authenticated and budgetId is available
  });
}

/**
 * Get budget summary
 */
export function useBudgetSummary(params: BudgetSummaryParams) {
  const { currentUser } = useAuth();
  const isAuthenticated = !!currentUser;
  
  return useQuery({
    queryKey: ['budgets', 'summary', params],
    queryFn: async () => {
      const response = await apiClient.get<BudgetSummary>('/budgets/summary', params);
      return response.data!;
    },
    // The screens show these numbers as they are: never an old answer after a transaction changed.
    staleTime: 0,
    refetchOnMount: 'always',
    enabled: isAuthenticated && !!params.householdId && (!!params.month || (!!params.startDate && !!params.endDate)), // Only fetch when authenticated and all params are available
  });
}

/**
 * Create budget mutation
 */
export function useCreateBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      householdId?: string; // Optional - backend will create personal household if not provided
      categoryName: CategoryName | 'GENERAL';
      /** Exactly one of `monthlyLimit` (above 0) and `incomeSharePercent` (above 0, at most 100). */
      monthlyLimit?: number;
      incomeSharePercent?: number;
      month: string;
      type: CategoryType;
      measure?: 'WHOLE' | 'OWN_SHARE';
    }) => {
      const response = await apiClient.post<Budget>('/budgets', data);
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      queryClient.invalidateQueries({ queryKey: ['budgets', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['review'] });
      // Invalidate auth/me to refresh household list
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });
}

/**
 * Update budget mutation
 */
export function useUpdateBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    // At most one of `monthlyLimit` (switches to a fixed amount) and `incomeSharePercent` (switches to a percentage)
    mutationFn: async ({ id, ...data }: { id: string } & Partial<Omit<Budget, 'monthlyLimit' | 'incomeSharePercent'>> & { monthlyLimit?: number; incomeSharePercent?: number }) => {
      const response = await apiClient.patch<Budget>(`/budgets/${id}`, data);
      return response.data!;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      queryClient.invalidateQueries({ queryKey: ['budgets', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['budgets', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['review'] });
    },
  });
}

/**
 * Delete budget mutation
 */
export function useDeleteBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (budgetId: string) => {
      const response = await apiClient.delete<{ id: string }>(`/budgets/${budgetId}`);
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      queryClient.invalidateQueries({ queryKey: ['budgets', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['review'] });
    },
  });
}


/**
 * P27 L6: the income base the percentage ceilings apply to (GET /budgets/income-base): the one in force in the month,
 * typed by hand for the month, else automatic (habitual net salary + cash benefits). The old server answers a shorter format; spendingScreen.ts reads both.
 */
export function useIncomeBase(params: { householdId?: string; month: string }) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['budgets', 'income-base', params.householdId ?? null, params.month],
    enabled: !!currentUser && !!params.householdId && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month),
    queryFn: async (): Promise<IncomeBaseView> => {
      const response = await apiClient.get<IncomeBaseView>('/budgets/income-base', { householdId: params.householdId, month: params.month });
      if (!response.data) throw new Error('Empty income base response');
      return response.data;
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** P27 L6: types the income base of ONE month (PUT /budgets/income-base); every ceiling in percent is read again. */
export function useSetIncomeBase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { householdId?: string; amount: number; month?: string }) => {
      const response = await apiClient.put<IncomeBaseView>('/budgets/income-base', body);
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['review'] });
    },
  });
}

/** P27 L6: removes the value typed for a month (DELETE /budgets/income-base): the month goes back to the automatic base. */
export function useRevertIncomeBase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { householdId?: string; month: string }) => {
      const response = await apiClient.delete<IncomeBaseView>(incomeBaseRevertPath(params.month, params.householdId));
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['review'] });
    },
  });
}
