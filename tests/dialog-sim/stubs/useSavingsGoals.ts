import { useMutation, useQuery } from '@tanstack/react-query';
// P33: stand-in for hooks/api/useSavingsGoals, only so the transactions context can be bundled.
export function useSavingsGoals(_params?: unknown) {
  return useQuery({ queryKey: ['stub-savings-goals'], queryFn: async () => [], enabled: false });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
export const useCreateSavingsGoal = useIdleMutation;
export const useUpdateSavingsGoal = useIdleMutation;
export const useDeleteSavingsGoal = useIdleMutation;
export const useContributeToGoal = useIdleMutation;
export function useSavingsGoalsSummary(_params?: unknown) { return useQuery({ queryKey: ['stub-goals-summary'], queryFn: async () => null, enabled: false }); }
