import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { isNativeApp } from './captureReader';
import { createLiveUpdate, type LiveUpdate, type UpdaterLike } from './liveUpdateFlow';

/**
 * The over-the-air screen update of the Android app (P42), wired to the real plugin, network, clock and storage. Only
 * inside the app: in the browser and the PWA getLiveUpdate() is null and nothing here runs (the plugin is not even
 * called). The rules are in utils/liveUpdate.ts and the flow in native/liveUpdateFlow.ts.
 */

let instance: LiveUpdate | null | undefined;

export function getLiveUpdate(): LiveUpdate | null {
  if (instance !== undefined) return instance;
  if (!isNativeApp()) {
    instance = null;
    return instance;
  }
  instance = createLiveUpdate({
    updater: CapacitorUpdater as unknown as UpdaterLike,
    fetchFn: (url, init) => fetch(url, init),
    now: () => Date.now(),
    storage: window.localStorage,
    // Set by the app build (scripts/android-sync.mjs); empty when it is not, which makes every manifest look new.
    currentCommit: import.meta.env.VITE_APP_COMMIT ?? '',
    // Set by scripts/android-sync.mjs: the embedded screen has no version, so it is compared by its build time.
    builtinBuiltAt: import.meta.env.VITE_APP_BUILT_AT ?? '',
  });
  return instance;
}
