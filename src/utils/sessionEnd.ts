import { clearSessionStorage, type KeyedStorage } from './sessionKeys';

export interface EndSessionDeps {
  storage: KeyedStorage;
  /** Empties the react-query cache and whatever is held with it. */
  clearQueryCache: () => void;
  /** Drops the HTTP caches (service worker). */
  clearHttpCaches: () => Promise<void>;
  /** The Firebase sign-out; null in local mode (there is no Firebase session). */
  firebaseSignOut: (() => Promise<void>) | null;
  /** Forgets the signed-in user in memory: without it the login page sends the user back into the app. */
  forgetUser: () => void;
}

/**
 * Ends the session. Each step runs on its own: a failure in one (the Firebase call, a cache API) never stops the
 * others, and the signed-in user is always forgotten, so "Sair" can reach the login page.
 */
export async function endSession(deps: EndSessionDeps): Promise<void> {
  const steps: Array<() => void | Promise<void>> = [
    deps.clearQueryCache,
    () => clearSessionStorage(deps.storage),
    () => { sessionStorage.clear(); },
    deps.clearHttpCaches,
    ...(deps.firebaseSignOut ? [deps.firebaseSignOut] : []),
    deps.clearQueryCache,
  ];
  for (const step of steps) {
    try {
      await step();
    } catch {
      // Keep going: the remaining steps matter more than this one.
    }
  }
  deps.forgetUser();
}
