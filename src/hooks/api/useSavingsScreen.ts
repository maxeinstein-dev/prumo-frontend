import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import type { SavingsScreenData } from '../../utils/savingsScreen';

/**
 * The Economias screen (GET /dashboard/savings, P27 L5). Read-only. The key lives under ['dashboard'], so anything that
 * changes a transaction or a budget (which invalidates it) refreshes the screen too.
 */
export function useSavingsScreen(params: { householdId?: string; month: string }) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'savings', params.householdId ?? null, params.month],
    enabled: !!currentUser && !!params.householdId && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month),
    queryFn: async (): Promise<SavingsScreenData> => {
      const response = await apiClient.get<SavingsScreenData>('/dashboard/savings', { householdId: params.householdId, month: params.month });
      if (!response.data) throw new Error('Empty savings response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}
