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

// P37 L2: the transaction of a settlement (its account is named in the undo confirmation); same request as the real hook.
export function useTransaction(transactionId: string) {
  return useQuery({
    queryKey: ['transactions', transactionId],
    enabled: !!transactionId,
    queryFn: async () => {
      const response: any = await apiClient.get(`/transactions/${transactionId}`);
      return response.data;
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
      // P37 L2: a scenario programs the server answer of the edit (the shares notices) or its failure (a 400)
      const g = globalThis as any;
      if (g.__updateError) throw g.__updateError;
      return g.__updateAnswer ?? {};
    },
  });
}
export const useDeleteTransaction = useIdleMutation;
// P37 L3: the purchase in installments of the real hook (same request): the scenario reads the body and the ids come back.
export function useCreateInstallmentPurchase() {
  return useMutation({
    mutationFn: async (data: unknown) => {
      const response: any = await apiClient.post('/transactions/installments', data);
      return response.data;
    },
  });
}
// P49 10: the transfer of the lançamento form goes to the fake api (POST /transactions/transfers), like the real hook
export function useCreateTransfer() {
  return useMutation({
    mutationFn: async (data: unknown) => {
      const response: any = await apiClient.post('/transactions/transfers', data);
      return response.data;
    },
  });
}

// P36 L4: the Início reads the month overview (same request as the real hook, minus auth); the answer is the fake server's.
export function useDashboardOverview(params: { householdId?: string; month: string }) {
  return useQuery({
    queryKey: ['dashboard', 'overview', params],
    enabled: !!params.householdId && !!params.month,
    staleTime: 0,
    queryFn: async () => {
      const response: any = await apiClient.get('/dashboard/overview', { month: params.month, householdId: params.householdId });
      return response.data;
    },
  });
}

// P47 #22: the hooks of the Cartões page, with the same requests as the real ones (minus auth); the answers are the fake
// server's (in the scenarios of the page, the demo's).
type InvoiceParams = { accountId?: string | null; month: string; householdId?: string | null; limit?: number; cursor?: string };
const invoiceGet = async ({ accountId, month, householdId, limit, cursor }: InvoiceParams) => {
  const response: any = await apiClient.get(`/transactions/credit-cards/${accountId}/invoice/${month}`, {
    ...(householdId && { householdId }), ...(limit && { limit }), ...(cursor && { cursor }),
  });
  return { data: response.data, pagination: response.pagination || { nextCursor: null, hasMore: false } };
};
export function useCreditCardInvoice(params: InvoiceParams) {
  return useQuery({
    queryKey: ['transactions', 'credit-card-invoice', params.accountId, params.month, params.householdId, params.limit],
    enabled: !!params.accountId && !!params.month,
    queryFn: () => invoiceGet(params),
  });
}
export function useLoadMoreCreditCardInvoice() {
  return useMutation({ mutationFn: (params: InvoiceParams & { cursor: string }) => invoiceGet(params) });
}
export function usePayCreditCardInvoice() {
  return useMutation({
    mutationFn: async ({ accountId, ...body }: { accountId: string; sourceAccountId: string; amount?: number; month: string; description?: string; householdId?: string }) => {
      const response: any = await apiClient.post(`/transactions/credit-cards/${accountId}/pay-invoice`, body);
      return response.data;
    },
  });
}
export function useUndoCreditCardPayment() {
  return useMutation({
    mutationFn: async ({ accountId, transactionId }: { accountId: string; transactionId: string }) => {
      const response: any = await apiClient.delete(`/transactions/credit-cards/${accountId}/undo-payment/${transactionId}`);
      return response.data;
    },
  });
}
export const useDeleteInstallmentSeries = useIdleMutation;

// P47 #17: the statement of an account loads more pages (the fake answers one page)
export const useLoadMoreTransactions = useIdleMutation;
