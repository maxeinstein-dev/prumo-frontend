import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import type { HomeSummaryData } from '../../utils/homeMobile';

/**
 * The Início's "Consegui economizar?" and "Para olhar" (GET /dashboard/home, P27 L2). Read-only. The key lives under
 * ['dashboard'], so anything that changes a transaction or a budget (which invalidates it) refreshes the blocks too.
 */
export function useHomeSummary(params: { householdId?: string; month: string }) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'home', params.householdId ?? null, params.month],
    enabled: !!currentUser && !!params.householdId && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month),
    queryFn: async (): Promise<HomeSummaryData> => {
      const response = await apiClient.get<HomeSummaryData>('/dashboard/home', { householdId: params.householdId, month: params.month });
      if (!response.data) throw new Error('Empty home summary response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}
