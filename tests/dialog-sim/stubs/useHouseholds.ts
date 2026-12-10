import { useMutation, useQuery } from '@tanstack/react-query';
// P33 L2: stand-in for hooks/api/useHouseholds, only so the full lançamento form can be bundled. One personal household,
// no other members (the split block stays hidden).
export type HouseholdMember = { userId: string; email?: string; role?: string };
export function useHouseholds() {
  return useQuery({ queryKey: ['stub-households'], queryFn: async () => (globalThis as any).__households ?? [{ id: 'h1', name: 'Pessoal', role: 'OWNER', createdAt: '2026-01-01T00:00:00.000Z' }] });
}
export function useHouseholdMembers(_householdId: string) {
  return useQuery({ queryKey: ['stub-household-members'], queryFn: async () => ((globalThis as any).__householdMembers ?? []) as HouseholdMember[], enabled: !!(globalThis as any).__householdMembers });
}

// P36 L4: the account modal can share an account: nothing here.
export function useUpdateSharedAccountIds() {
  return useMutation({ mutationFn: async () => { throw new Error('not simulated here'); } });
}
