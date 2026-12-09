import { useAppTx } from '../utils/appTexts';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { queryClient, staleTracker } from '../lib/queryClient';
import { loadHouseholdFromLocalStorage } from '../utils/householdStorage';
import { offlineNoticeText, restoreSnapshot, startPersisting, type CacheScope } from '../utils/offlineCache';
import { cardPrefetchPlan, openingInvoicePrefetch, type CardPrefetch, type PrefetchCard } from '../utils/offlinePrefetch';
import type { InvoiceMemoInput } from '../utils/cardsMobile';
import { useTransactions } from '../context/TransactionsContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToday } from '../hooks/useToday';
import { useStaleData } from '../hooks/useStaleData';
import { creditCardInvoiceQueryOptions } from '../hooks/api/useTransactions';
import { cardCommitmentQueryOptions } from '../hooks/api/useCardCommitment';

const BUSTER = import.meta.env.VITE_APP_VERSION || 'dev';
/** While the API has not answered, the failed queries on display ask it again this often. */
const RETRY_EVERY_MS = 15_000;

function currentScope(userId: string | undefined): CacheScope | null {
  const householdId = loadHouseholdFromLocalStorage()?.id;
  return userId && householdId ? { userId, householdId } : null;
}

/**
 * Puts the last saved data of this user and household back before the screens below render (so a cold start of the
 * API shows them instead of blank screens), keeps saving the cache while the session lasts, and asks the API again
 * every few seconds while it has not answered. Mounted only inside the private routes.
 */
export function OfflineCacheBoundary({ children }: { children: ReactNode }) {
  const { currentUser } = useAuth();
  const userId = currentUser?.uid;

  // In render, before the children mount and fetch: same idea as react-query's HydrationBoundary.
  useState(() => {
    if (restoreSnapshot(queryClient, localStorage, currentScope(userId), { now: Date.now(), buster: BUSTER })) {
      staleTracker.markRestored();
    }
    return null;
  });

  useEffect(() => {
    if (!userId) return undefined;
    return startPersisting(queryClient, localStorage, () => currentScope(userId), { buster: BUSTER });
  }, [userId]);

  const stale = useStaleData();
  useEffect(() => {
    if (!stale) return undefined;
    const id = setInterval(() => {
      // Queries with a retry of their own may have given up: ask again, without cutting the ones still trying.
      void queryClient.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' }, { cancelRefetch: false });
    }, RETRY_EVERY_MS);
    return () => clearInterval(id);
  }, [stale]);

  return <>{children}</>;
}

export { useStaleData };

/** Discreet line on top of the page while the data on screen is the saved copy. */
export function StaleDataNotice() {
  useAppTx(); // follows the language: offlineNoticeText() reads the one in effect
  const stale = useStaleData();
  if (!stale) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-rc-line bg-amber-50 px-4 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{offlineNoticeText()}</span>
    </div>
  );
}

function optionsFor(item: CardPrefetch, householdId: string) {
  return item.kind === 'invoice'
    ? creditCardInvoiceQueryOptions({ accountId: item.accountId, month: item.month, householdId, limit: item.limit })
    : cardCommitmentQueryOptions({ accountId: item.accountId, householdId, months: item.months });
}

/**
 * Fetches the Cartões invoices in the background (utils/offlinePrefetch.ts), so they are saved for the next cold start
 * even when only the Início was opened. Not while the screens show the saved copy; data still fresh is not fetched again.
 * Mounted inside TransactionsProvider (it reads the accounts from there).
 */
export function OfflineCardPrefetch() {
  const { accounts } = useTransactions();
  const { householdId } = useDefaultHousehold();
  const today = useToday();
  const stale = useStaleData();
  const cards = useMemo(
    () => (accounts ?? []).map((a) => ({ id: a.id, type: String(a.type), closingDay: a.closingDay, dueDay: a.dueDay })),
    [accounts],
  );
  const cardsKey = JSON.stringify(cards.filter((c) => c.type === 'CREDIT'));

  useEffect(() => {
    if (stale || !householdId) return;
    const cardsNow: PrefetchCard[] = JSON.parse(cardsKey);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fetchItem = (item: CardPrefetch) => queryClient.prefetchQuery(optionsFor(item, householdId) as any);
    void Promise.all(cardPrefetchPlan(cardsNow, today).map(fetchItem)).then(() => {
      // The screen may open an older invoice still owed: fetch that one too, read from the peeks just fetched.
      for (const card of cardsNow) {
        const peek = (month: string) =>
          (queryClient.getQueryData(optionsFor({ kind: 'invoice', accountId: card.id ?? '', month, limit: 1 }, householdId).queryKey) as
            { data?: InvoiceMemoInput } | null | undefined)?.data;
        const extra = openingInvoicePrefetch(card, today, peek);
        if (extra) void fetchItem(extra);
      }
    });
  }, [stale, householdId, cardsKey, today]);

  return null;
}
