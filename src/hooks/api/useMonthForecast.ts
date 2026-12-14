import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import type { MonthForecastResponse } from '../../utils/monthForecast';

export interface MonthForecastParams {
  householdId?: string;
  /** 'YYYY-MM' of the first month. */
  from: string;
  /** 1 to 12. */
  months: number;
}

/**
 * Month by month, what is expected to come in and go out of the cash accounts (GET /dashboard/month-forecast, built on
 * the same events as the cash flow). Read-only; the dashboard key is shared so a change to the balances refreshes it.
 */
export function useMonthForecast(params: MonthForecastParams) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['dashboard', 'month-forecast', params.householdId ?? null, params.from, params.months],
    enabled: !!currentUser && !!params.householdId,
    queryFn: async (): Promise<MonthForecastResponse> => {
      const response = await apiClient.get<MonthForecastResponse>('/dashboard/month-forecast', {
        householdId: params.householdId,
        from: params.from,
        months: params.months,
      });
      if (!response.data) throw new Error('Empty month forecast response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}
