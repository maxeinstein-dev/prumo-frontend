// Same requests as the real src/hooks/api/useCaptures.ts, minus AuthContext (the simulation has no session). Only the hooks
// the confirmation dialog uses. The confirm goes through the api stub, so a scenario reads the body it sent.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './api';

export function useCapturePaymentOptions(id: string, householdId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['captures', 'payment-options', householdId ?? null, id],
    enabled: !!householdId && enabled,
    queryFn: async () => null,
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

export function useConfirmCapturePayment() {
  return useMutation({ mutationFn: async () => { throw new Error('the payment route is not simulated here'); } });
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
