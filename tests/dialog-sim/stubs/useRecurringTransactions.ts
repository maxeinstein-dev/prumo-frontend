import { useMutation, useQuery } from '@tanstack/react-query';
// P33: stand-in for hooks/api/useRecurringTransactions, only so the transactions context can be bundled.
// P40 L1: a scenario may set `__recurringPayload` (the list the income form offers); the query params are kept in fake.calls.
export function useRecurringTransactions(params?: unknown) {
  const g40 = globalThis as any;
  return useQuery({
    queryKey: ['stub-recurring', params],
    queryFn: async () => { g40.__fake.calls.push({ kind: 'recurring-list', params }); return JSON.parse(JSON.stringify(g40.__recurringPayload ?? [])); },
    enabled: g40.__recurringPayload !== undefined,
  });
}
const useIdleMutation = () => useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
// P37 L3: the creation records the body; the scenario reads it
export const useCreateRecurringTransaction = () => useMutation({
  mutationFn: async (vars: any) => { (globalThis as any).__fake.calls.push({ kind: 'create-recurring', payload: vars }); return { id: 'rec-1' }; },
});
export const useUpdateRecurringTransaction = useIdleMutation;
export const useDeleteRecurringTransaction = useIdleMutation;
export const useExecuteRecurringTransaction = useIdleMutation;

// P34 L3: the actions on one occurrence. The scenario reads the calls and sets `__fake.candidates` / `__fake.failNext`.
const g34 = globalThis as any;
export function useOccurrenceCandidates(recurringId: string | null) {
  return useQuery({
    queryKey: ['stub-occurrence-candidates', recurringId],
    enabled: !!recurringId,
    staleTime: 0,
    queryFn: async () => {
      g34.__fake.calls.push({ kind: 'occurrence-candidates', recurringId });
      return JSON.parse(JSON.stringify(g34.__fake.candidates ?? { dueDate: '2026-12-08', candidates: [] }));
    },
  });
}
const recordMutation = (kind: string, answer: (vars: any) => unknown) =>
  () => useMutation({
    mutationFn: async (vars: any) => {
      g34.__fake.calls.push({ kind, payload: vars });
      // P49 11: `failNext` is a sentence (a plain Error) or the error itself (an ApiError of the real toApiError)
      if (g34.__fake.failNext) { const failure = g34.__fake.failNext; g34.__fake.failNext = undefined; throw typeof failure === 'string' ? new Error(failure) : failure; }
      return answer(vars);
    },
  });
export const useLinkOccurrenceTransaction = recordMutation('link-occurrence', () => ({ transaction: { id: 't1' }, nextRunAt: '2027-01-08' }));
export const useSkipOccurrence = recordMutation('skip-occurrence', () => ({ skippedDate: '2026-12-08', nextRunAt: '2027-01-08' }));
export const useUnlinkOccurrence = recordMutation('unlink-occurrence', (vars: any) => ({ transactionId: vars.transactionId, reverted: true }));
export const useUndoSkip = recordMutation('undo-skip', (vars: any) => ({ restoredDate: vars.dueDate, nextRunAt: vars.dueDate }));
export const usePayNextOccurrence = recordMutation('pay-next', () => ({ transaction: { id: 't2' }, nextRunAt: '2027-01-08' }));
