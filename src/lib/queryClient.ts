import { QueryClient, onlineManager } from '@tanstack/react-query';
import { createGuardedMutationCache, createStaleTracker, staleAwareRetry, syncOnlineManager } from '../utils/offlineCache';
import { onApiAnswer } from '../utils/apiAnswer';

/**
 * Whether the screens show the last saved data while the API has not answered (see components/OfflineCache.tsx).
 * Ends on the first answer of the backend (utils/api.ts -> utils/apiAnswer.ts).
 */
export const staleTracker = createStaleTracker();
onApiAnswer(() => staleTracker.apiAnswered());
if (typeof navigator !== 'undefined') syncOnlineManager(onlineManager, navigator);

/**
 * Create and configure QueryClient instance.
 * While the screens show the saved copy: a query that fails because the API is waking up tries again instead of
 * turning into an error, and writes are refused (utils/offlineCache.ts).
 */
export const queryClient = new QueryClient({
  mutationCache: createGuardedMutationCache(staleTracker),
  defaultOptions: {
    queries: {
      retry: staleAwareRetry(staleTracker),
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
    mutations: {
      retry: 0,
    },
  },
});
