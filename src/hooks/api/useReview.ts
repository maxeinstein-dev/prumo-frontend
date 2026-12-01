import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import type { ReviewDecision, ReviewResponse } from '../../utils/review';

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
    refetchOnWindowFocus: false,
  });
}

interface KindKey {
  householdId?: string;
  kind: string;
  key: string;
}

/** The DELETE routes take kind and key in the query string (a key may carry '+', '#' or ':'). */
function kindKeyQuery(input: KindKey): string {
  const q = new URLSearchParams({ kind: input.kind, key: input.key });
  if (input.householdId) q.set('householdId', input.householdId);
  return q.toString();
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
