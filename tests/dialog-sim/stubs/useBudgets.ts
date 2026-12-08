import { useMutation, useQuery } from '@tanstack/react-query';
// P33: stand-in for hooks/api/useBudgets, only so the transactions context can be bundled: no budgets, no calls.
export function useBudgets(_params?: unknown) {
  return useQuery({ queryKey: ['stub-budgets'], queryFn: async () => [], enabled: false });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
export const useCreateBudget = useIdleMutation;
export const useUpdateBudget = useIdleMutation;
export const useDeleteBudget = useIdleMutation;
