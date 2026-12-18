import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from './api';
// P33: stand-in for hooks/api/useBudgets, only so the transactions context can be bundled: no budgets, no calls.
export function useBudgets(_params?: unknown) {
  return useQuery({ queryKey: ['stub-budgets'], queryFn: async () => [], enabled: false });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
export const useSetIncomeBase = useIdleMutation;
export const useRevertIncomeBase = useIdleMutation;

// P39 L1: the Gastos screen reads the summary and the income base and creates a ceiling. Same requests as the real hooks
// (minus auth); the answers are the fake server's (`fake.people`), and POST /budgets and PATCH /budgets/:id are recorded.
export function useBudgetSummary(params: { householdId: string; month?: string }) {
  return useQuery({
    queryKey: ['budgets', 'summary', params],
    enabled: !!params.householdId && !!params.month,
    staleTime: 0,
    queryFn: async () => (await apiClient.get('/budgets/summary', params as never) as any).data,
  });
}
export function useIncomeBase(params: { householdId?: string; month: string }) {
  return useQuery({
    queryKey: ['budgets', 'income-base', params.householdId ?? null, params.month],
    enabled: !!params.householdId,
    staleTime: 0,
    queryFn: async () => (await apiClient.get('/budgets/income-base', { householdId: params.householdId, month: params.month }) as any).data,
  });
}
export function useCreateBudget() {
  return useMutation({
    mutationFn: async (data: unknown) => {
      const g = globalThis as any;
      g.__fake.calls.push({ kind: 'create-budget', url: '/budgets', payload: data });
      // P49 ticket 13: an error object is thrown as it is (a refusal built by toApiError), anything else as a plain Error
      if (g.__fake.createBudgetFails) throw g.__fake.createBudgetFails instanceof Error ? g.__fake.createBudgetFails : new Error('server refused');
      return { id: 'budget-new', ...(data as object) };
    },
  });
}
export function useUpdateBudget() {
  return useMutation({
    mutationFn: async (data: { id: string }) => {
      const g = globalThis as any;
      g.__fake.calls.push({ kind: 'update-budget', url: `/budgets/${data.id}`, payload: data });
      return data;
    },
  });
}

// P32 L5: deleting a ceiling from the Gastos dialog is recorded like the other writes.
export function useDeleteBudget() {
  return useMutation({
    mutationFn: async (id: string) => {
      const g = globalThis as any;
      g.__fake.calls.push({ kind: 'delete-budget', url: `/budgets/${id}`, payload: { id } });
      if (g.__fake.deleteBudgetFails) throw new Error('server refused');
      return { id };
    },
  });
}
