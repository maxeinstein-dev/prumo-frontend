import { applyAdjustBody, applyAdjustPath } from '../../utils/captureAdjust';
import { confirmSavingsPath } from '../../utils/captureSavings';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConfirmInvestmentBody } from '../../utils/captureInvestment';
import type { TransferBody } from '../../utils/captureTransfer';
import type { CapturePaymentBody, CapturePaymentOptions } from '../../utils/captureBillPayment';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../utils/api';
import { parseCaptureBacklog, type CaptureBacklog } from '../../utils/homeMobile';
import type { CaptureItem, CaptureStatus, ConfirmBody } from '../../utils/captureInbox';
import type { AccountRule, RulesDraft } from '../../utils/captureRules';
import { buildRulesBody } from '../../utils/captureRules';
import { buildCardRulesBody, type CardRule, type ReparseResult } from '../../utils/captureReading';
import { matchSearchKey, type MatchQuery, type PossibleMatch } from '../../utils/captureMatches';

/** Rows per page of the inbox. */
export const CAPTURE_PAGE_SIZE = 20;

interface CapturePage {
  data: CaptureItem[];
  pagination: { nextCursor: string | null; hasMore: boolean };
}

/** The answer of the confirm route: the capture and the transaction it became (new, or the one it already had). */
export interface ConfirmCaptureResult {
  capture: { id: string; status: CaptureStatus; transactionId: string };
  transaction: { id: string };
}

/** The envelope apiClient returns is the response body: { success, data, pagination? }. */
const bodyOf = <T>(response: unknown): { data?: T; pagination?: CapturePage['pagination'] } =>
  (response ?? {}) as { data?: T; pagination?: CapturePage['pagination'] };

const withHousehold = (path: string, householdId: string | undefined): string =>
  householdId ? `${path}${path.includes('?') ? '&' : '?'}householdId=${encodeURIComponent(householdId)}` : path;

/** The captures of a status, newest first, page by page (cursor). */
export function useCaptures(params: { householdId?: string; status: CaptureStatus }) {
  const { currentUser } = useAuth();
  return useInfiniteQuery({
    queryKey: ['captures', 'list', params.householdId ?? null, params.status],
    enabled: !!currentUser && !!params.householdId,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query: Record<string, unknown> = { status: params.status, limit: CAPTURE_PAGE_SIZE };
      if (params.householdId) query.householdId = params.householdId;
      if (pageParam) query.cursor = pageParam;
      const body = bodyOf<CaptureItem[]>(await apiClient.get<CaptureItem[]>('/captures', query));
      return {
        data: body.data ?? [],
        pagination: body.pagination ?? { nextCursor: null, hasMore: false },
      } satisfies CapturePage;
    },
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.nextCursor : undefined),
    refetchOnWindowFocus: false,
  });
}

interface CapturesCountAnswer {
  count: number;
  /** P50 ticket 01: only with status PENDING, and only from a server that already sends it. */
  backlog: CaptureBacklog | null;
}

/** GET /captures/count, one query for the count and the backlog: a confirm or dismiss refreshes both at once. */
function useCapturesCountQuery<T>(householdId: string | undefined, status: CaptureStatus, select: (answer: CapturesCountAnswer) => T) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['captures', 'count', householdId ?? null, status],
    enabled: !!currentUser && !!householdId,
    queryFn: async (): Promise<CapturesCountAnswer> => {
      const query: Record<string, unknown> = { status };
      if (householdId) query.householdId = householdId;
      const body = bodyOf<{ count: number; backlog?: unknown }>(await apiClient.get<{ count: number; backlog?: unknown }>('/captures/count', query));
      return { count: body.data?.count ?? 0, backlog: parseCaptureBacklog(body.data?.backlog) };
    },
    select,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

const selectCount = (answer: CapturesCountAnswer) => answer.count;
const selectBacklog = (answer: CapturesCountAnswer) => answer.backlog;

/** How many captures wait for a decision (the menu badge). Refreshed every minute while the app is open. */
export function useCapturesCount(householdId: string | undefined, status: CaptureStatus = 'PENDING') {
  return useCapturesCountQuery(householdId, status, selectCount);
}

/** P50 ticket 01: whether the Caixa is over the limit (null with an older server: no line). */
export function useCaptureBacklog(householdId: string | undefined) {
  return useCapturesCountQuery(householdId, 'PENDING', selectBacklog);
}

/** A confirm, dismiss or restore changes the lists and the balances: refresh them all. */
function invalidateCaptureChange(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['captures'] });
  void queryClient.invalidateQueries({ queryKey: ['transactions'] });
  void queryClient.invalidateQueries({ queryKey: ['accounts'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

/**
 * POST /captures/:id/confirm. The body is built by buildConfirmBody (only the keys the server takes). Repeating it
 * answers the same transaction, so a double tap cannot create two.
 */
export function useConfirmCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: ConfirmBody }) => {
      const response = await apiClient.post<ConfirmCaptureResult>(
        withHousehold(`/captures/${input.id}/confirm`, input.householdId),
        input.body,
      );
      return bodyOf<ConfirmCaptureResult>(response).data;
    },
    onSettled: (_data, _error, input) => {
      invalidateCaptureChange(queryClient);
      // P19: a split sent with the confirm changes the balances of people
      if (input.body.shares || input.body.settlement) queryClient.invalidateQueries({ queryKey: ['people'] });
    },
  });
}

/**
 * POST /captures/transfer (P16): an outflow capture and an own-income capture of the same Pix confirmed as one transfer
 * between two accounts. Idempotent on the server, so a double tap cannot create two.
 */
export function useConfirmTransferPair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { householdId?: string; body: TransferBody }) =>
      apiClient.post(withHousehold('/captures/transfer', input.householdId), input.body),
    onSettled: () => invalidateCaptureChange(queryClient),
  });
}

/**
 * GET /captures/:id/payment-options: whether the capture may be the payment of bills (card invoices, occurrences of
 * recurrences, rows already paid) and the combination whose values add up to it. Read-only.
 */
export function useCapturePaymentOptions(id: string, householdId: string | undefined, enabled: boolean) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['captures', 'payment-options', householdId ?? null, id],
    enabled: !!currentUser && !!householdId && enabled,
    queryFn: async () => {
      const query: Record<string, unknown> = householdId ? { householdId } : {};
      const response = await apiClient.get<CapturePaymentOptions>(`/captures/${id}/payment-options`, query);
      return bodyOf<CapturePaymentOptions>(response).data ?? null;
    },
    staleTime: 30_000,
  });
}

/** The answer of the payment route: the capture and every row it paid. */
export interface CapturePaymentResult {
  created: boolean;
  capture: { id: string; status: CaptureStatus; transactionId: string };
  transactionIds: string[];
}

/**
 * POST /captures/:id/confirm-payment: each chosen bill is paid (or, when the app already paid it, only linked) and the
 * capture is linked to all of them, never an expense of its own. A retry sees what was already paid.
 */
export function useConfirmCapturePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: CapturePaymentBody }) => {
      const response = await apiClient.post<CapturePaymentResult>(withHousehold(`/captures/${input.id}/confirm-payment`, input.householdId), input.body);
      return bodyOf<CapturePaymentResult>(response).data;
    },
    onSettled: () => {
      invalidateCaptureChange(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['recurring-transactions'] });
    },
  });
}

/**
 * P50 06: POST /captures/:id/apply-adjust. The item "O banco mostra diferente" is applied (the purchase becomes the
 * installments of the bank, or takes its value) or kept as it is; repeating the same action is not an error.
 */
export function useApplyCaptureAdjust() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: ReturnType<typeof applyAdjustBody> }) =>
      apiClient.post(withHousehold(applyAdjustPath(input.id), input.householdId), input.body),
    onSettled: () => invalidateCaptureChange(queryClient),
  });
}

/** POST /captures/:id/confirm-savings: money put into, or taken out of, a savings of a goal (repeating it is no error). */
export function useConfirmSavingsMove() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string }) => apiClient.post(withHousehold(confirmSavingsPath(input.id), input.householdId)),
    onSettled: () => {
      invalidateCaptureChange(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['savings-goals'] });
    },
  });
}

/** POST /captures/:id/dismiss (idempotent on DISMISSED). */
export function useDismissCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    // `balanceSettled`: only for money moved to or from a savings of a goal (SavingsDismissDialog)
    mutationFn: async (input: { id: string; householdId?: string; balanceSettled?: boolean }) =>
      apiClient.post(withHousehold(`/captures/${input.id}/dismiss`, input.householdId), input.balanceSettled ? { balanceSettled: true } : undefined),
    onSettled: () => invalidateCaptureChange(queryClient),
  });
}

/** POST /captures/:id/restore (DISMISSED back to PENDING). */
export function useRestoreCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string }) =>
      apiClient.post(withHousehold(`/captures/${input.id}/restore`, input.householdId)),
    onSettled: () => invalidateCaptureChange(queryClient),
  });
}

/** GET /captures/account-rules: every rule of the household. */
export function useCaptureAccountRules(householdId: string | undefined) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['captures', 'account-rules', householdId ?? null],
    enabled: !!currentUser && !!householdId,
    queryFn: async () => {
      const body = bodyOf<AccountRule[]>(await apiClient.get<AccountRule[]>('/captures/account-rules', { householdId }));
      return body.data ?? [];
    },
    refetchOnWindowFocus: false,
  });
}

/**
 * PUT /captures/account-rules. It replaces all the rules, so the body comes from buildRulesBody with the rules the
 * server has now (the ones the screen does not show go back unchanged).
 */
export function useSaveCaptureAccountRules(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { draft: RulesDraft; current: AccountRule[] }) => {
      const body = buildRulesBody(input.draft, input.current);
      const response = await apiClient.put<AccountRule[]>(withHousehold('/captures/account-rules', householdId), body);
      return bodyOf<AccountRule[]>(response).data ?? [];
    },
    onSuccess: (rules) => {
      // The PUT answers the household's rules as saved: show them at once, no flash of the old ones.
      queryClient.setQueryData(['captures', 'account-rules', householdId ?? null], rules);
    },
  });
}

/**
 * POST /captures/reparse (EDITOR): reads again the pending captures read by an older version of the reader. Running it
 * again without a new version answers scanned 0. The lists change, so they are refreshed.
 */
export function useReparseCaptures(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const response = await apiClient.post<ReparseResult>(withHousehold('/captures/reparse', householdId));
      return bodyOf<ReparseResult>(response).data ?? null;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['captures'] }),
  });
}

/** GET /captures/card-rules: the account of each card ending (VIEWER reads). */
export function useCaptureCardRules(householdId: string | undefined) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['captures', 'card-rules', householdId ?? null],
    enabled: !!currentUser && !!householdId,
    queryFn: async () => {
      const body = bodyOf<CardRule[]>(await apiClient.get<CardRule[]>('/captures/card-rules', { householdId }));
      return body.data ?? [];
    },
    refetchOnWindowFocus: false,
  });
}

/** PUT /captures/card-rules (EDITOR): replaces every card-ending rule; the body comes from buildCardRulesBody. */
export function useSaveCaptureCardRules(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rows: CardRule[]) => {
      const response = await apiClient.put<CardRule[]>(withHousehold('/captures/card-rules', householdId), buildCardRulesBody(rows));
      return bodyOf<CardRule[]>(response).data ?? [];
    },
    onSuccess: (rules) => {
      queryClient.setQueryData(['captures', 'card-rules', householdId ?? null], rules);
      // The suggested account of the pending captures may change with the rules.
      void queryClient.invalidateQueries({ queryKey: ['captures', 'list'] });
    },
  });
}

/** GET /captures/possible-matches: the transactions a capture may repeat (read-only; a failure is the caller's to ignore). */
export async function fetchPossibleMatches(householdId: string, query: MatchQuery): Promise<PossibleMatch[]> {
  const response = await apiClient.get<PossibleMatch[]>('/captures/possible-matches', { householdId, ...query });
  return bodyOf<PossibleMatch[]>(response).data ?? [];
}

/** P38 L1: "parece com ..." for the form being filled. Off while the question is incomplete (no account yet). */
export function usePossibleMatches(householdId: string | undefined, query: MatchQuery | null) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ['captures', 'possible-matches', householdId ?? null, matchSearchKey(query)],
    enabled: !!currentUser && !!householdId && !!query,
    queryFn: () => fetchPossibleMatches(householdId as string, query as MatchQuery),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/**
 * P38 L1, POST /captures/:id/link ("É o mesmo (ligar)"): the capture is linked to a transaction already in the books and
 * no second one is written. Repeating it answers the same pair.
 */
export function useLinkCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; transactionId: string }) => {
      const response = await apiClient.post<ConfirmCaptureResult>(withHousehold(`/captures/${input.id}/link`, input.householdId), { transactionId: input.transactionId });
      return bodyOf<ConfirmCaptureResult>(response).data;
    },
    onSettled: () => invalidateCaptureChange(queryClient),
  });
}

/** P38 L1, POST /captures/card-rules (EDITOR): remembers one card ending without sending the whole list. */
export function useRememberCardRule(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rule: CardRule) => {
      const response = await apiClient.post<CardRule[]>(withHousehold('/captures/card-rules', householdId), rule);
      return bodyOf<CardRule[]>(response).data ?? [];
    },
    onSuccess: (rules) => {
      queryClient.setQueryData(['captures', 'card-rules', householdId ?? null], rules);
      // The suggested account of the pending captures of that card changes with the rule.
      void queryClient.invalidateQueries({ queryKey: ['captures', 'list'] });
    },
  });
}

/** P21 L7: an XP draft becomes an investment movement (never a transaction). */
export function useConfirmInvestmentCapture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; householdId?: string; body: ConfirmInvestmentBody }) =>
      bodyOf<unknown>(await apiClient.post(withHousehold(`/captures/${input.id}/confirm-investment`, input.householdId), input.body)).data,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['captures'] });
      void queryClient.invalidateQueries({ queryKey: ['investments'] });
      void queryClient.invalidateQueries({ queryKey: ['savings-goals'] });
    },
  });
}

/** One notification kept "em estudo": an XP text no reader understands yet. Read only; deleted after 60 days. */
export interface StudyCapture {
  id: string;
  package: string;
  title: string | null;
  text: string;
  postedAt: string;
  createdAt: string;
  expiresAt: string;
}

/** P21 L7: GET /captures/study, newest first, page by page. */
export function useStudyCaptures(householdId: string | undefined) {
  const { currentUser } = useAuth();
  return useInfiniteQuery({
    queryKey: ['captures', 'study', householdId ?? null],
    enabled: !!currentUser && !!householdId,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const query: Record<string, unknown> = { limit: CAPTURE_PAGE_SIZE };
      if (householdId) query.householdId = householdId;
      if (pageParam) query.cursor = pageParam;
      const body = bodyOf<StudyCapture[]>(await apiClient.get<StudyCapture[]>('/captures/study', query));
      return { data: body.data ?? [], pagination: body.pagination ?? { nextCursor: null, hasMore: false } };
    },
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.nextCursor : undefined),
    refetchOnWindowFocus: false,
  });
}
