import { useSyncExternalStore } from 'react';
import { staleTracker } from '../lib/queryClient';

/** True while the screens show the saved copy and the API has not answered yet (utils/offlineCache.ts). */
export function useStaleData(): boolean {
  return useSyncExternalStore(staleTracker.subscribe, staleTracker.isStale);
}
