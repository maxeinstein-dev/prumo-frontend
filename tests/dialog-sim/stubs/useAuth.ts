import { useQuery } from '@tanstack/react-query';
// P33 L2: stand-in for hooks/api/useAuth, only so the full lançamento form can be bundled (it asks who is signed in).
export function useAuthUser() {
  return useQuery({ queryKey: ['stub-auth-user'], queryFn: async () => (globalThis as any).__authUser ?? null, enabled: false });
}
