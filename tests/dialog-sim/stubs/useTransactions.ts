import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from './api';
// Stand-in for hooks/api/useTransactions (the real one pulls the auth context). The settlement dialog only lists
// candidates: `globalThis.__transactionsFor(params)` answers like the server ({ data: Transaction[], pagination }).
export function useTransactions(params: { householdId?: string; type?: string; search?: string; limit?: number }) {
  return useQuery({
    queryKey: ['transactions', 'list', params],
    enabled: !!params.householdId,
    staleTime: 0,
    queryFn: async () => {
      const g = globalThis as any;
      g.__fake.calls.push({ kind: 'transactions-list', params });
      return JSON.parse(JSON.stringify(g.__transactionsFor ? g.__transactionsFor(params) : { data: [], pagination: { nextCursor: null, hasMore: false } }));
    },
  });
}

// P33: the add-transaction mutation of the real hook (same request), so a scenario can read the body the context built.
export function useCreateTransaction() {
  return useMutation({
    mutationFn: async (data: unknown) => {
      const response: any = await apiClient.post('/transactions', data);
      return response.data;
    },
  });
}

// The rest of what the transactions context asks of this module: mutations the scenarios never call.
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
// P33: the update mutation records the body the context built (an edit of a stored refund, ticking and unticking "É estorno").
export function useUpdateTransaction() {
  return useMutation({
    mutationFn: async (data: unknown) => {
      (globalThis as any).__fake.calls.push({ kind: 'update-transaction', payload: data });
      return {};
    },
  });
}
export const useDeleteTransaction = useIdleMutation;
export const useCreateInstallmentPurchase = useIdleMutation;
export const useCreateTransfer = useIdleMutation;
