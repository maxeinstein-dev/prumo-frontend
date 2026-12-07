import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import type { AssetClass, EvolutionData, PortfolioData } from '../../utils/portfolio';

// P29: the portfolio of a person (GET /investments/portfolio) and its evolution (GET /investments/portfolio/evolution).
// Read only; every number comes calculated. The keys live under ['investments'] so any write on a position refreshes them.

export interface PortfolioScope {
  householdId?: string;
  /** A member's user id, or 'all'. Left out: who is looking. */
  owner?: string;
  accountId?: string;
}

const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

export function usePortfolio(scope: PortfolioScope, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'portfolio', scope.householdId ?? null, scope.owner ?? null, scope.accountId ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<PortfolioData>('/investments/portfolio', clean({ householdId: scope.householdId, owner: scope.owner, accountId: scope.accountId }));
      if (!response.data) throw new Error('Empty portfolio response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

export function usePortfolioEvolution(scope: PortfolioScope & { assetClass?: AssetClass; period: string }, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'portfolio-evolution', scope.householdId ?? null, scope.owner ?? null, scope.accountId ?? null, scope.assetClass ?? null, scope.period],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<EvolutionData>(
        '/investments/portfolio/evolution',
        clean({ householdId: scope.householdId, owner: scope.owner, accountId: scope.accountId, class: scope.assetClass, period: scope.period }),
      );
      if (!response.data) throw new Error('Empty evolution response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}
