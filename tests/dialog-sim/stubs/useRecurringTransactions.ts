import { useMutation, useQuery } from '@tanstack/react-query';
// P33: stand-in for hooks/api/useRecurringTransactions, only so the transactions context can be bundled.
export function useRecurringTransactions(_params?: unknown) {
  return useQuery({ queryKey: ['stub-recurring'], queryFn: async () => [], enabled: false });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
export const useCreateRecurringTransaction = useIdleMutation;
export const useUpdateRecurringTransaction = useIdleMutation;
export const useDeleteRecurringTransaction = useIdleMutation;
export const useExecuteRecurringTransaction = useIdleMutation;
