import { useQuery } from '@tanstack/react-query';
// P35 L1: stand-in for hooks/api/useHouseholds for the real useDefaultHousehold: the user's list is `globalThis.__householdsList`,
// answered after `globalThis.__householdsDelayMs` (the list arrives later than the stored household, as on a cold start).
export function useHouseholds() {
  return useQuery({
    queryKey: ['households'],
    queryFn: async () => {
      const g = globalThis as any;
      await new Promise((r) => setTimeout(r, g.__householdsDelayMs ?? 0));
      return JSON.parse(JSON.stringify(g.__householdsList ?? []));
    },
  });
}
