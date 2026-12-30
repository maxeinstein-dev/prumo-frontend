// Same requests as the real src/hooks/api/useCaptures.ts, minus AuthContext (the simulation has no session). Only the hooks
// the confirmation dialog uses. The confirm goes through the api stub, so a scenario reads the body it sent.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './api';

export function useCapturePaymentOptions(id: string, householdId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['captures', 'payment-options', householdId ?? null, id],
    enabled: !!householdId && enabled,
    // P49 06: a scenario may offer bills (`__paymentOptions`); none by default
    queryFn: async () => (globalThis as any).__paymentOptions ?? null,
  });
}

export function useConfirmCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: unknown }) => {
      const response: any = await apiClient.post(`/captures/${input.id}/confirm`, input.body);
      return response?.data;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['captures'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
}

// P50 06: the same request as the real hook (the household in the query); it goes through the api stub (fake.applyAdjust).
export function useApplyCaptureAdjust() {
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: unknown }) => {
      const url = `/captures/${input.id}/apply-adjust${input.householdId ? `?householdId=${encodeURIComponent(input.householdId)}` : ''}`;
      const response: any = await apiClient.post(url, input.body);
      return response?.data;
    },
  });
}

// P49 06: the same request as the real hook; it goes through the api stub (fake.confirm), so a scenario can refuse it.
export function useConfirmCapturePayment() {
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: unknown }) => {
      const response: any = await apiClient.post(`/captures/${input.id}/confirm-payment`, input.body);
      return response?.data;
    },
  });
}

// P36 L4: the Início lists the captures waiting (none here): same shape as the real hooks, minus auth, the answer is the fake server's.
export function useCaptures(params: { householdId?: string; status: string }) {
  return useQuery({
    queryKey: ['captures', 'list', params.householdId ?? null, params.status],
    enabled: !!params.householdId,
    queryFn: async () => ({ pages: [{ data: [], pagination: { nextCursor: null, hasMore: false } }], pageParams: [null] }),
  });
}
export function useCapturesCount(householdId: string | undefined, _status = 'PENDING') {
  return useQuery({
    queryKey: ['captures', 'count', householdId ?? null],
    enabled: !!householdId,
    queryFn: async () => 0,
  });
}

// P50 ticket 01: the backlog of GET /captures/count; a scenario sets `__captureBacklog` (none by default: an older server).
export function useCaptureBacklog(householdId: string | undefined) {
  return useQuery({
    queryKey: ['captures', 'count', householdId ?? null, 'backlog'],
    enabled: !!householdId,
    queryFn: async () => (globalThis as any).__captureBacklog ?? null,
  });
}

// P38 L1: the same requests as the real hooks. The scenarios program `fake.possibleMatches`, and read the calls.
export async function fetchPossibleMatches(householdId: string, query: Record<string, unknown>) {
  const response: any = await apiClient.get('/captures/possible-matches', { householdId, ...query });
  return response?.data ?? [];
}

export function usePossibleMatches(householdId: string | undefined, query: { accountId: string; amount: number; date: string; type: string } | null) {
  const key = query ? `${query.accountId}|${query.type}|${Math.round(query.amount * 100)}|${query.date}` : '';
  return useQuery({
    queryKey: ['captures', 'possible-matches', householdId ?? null, key],
    enabled: !!householdId && !!query,
    queryFn: () => fetchPossibleMatches(householdId as string, query as Record<string, unknown>),
    retry: false,
  });
}

export function useLinkCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; transactionId: string }) => {
      const response: any = await apiClient.post(`/captures/${input.id}/link`, { transactionId: input.transactionId });
      return response?.data;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['captures'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
}

export function useRememberCardRule(_householdId: string | undefined) {
  return useMutation({
    mutationFn: async (rule: { package: string; cardLast4: string; accountId: string }) => {
      const response: any = await apiClient.post('/captures/card-rules', rule);
      return response?.data ?? [];
    },
  });
}

// P47 #15: the account rules of Ajustes › Conexões. The rules come from `__captureRules`; saving records the draft in
// `__captureRulesSaved` and answers it as the new rules.
export function useCaptureAccountRules(householdId: string | undefined) {
  return useQuery({
    queryKey: ['captures', 'account-rules', householdId ?? null],
    enabled: !!householdId,
    queryFn: async () => JSON.parse(JSON.stringify((globalThis as any).__captureRules ?? [])),
  });
}
export function useSaveCaptureAccountRules(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { draft: Record<string, string> }) => {
      (globalThis as any).__captureRulesSaved = input.draft;
      return Object.entries(input.draft).filter(([, a]) => a).map(([k, accountId]) => {
        const [pkg, kind] = k.split('|');
        return { package: pkg, kind, accountId };
      });
    },
    onSuccess: (rules) => { queryClient.setQueryData(['captures', 'account-rules', householdId ?? null], rules); },
  });
}
// Money moved to or from a savings of a goal (SavingsDismissDialog): the request as the real hooks send it.
const useSavingsRequest = (path: string) =>
  useMutation({ mutationFn: (input: { id: string; balanceSettled?: boolean }) => apiClient.post(`/captures/${input.id}/${path}`, input.balanceSettled ? { balanceSettled: true } : undefined) });
export const useConfirmSavingsMove = () => useSavingsRequest('confirm-savings');
export const useDismissCapture = () => useSavingsRequest('dismiss');
