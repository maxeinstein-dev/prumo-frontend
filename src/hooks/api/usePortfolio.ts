import type { AnalysisData, Premises } from '../../utils/analysis';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import { useDefaultHousehold } from '../useDefaultHousehold';
import { positionRatingKey } from '../../utils/economiasKeys';
import type { AssetClass, BenchmarksData, ContributionData, ContributionRecord, EvolutionData, IncomeData, PlanClass, PortfolioData, PositionRatingData, QuestionRule, StudyListData } from '../../utils/portfolio';
import type { IncomeSummaryData } from '../../utils/incomeSummary';
import type { IncomeCheckData, LaunchAnswer } from '../../utils/portfolioIncomeCheck';
import type { ComparisonData, OfferBody } from '../../utils/fixedIncomeCompare';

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

// P29 L13: income month by month and the map of the last 12 months (GET /investments/portfolio/income).
export function usePortfolioIncome(scope: PortfolioScope & { assetClass?: AssetClass; period: string }, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'portfolio-income', scope.householdId ?? null, scope.owner ?? null, scope.accountId ?? null, scope.assetClass ?? null, scope.period],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<IncomeData>(
        '/investments/portfolio/income',
        clean({ householdId: scope.householdId, owner: scope.owner, accountId: scope.accountId, class: scope.assetClass, period: scope.period }),
      );
      if (!response.data) throw new Error('Empty income response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

// P29 L14: the portfolio against the CDI and the IBOV (GET /investments/portfolio/benchmarks).
export function usePortfolioBenchmarks(scope: PortfolioScope, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'portfolio-benchmarks', scope.householdId ?? null, scope.owner ?? null, scope.accountId ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<BenchmarksData>('/investments/portfolio/benchmarks', clean({ householdId: scope.householdId, owner: scope.owner, accountId: scope.accountId }));
      if (!response.data) throw new Error('Empty benchmarks response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

// P29 L6: the allocation plan of a person. Saving it refreshes the portfolio (its planned shares and statuses).
export interface AllocationData {
  ownerUserId: string;
  targets: Array<{ assetClass: string; percent: number }>;
}

export function useAllocation(scope: Pick<PortfolioScope, 'householdId' | 'owner'>) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'allocation', scope.householdId ?? null, scope.owner ?? null],
    enabled: !!currentUser,
    queryFn: async () => {
      const response = await apiClient.get<AllocationData>('/investments/allocation', clean({ householdId: scope.householdId, owner: scope.owner }));
      if (!response.data) throw new Error('Empty allocation response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

export function useSaveAllocation(scope: Pick<PortfolioScope, 'householdId' | 'owner'>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { targets: Array<{ assetClass: string; percent: number }> }) => {
      const qs = new URLSearchParams(clean({ householdId: scope.householdId, owner: scope.owner }) as Record<string, string>).toString();
      const response = await apiClient.put<AllocationData>(`/investments/allocation${qs ? `?${qs}` : ''}`, body);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investments'] });
    },
  });
}

// P29 L11: income checked against Open Finance. GET asks Pluggy, which updates once a day, so the answer is kept for 12
// hours; a launch refreshes it and the portfolio (the keys under ['investments']).
const incomeCheckKey = (householdId: string | undefined) => ['investments', 'income-check', householdId ?? null];

export function usePortfolioIncomeCheck(householdId: string | undefined) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: incomeCheckKey(householdId),
    enabled: !!currentUser,
    queryFn: async () => {
      const response = await apiClient.get<IncomeCheckData>('/open-finance/investments/income', clean({ householdId }));
      return response.data ?? null;
    },
    staleTime: 12 * 60 * 60 * 1000,
    gcTime: 12 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useLaunchPortfolioIncome(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (transactionIds: string[]) => {
      const qs = householdId ? `?householdId=${encodeURIComponent(householdId)}` : '';
      const response = await apiClient.post<LaunchAnswer>(`/open-finance/investments/income/launch${qs}`, { transactionIds });
      if (!response.data) throw new Error('Empty launch response');
      return response.data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['investments'] });
    },
  });
}

/**
 * P29 L16a: how to split the month's contribution (GET /investments/allocation/contribution). Without `amountCents` the
 * server starts from the Investimentos budget of the month. While a new amount loads, the last split stays on screen.
 */
export function useContribution(scope: Pick<PortfolioScope, 'householdId' | 'owner'>, amountCents: number | undefined, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'contribution', scope.householdId ?? null, scope.owner ?? null, amountCents ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const params = clean({ householdId: scope.householdId, owner: scope.owner, amountCents: amountCents === undefined ? undefined : String(amountCents) });
      const response = await apiClient.get<ContributionData>('/investments/allocation/contribution', params);
      if (!response.data) throw new Error('Empty contribution response');
      return response.data;
    },
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
}

// P29 L16b: the user's own yes/no questions per type, the rating of an asset, and the registered contributions. Every
// write refreshes the keys under ['investments'] (the split of "Quanto comprar" depends on the ratings).
export interface RatingQuestionsData {
  ownerUserId: string;
  /** rule (L19): the question is answered from public data; absent from an older server. */
  classes: Array<{ assetClass: PlanClass; questions: Array<{ id: string; text: string; rule?: QuestionRule | null }> }>;
}

const scopeQs = (scope: Pick<PortfolioScope, 'householdId' | 'owner'>): string => {
  const qs = new URLSearchParams(clean({ householdId: scope.householdId, owner: scope.owner }) as Record<string, string>).toString();
  return qs ? `?${qs}` : '';
};

export function useRatingQuestions(scope: Pick<PortfolioScope, 'householdId' | 'owner'>, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'rating-questions', scope.householdId ?? null, scope.owner ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<RatingQuestionsData>('/investments/rating-questions', clean({ householdId: scope.householdId, owner: scope.owner }));
      if (!response.data) throw new Error('Empty questions response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

export function useSaveRatingQuestions(scope: Pick<PortfolioScope, 'householdId' | 'owner'>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { assetClass: PlanClass; questions: Array<{ id?: string; text: string; rule?: QuestionRule }> }) => {
      const response = await apiClient.put(`/investments/rating-questions${scopeQs(scope)}`, body);
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

export function usePositionRating(positionId: string, owner?: string) {
  const { currentUser } = useAuth();
  const { householdId } = useDefaultHousehold();
  return useQuery({
    queryKey: positionRatingKey(positionId, owner, householdId),
    enabled: !!currentUser && !!householdId,
    queryFn: async () => {
      const response = await apiClient.get<PositionRatingData>(`/investments/positions/${positionId}/rating`, clean({ owner }));
      if (!response.data) throw new Error('Empty rating response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

/** Graham e Gordon: what an asset is and what to look at first; an older server answers 404 and the block is not drawn. */
export function usePositionAnalysis(positionId: string) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'analysis', positionId],
    enabled: !!currentUser,
    queryFn: async () => {
      const response = await apiClient.get<AnalysisData>(`/investments/positions/${positionId}/analysis`);
      if (!response.data) throw new Error('Empty analysis response');
      return response.data;
    },
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** The premises of Gordon of the person who owns the asset, the same for all their FIIs. */
export function useSavePremises(owner: string | null) {
  const { householdId } = useDefaultHousehold();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Premises) => {
      const response = await apiClient.put(`/investments/gordon-premises${scopeQs({ householdId: householdId ?? undefined, owner: owner ?? undefined })}`, body);
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

export function useSavePositionRating(positionId: string, owner?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { rating?: number | null; answers?: Array<{ questionId: string; yes: boolean | null }> }) => {
      const qs = owner ? `?owner=${encodeURIComponent(owner)}` : '';
      const response = await apiClient.put<PositionRatingData>(`/investments/positions/${positionId}/rating${qs}`, body);
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

export function useContributions(scope: Pick<PortfolioScope, 'householdId' | 'owner'>, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'contributions', scope.householdId ?? null, scope.owner ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<ContributionRecord[]>('/investments/allocation/contributions', clean({ householdId: scope.householdId, owner: scope.owner }));
      return response.data ?? [];
    },
    refetchOnWindowFocus: false,
  });
}

export function useRegisterContribution(scope: Pick<PortfolioScope, 'householdId' | 'owner'>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      date: string;
      amountCents: number;
      split: Array<{ assetClass: PlanClass; amountCents: number }>;
      purchases: Array<{ positionId: string; quantity: number | null; amountCents: number }>;
    }) => {
      const response = await apiClient.post<{ id: string; created: number; skipped: number }>(`/investments/allocation/contributions${scopeQs(scope)}`, body);
      if (!response.data) throw new Error('Empty register response');
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

// P29 L18: two or three fixed-income offers side by side (POST /investments/fixed-income/compare). Reads only.
export function useCompareOffers() {
  return useMutation({
    mutationFn: async (body: { offers: OfferBody[] }) => {
      const response = await apiClient.post<ComparisonData>('/investments/fixed-income/compare', body);
      if (!response.data) throw new Error('Empty comparison response');
      return response.data;
    },
  });
}

// P29 L20: the study list, FIIs and stocks the user typed to weigh before buying. Every write refreshes the keys under
// ['investments'] ("Quanto comprar" takes the rated ones).
export function useStudyList(scope: Pick<PortfolioScope, 'householdId' | 'owner'>, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'study', scope.householdId ?? null, scope.owner ?? null],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<StudyListData>('/investments/study', clean({ householdId: scope.householdId, owner: scope.owner }));
      if (!response.data) throw new Error('Empty study response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}

export function useAddStudyAsset(scope: Pick<PortfolioScope, 'householdId' | 'owner'>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { ticker: string; assetClass: 'REAL_ESTATE_FUND' | 'STOCK'; name?: string; accountId?: string }) => {
      const response = await apiClient.post<{ positionId: string }>(`/investments/study${scopeQs(scope)}`, body);
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

export function useRemoveStudyAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (positionId: string) => {
      await apiClient.delete(`/investments/study/${positionId}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['investments'] }),
  });
}

// Proventos e rendimentos: the income of the assets and the yield of the accounts, by month and by asset (GET /investments/income).
export function useIncomeSummary(params: { householdId?: string; from: string; months: number }, enabled = true) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['investments', 'income-summary', params.householdId ?? null, params.from, params.months],
    enabled: !!currentUser && enabled,
    queryFn: async () => {
      const response = await apiClient.get<IncomeSummaryData>('/investments/income', clean({ householdId: params.householdId, from: params.from, months: String(params.months) }));
      if (!response.data) throw new Error('Empty income summary response');
      return response.data;
    },
    refetchOnWindowFocus: false,
  });
}
