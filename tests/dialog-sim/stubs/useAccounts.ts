import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './api';
// Same query options as the real hook (src/hooks/api/useAccounts.ts), minus auth; the fake server returns a NEW object every fetch.
export function useAccounts(params: { householdId: string }) {
  return useQuery({
    queryKey: ['accounts', params],
    queryFn: async () => JSON.parse(JSON.stringify((globalThis as any).__accountsPayload)),
    enabled: !!params.householdId,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
}

// Same request and invalidations as the real useAdjustAccountBalance (src/hooks/api/useAccounts.ts).
export function useAdjustAccountBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ accountId, ...data }: { accountId: string; newBalance: number; date?: string; reason?: string }) => {
      const response: any = await apiClient.post(`/accounts/${accountId}/adjust-balance`, data);
      return response.data!;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['accounts', variables.accountId] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
}

// Same query as the real useAvailableAccounts (src/hooks/api/useAccounts.ts), minus auth: the answer is { accounts, totals }.
export function useAvailableAccounts(householdId: string, includeInactive = false) {
  return useQuery({
    queryKey: ['accounts', 'available', householdId, includeInactive],
    queryFn: async () => JSON.parse(JSON.stringify((globalThis as any).__accountsPayload)),
    enabled: !!householdId,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
}

// P33: the accounts mutations the transactions context asks of this module; the scenarios never call them.
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
// P36 L4: the account form's bodies are recorded (kind 'create-account' / 'update-account'), as the real hooks send them.
export const useCreateAccount = () => useMutation({
  mutationFn: async (data: any) => {
    (globalThis as any).__fake.calls.push({ kind: 'create-account', payload: data });
    return { id: 'acc-new', householdId: data.householdId ?? 'h1', ...data };
  },
});
export const useUpdateAccount = () => useMutation({
  mutationFn: async (data: any) => {
    (globalThis as any).__fake.calls.push({ kind: 'update-account', payload: data });
    return { ...data, balance: 0 };
  },
});
export const useDeleteAccount = useIdleMutation;

// P47 #22: the debt of the cards on Cartões (same request as the real hook, minus auth).
export function useAccountsSummary(householdId: string) {
  return useQuery({
    queryKey: ['accounts', 'summary', householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const response: any = await apiClient.get('/accounts/summary', { householdId });
      return response.data;
    },
  });
}
