import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import { kindKeyQuery, type ReductionPreview, type ReviewDecision, type ReviewResponse } from '../../utils/review';

/** Spending review of a month (GET /review, P26). Read-only; the numbers come computed by the server, in cents. */
export function useReview(params: { householdId?: string; month: string }) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['review', params.householdId ?? null, params.month],
    enabled: !!currentUser && !!params.householdId,
    queryFn: async (): Promise<ReviewResponse> => {
      const query: Record<string, unknown> = { month: params.month };
      if (params.householdId) query.householdId = params.householdId;
      const response = await apiClient.get<ReviewResponse>('/review', query);
      if (!response.data) throw new Error('Empty review response');
      return response.data;
    },
    // Lançamentos and Recorrências do not invalidate ['review']: read it again whenever the page opens.
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

interface KindKey {
  householdId?: string;
  kind: string;
  key: string;
}


function useInvalidateReview() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['review'] });
}

/** Hide a suggestion (POST /review/dismissals). */
export function useDismissSuggestion() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: async (input: KindKey) => {
      await apiClient.post('/review/dismissals', input);
    },
    onSuccess: invalidate,
  });
}

/** Show a dismissed suggestion again (DELETE /review/dismissals). */
export function useUndismissSuggestion() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: async (input: KindKey) => {
      await apiClient.delete(`/review/dismissals?${kindKeyQuery(input)}`);
    },
    onSuccess: invalidate,
  });
}

/**
 * "Cancelei" (POST /review/decisions). Ending the recurrence changes the recurrences and what the month will generate,
 * so those lists are refreshed too.
 */
export function useDecideSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: KindKey & { month: string; endRecurrence: boolean }) => {
      const response = await apiClient.post<ReviewDecision & { endedRecurrence: boolean }>('/review/decisions', input);
      return response.data!;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['review'] });
      if (data?.endedRecurrence) {
        queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }
    },
  });
}

/** Undo a "Cancelei" (DELETE /review/decisions). An ended recurrence stays ended. */
export function useUndecideSuggestion() {
  const invalidate = useInvalidateReview();
  return useMutation({
    mutationFn: async (input: KindKey) => {
      await apiClient.delete(`/review/decisions?${kindKeyQuery(input)}`);
    },
    onSuccess: invalidate,
  });
}

interface ReductionInput {
  householdId?: string;
  categoryName: string;
  month: string;
  percent: number;
}

/**
 * P26 L4: preview of "Reduzir" (GET /review/reductions): the average, the new limit and the budget already there.
 * Writes nothing; asked again for each percent while the dialog is open.
 */
export function useReductionPreview(input: ReductionInput | null) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['review', 'reduction', input?.householdId ?? null, input?.categoryName ?? null, input?.month ?? null, input?.percent ?? null],
    enabled: !!currentUser && !!input,
    queryFn: async (): Promise<ReductionPreview> => {
      const query: Record<string, unknown> = { categoryName: input!.categoryName, month: input!.month, percent: input!.percent };
      if (input!.householdId) query.householdId = input!.householdId;
      const response = await apiClient.get<ReductionPreview>('/review/reductions', query);
      if (!response.data) throw new Error('Empty reduction preview');
      return response.data;
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** P26 L4: "Reduzir" (POST /review/reductions) sets the category budget; the review and the budgets are read again. */
export function useReduceCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReductionInput & { confirmHigher: boolean }) => {
      const response = await apiClient.post<ReductionPreview>('/review/reductions', input);
      return response.data!;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['review'] });
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    },
  });
}
