import { useMutation, useQuery } from '@tanstack/react-query';
// P33: stand-in for hooks/api/useSavingsGoals, only so the transactions context can be bundled.
// P47 #12: a scenario sets `__savingsGoalsPayload` (the list of the server) to draw the page of Metas.
export function useSavingsGoals(_params?: unknown) {
  const g = globalThis as any;
  return useQuery({ queryKey: ['stub-savings-goals'], queryFn: async () => JSON.parse(JSON.stringify(g.__savingsGoalsPayload ?? [])), enabled: g.__savingsGoalsPayload !== undefined });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
// Retirement: a scenario sets `__goalWrites` (an array) to receive the body the form sends
const useRecordedMutation = (kind: string) => useMutation({
  mutationFn: async (body: unknown) => {
    const writes = (globalThis as any).__goalWrites;
    if (!Array.isArray(writes)) throw new Error('not simulated here');
    writes.push([kind, JSON.parse(JSON.stringify(body))]);
    return {};
  },
});
export const useCreateSavingsGoal = () => useRecordedMutation('create');
export const useUpdateSavingsGoal = () => useRecordedMutation('update');
export const useDeleteSavingsGoal = useIdleMutation;
// P49 #12: a scenario sets `__contributeError` (a function that builds the error) to refuse "Guardar agora"
export const useContributeToGoal = () => useMutation({
  mutationFn: async (_vars: unknown) => {
    const make = (globalThis as any).__contributeError;
    throw typeof make === 'function' ? make() : new Error('not simulated here');
  },
});
// P47 #12: and `__savingsGoalsSummary` (free and kept money of the accounts with a goal) for the card of the reserve
export function useSavingsGoalsSummary(_params?: unknown) {
  const g = globalThis as any;
  return useQuery({ queryKey: ['stub-goals-summary'], queryFn: async () => JSON.parse(JSON.stringify(g.__savingsGoalsSummary ?? null)), enabled: g.__savingsGoalsSummary !== undefined });
}
export const useUndoLastContribution = useIdleMutation;
