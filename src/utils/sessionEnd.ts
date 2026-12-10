import { clearSessionStorage, type KeyedStorage } from './sessionKeys';

export interface EndSessionDeps {
  storage: KeyedStorage;
  /** Empties the react-query cache and whatever is held with it. */
  clearQueryCache: () => void;
  /** Drops the HTTP caches (service worker). */
  clearHttpCaches: () => Promise<void>;
  /** The Firebase sign-out; null in local mode (there is no Firebase session). */
  firebaseSignOut: (() => Promise<void>) | null;
  /**
   * Firebase mode only: makes the Firebase session live in memory only (setPersistence(inMemoryPersistence)), so a
   * sign-out that failed to reach the storage cannot bring the session back when the page reloads.
   */
  firebaseSwitchToMemory?: () => Promise<void>;
  /** Forgets the signed-in user in memory: without it the login page sends the user back into the app. */
  forgetUser: () => void;
}

export interface EndSessionResult {
  /** True when the Firebase session could not be closed even after the retry: the screen must warn the user. */
  remoteSignOutFailed: boolean;
}

/**
 * Ends the session. Each step runs on its own: a failure in one (a cache API) never stops the others, and the
 * signed-in user is always forgotten, so "Sair" can reach the login page. A Firebase sign-out that throws is tried
 * once more after the session is moved to memory; if it still fails the result says so.
 */
export async function endSession(deps: EndSessionDeps): Promise<EndSessionResult> {
  let remoteSignOutFailed = false;
  const firebaseStep = async (): Promise<void> => {
    const signOut = deps.firebaseSignOut;
    if (!signOut) return;
    try {
      await signOut();
      return;
    } catch {
      // Second chance below.
    }
    try {
      await deps.firebaseSwitchToMemory?.();
      await signOut();
    } catch {
      remoteSignOutFailed = true;
    }
  };
  const steps: Array<() => void | Promise<void>> = [
    deps.clearQueryCache,
    () => clearSessionStorage(deps.storage),
    () => { sessionStorage.clear(); },
    deps.clearHttpCaches,
    firebaseStep,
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
  return { remoteSignOutFailed };
}
