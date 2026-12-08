import { useEffect } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { queryClient } from '../lib/queryClient';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToday } from '../hooks/useToday';
import { savingsScreenQueryOptions } from '../hooks/api/useSavingsScreen';
import { monthOfDayKey } from '../utils/currentDay';
import { useStaleData } from '../hooks/useStaleData';

/**
 * Fetches the Economias read in the background, so it is in the saved copy (utils/offlineCache.ts) for the next cold
 * start even when only the Início was opened: a screen never visited had nothing saved and stayed on "Carregando…"
 * offline. Same key as the tab (utils/economiasKeys.ts). Not while the screens show the saved copy, not offline, and
 * data still fresh is not fetched again (react-query's staleTime).
 */
export default function OfflineEconomiasPrefetch() {
  const { householdId } = useDefaultHousehold();
  const today = useToday();
  const stale = useStaleData();
  const month = monthOfDayKey(today);

  useEffect(() => {
    if (stale || !householdId || !onlineManager.isOnline()) return;
    void queryClient.prefetchQuery(savingsScreenQueryOptions({ householdId, month }));
  }, [stale, householdId, month]);

  return null;
}
