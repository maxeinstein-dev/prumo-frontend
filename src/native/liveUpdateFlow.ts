import {
  BUILTIN_VERSION,
  LIVE_UPDATE_SITE,
  MANIFEST_PATH,
  decideUpdate,
  formatScreenDate,
  nativeVersionCode,
  parseManifest,
  shouldAnnounce,
  shouldCheck,
} from '../utils/liveUpdate';

/**
 * The flow of the over-the-air update (P42 L1), with the plugin, the network, the clock and the storage passed in so it
 * runs under tsx (tests/t94_live_update_flow.mts). native/liveUpdate.ts wires the real ones. Nothing here throws to the
 * caller: a failed check leaves the screen in use as it is.
 */

export interface BundleLike {
  id: string;
  version: string;
  status: string;
}

/** The part of @capgo/capacitor-updater this flow uses (manual mode: autoUpdate false, no Capgo server). */
export interface UpdaterLike {
  current(): Promise<{ bundle: BundleLike; native: string }>;
  getNextBundle(): Promise<BundleLike | null>;
  list(): Promise<{ bundles: BundleLike[] }>;
  download(options: { url: string; version: string; checksum: string }): Promise<BundleLike>;
  next(options: { id: string }): Promise<unknown>;
  set(options: { id: string }): Promise<unknown>;
  reset(): Promise<unknown>;
  notifyAppReady(): Promise<unknown>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LiveUpdateDeps {
  updater: UpdaterLike;
  fetchFn: (url: string, init: { cache: 'no-store'; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  now: () => number;
  storage: StorageLike;
  /** The commit this screen was built from; empty when the build did not say. */
  currentCommit: string;
  site?: string;
  /** Aborts the manifest request after this long (default 10 s). */
  timeoutMs?: number;
}

export type CheckResult =
  | { kind: 'up-to-date' }
  | { kind: 'downloaded'; version: string }
  | { kind: 'disabled' }
  | { kind: 'needs-apk'; minNative: number }
  | { kind: 'reset' }
  | { kind: 'offline' }
  | { kind: 'error' }
  | { kind: 'throttled' };

export interface LiveUpdateState {
  /** versionName of the installed APK. */
  apkVersion: string;
  apkCode: number;
  /** "builtin" while the screen in use is the one embedded in the APK. */
  screenVersion: string;
  screenDate: string | null;
  builtin: boolean;
  /** An update was held back because it needs a newer APK. */
  needsApk: boolean;
}

const SEEN_KEY = 'prumo.liveUpdate.seenVersion';
const NEEDS_APK_KEY = 'prumo.liveUpdate.needsApk';

export function createLiveUpdate(deps: LiveUpdateDeps) {
  const { updater, fetchFn, now, storage, currentCommit } = deps;
  const site = deps.site ?? LIVE_UPDATE_SITE;
  let lastCheckAt: number | null = null;
  let announce = false;
  let readySent = false;
  let checking: Promise<CheckResult> | null = null;

  async function currentInfo(): Promise<{ version: string; id: string; native: string }> {
    const { bundle, native } = await updater.current();
    const builtin = !bundle || bundle.id === BUILTIN_VERSION || bundle.version === BUILTIN_VERSION;
    return { version: builtin ? BUILTIN_VERSION : bundle.version, id: bundle?.id ?? BUILTIN_VERSION, native };
  }

  async function fetchManifest(): Promise<unknown> {
    const controller = typeof AbortController === 'undefined' ? null : new AbortController();
    const timer = controller ? setTimeout(() => controller.abort(), deps.timeoutMs ?? 10_000) : null;
    try {
      const response = await fetchFn(`${site}${MANIFEST_PATH}`, { cache: 'no-store', ...(controller ? { signal: controller.signal } : {}) });
      if (!response.ok) throw new Error(`manifest ${response.status}`);
      return await response.json();
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function runCheck(): Promise<CheckResult> {
    let rawManifest: unknown;
    try {
      rawManifest = await fetchManifest();
    } catch (error) {
      // fetch rejects with a TypeError when there is no network; an HTTP error answer is an Error from above.
      return error instanceof TypeError || (error as { name?: string })?.name === 'AbortError' ? { kind: 'offline' } : { kind: 'error' };
    }
    const manifest = parseManifest(rawManifest, site);
    if (!manifest) return { kind: 'error' };
    try {
      const info = await currentInfo();
      const decision = decideUpdate({ manifest, currentCommit, currentVersion: info.version, nativeVersionCode: nativeVersionCode(info.native) });
      if (decision.action === 'needs-apk') {
        storage.setItem(NEEDS_APK_KEY, String(decision.minNative));
        return { kind: 'needs-apk', minNative: decision.minNative };
      }
      storage.removeItem(NEEDS_APK_KEY);
      if (decision.action === 'reset') {
        if (info.version !== BUILTIN_VERSION) {
          await updater.reset();
          return { kind: 'reset' };
        }
        return { kind: 'up-to-date' };
      }
      if (decision.action === 'none') return decision.reason === 'disabled' ? { kind: 'disabled' } : { kind: 'up-to-date' };
      // Same version already downloaded (a check that stopped before next): just mark it for the next opening.
      const { bundles } = await updater.list();
      const have = bundles.find((b) => b.version === manifest.version && b.id !== info.id && (b.status === 'success' || b.status === 'pending'));
      if (have) {
        await updater.next({ id: have.id });
        return { kind: 'downloaded', version: manifest.version };
      }
      const bundle = await updater.download({ url: manifest.url, version: manifest.version, checksum: manifest.checksum });
      await updater.next({ id: bundle.id });
      return { kind: 'downloaded', version: manifest.version };
    } catch {
      return { kind: 'error' };
    }
  }

  async function check(options: { force?: boolean } = {}): Promise<CheckResult> {
    if (checking) return checking;
    if (!shouldCheck(lastCheckAt, now(), options.force === true)) return { kind: 'throttled' };
    lastCheckAt = now();
    checking = runCheck().finally(() => { checking = null; });
    return checking;
  }

  /**
   * On opening: a package downloaded and marked for "next" that was never applied (the app was closed by force before
   * it went to the background, so the plugin did not switch) is applied now, before the user touches anything. Then the
   * "Tela atualizada" notice is worked out and the check runs.
   */
  async function start(): Promise<{ applied: boolean }> {
    try {
      const pending = await updater.getNextBundle();
      if (pending && pending.status !== 'error') {
        const info = await currentInfo();
        if (pending.id !== info.id) {
          await updater.set({ id: pending.id });
          return { applied: true };
        }
      }
    } catch {
      // The plugin could not say: carry on with the screen in use.
    }
    try {
      const info = await currentInfo();
      const seen = storage.getItem(SEEN_KEY);
      if (shouldAnnounce(seen, info.version)) announce = true;
      if (seen !== info.version) storage.setItem(SEEN_KEY, info.version);
    } catch {
      // No plugin answer: no notice.
    }
    await check();
    return { applied: false };
  }

  async function getState(): Promise<LiveUpdateState> {
    const info = await currentInfo();
    return {
      apkVersion: info.native,
      apkCode: nativeVersionCode(info.native),
      screenVersion: info.version,
      screenDate: formatScreenDate(info.version),
      builtin: info.version === BUILTIN_VERSION,
      needsApk: storage.getItem(NEEDS_APK_KEY) !== null,
    };
  }

  /** True once after the switch ("Tela atualizada"). */
  function takeAnnouncement(): boolean {
    const was = announce;
    announce = false;
    return was;
  }

  /** The user's way out: back to the screen embedded in the APK (the plugin reloads the app). */
  async function resetToBuiltin(): Promise<void> {
    storage.setItem(SEEN_KEY, BUILTIN_VERSION);
    await updater.reset();
  }

  /** Tells the plugin the screen is healthy; without it the plugin goes back to the previous screen after 30 s. */
  async function markReady(): Promise<void> {
    if (readySent) return;
    readySent = true;
    try {
      await updater.notifyAppReady();
    } catch {
      readySent = false;
    }
  }

  return { start, check, getState, takeAnnouncement, resetToBuiltin, markReady };
}

export type LiveUpdate = ReturnType<typeof createLiveUpdate>;
