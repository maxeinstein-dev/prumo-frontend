import { useMutation, useQuery } from '@tanstack/react-query';
// P49 ticket 19: stand-in for hooks/api/useHouseholds for the real HouseholdMembersModal. The lists come from
// `globalThis.__householdMembers`, `__householdInvites` and `__householdsList`; every action fails with what
// `globalThis.__householdRefusal()` builds (the real ApiError of utils/apiError.ts), as the API client would throw it.
const g = globalThis as any;
const list = (key: string, name: string) => () =>
  useQuery({ queryKey: [key], queryFn: async () => JSON.parse(JSON.stringify(g[name] ?? [])) });
const action = () => () =>
  useMutation({
    mutationFn: async (_vars: unknown) => {
      (g.__householdCalls ??= []).push(_vars);
      if (g.__householdRefusal) throw g.__householdRefusal();
    },
  });
export const useHouseholds = list('households', '__householdsList');
export const useHouseholdMembers = (_householdId: string) => list('members', '__householdMembers')();
export const useHouseholdInvites = (_householdId: string) => list('invites', '__householdInvites')();
export const useRemoveMember = action();
export const useUpdateMemberRole = action();
export const useCancelInvite = action();
export const useUpdatePersonalAccountAccess = action();
export const useUpdateSharedAccountIds = action();
export const useDeleteHousehold = action();
export const useLeaveHousehold = action();
export const useCreateHousehold = action();
