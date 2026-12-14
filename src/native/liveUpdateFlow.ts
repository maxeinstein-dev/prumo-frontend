import {
  BUILTIN_VERSION,
  LIVE_UPDATE_SITE,
  MANIFEST_PATH,
  addSkipped,
  buildStampOf,
  decideUpdate,
  displayVersion,
  formatScreenDate,
  isSkipped,
  nativeVersionCode,
  parseManifest,
  parseSkipList,
  shouldAnnounce,
  shouldCheck,
  type SkipList,
} from '../utils/liveUpdate';

/**
 * The flow of the over-the-air update (P42 L1), with the plugin, the network, the clock and the storage passed in so it
 * runs under tsx (tests/t100_live_update_flow.mts). native/liveUpdate.ts wires the real ones. Nothing here throws to the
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
  /** `raw: true` reads the plugin's registry, which still holds packages whose folder was deleted (status "deleted"). */
  list(options?: { raw?: boolean }): Promise<{ bundles: BundleLike[] }>;
  download(options: { url: string; version: string; checksum: string }): Promise<BundleLike>;
  next(options: { id: string }): Promise<unknown>;
  set(options: { id: string }): Promise<unknown>;
  reset(): Promise<unknown>;
  /** Refuses the package that is "next" or in use. */
  delete(options: { id: string }): Promise<unknown>;
  /** Needs `allowManualBundleError: true` in capacitor.config.ts. */
  setBundleError(options: { id: string }): Promise<unknown>;
  /** The package the plugin rolled back because it never called notifyAppReady (it answers once, then forgets). */
  getFailedUpdate(): Promise<{ bundle: BundleLike } | null>;
  addListener?(eventName: 'updateFailed', listener: (event: { bundle: BundleLike }) => void): Promise<unknown>;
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
  /** Build time of the screen embedded in the APK (ISO date or "AAAAMMDDHHmmss"); empty when the build did not say. */
  builtinBuiltAt?: string;
  /** How long the opening waits for the manifest before applying a pending package (default 2.5 s). */
  peekTimeoutMs?: number;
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
  /** The version as the user reads it ("0.6.0"); empty on the screen embedded in the APK. */
  screenRelease: string;
  screenDate: string | null;
  builtin: boolean;
  /** An update was held back because it needs a newer APK. */
  needsApk: boolean;
}

const SEEN_KEY = 'prumo.liveUpdate.seenVersion';
const NEEDS_APK_KEY = 'prumo.liveUpdate.needsApk';
const SKIP_KEY = 'prumo.liveUpdate.skip';
/** version -> commit of the packages this app downloaded (the plugin only reports the version of a failed one). */
const DOWNLOADS_KEY = 'prumo.liveUpdate.downloads';
const DOWNLOADS_LIMIT = 10;

export function createLiveUpdate(deps: LiveUpdateDeps) {
  const { updater, fetchFn, now, storage, currentCommit } = deps;
  const site = deps.site ?? LIVE_UPDATE_SITE;
  const builtinStamp = buildStampOf(deps.builtinBuiltAt ?? '');
  let lastCheckAt: number | null = null;
  let announce = false;
  let announceVersion = '';
  let readySent = false;
  let listening = false;
  let checking: Promise<CheckResult> | null = null;

  async function currentInfo(): Promise<{ version: string; id: string; native: string; status: string }> {
    const { bundle, native } = await updater.current();
    const builtin = !bundle || bundle.id === BUILTIN_VERSION || bundle.version === BUILTIN_VERSION;
    return { version: builtin ? BUILTIN_VERSION : bundle.version, id: bundle?.id ?? BUILTIN_VERSION, native, status: bundle?.status ?? 'success' };
  }

  async function fetchManifest(timeoutMs: number = deps.timeoutMs ?? 10_000): Promise<unknown> {
    const controller = typeof AbortController === 'undefined' ? null : new AbortController();
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetchFn(`${site}${MANIFEST_PATH}`, { cache: 'no-store', ...(controller ? { signal: controller.signal } : {}) });
      if (!response.ok) throw new Error(`manifest ${response.status}`);
      return await response.json();
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function readSkipped(): SkipList {
    return parseSkipList(storage.getItem(SKIP_KEY));
  }

  function skip(entry: { commit?: string; version?: string }): void {
    storage.setItem(SKIP_KEY, JSON.stringify(addSkipped(readSkipped(), entry)));
  }

  function readDownloads(): Array<{ version: string; commit: string }> {
    try {
      const parsed = JSON.parse(storage.getItem(DOWNLOADS_KEY) ?? '[]') as unknown;
      return Array.isArray(parsed) ? parsed.filter((d): d is { version: string; commit: string } => typeof d?.version === 'string' && typeof d?.commit === 'string') : [];
    } catch {
      return [];
    }
  }

  function rememberDownload(version: string, commit: string): void {
    const kept = readDownloads().filter((d) => d.version !== version);
    storage.setItem(DOWNLOADS_KEY, JSON.stringify([...kept, { version, commit }].slice(-DOWNLOADS_LIMIT)));
  }

  /** A package that failed: skip its version and the commit it was built from (a new deploy of the same commit too). */
  function skipFailed(version: string): void {
    if (!version || version === BUILTIN_VERSION) return;
    const commit = readDownloads().find((d) => d.version === version)?.commit;
    skip({ version, commit });
  }

  /** What the plugin reported as rolled back (no notifyAppReady in time), asked once and listened for. */
  async function collectFailures(): Promise<void> {
    try {
      const failed = await updater.getFailedUpdate();
      if (failed?.bundle?.version) skipFailed(failed.bundle.version);
    } catch {
      // The plugin could not say; the registry check in runCheck catches the same package by its status.
    }
    if (listening || !updater.addListener) return;
    listening = true;
    try {
      await updater.addListener('updateFailed', (event) => skipFailed(event?.bundle?.version ?? ''));
    } catch {
      listening = false;
    }
  }

  /**
   * Emergency switch (disabled / rollback): the package already downloaded and waiting for the next opening must not be
   * applied. The plugin refuses to delete the "next" package, so it is marked as an error first (it then never
   * installs) and then deleted.
   */
  async function cancelPending(currentId: string): Promise<void> {
    try {
      const pending = await updater.getNextBundle();
      if (!pending || pending.id === currentId) return;
      await updater.setBundleError({ id: pending.id });
      await updater.delete({ id: pending.id });
    } catch {
      // The plugin refused: the pending package stays marked as an error, which the plugin never installs.
    }
  }

  /**
   * Packages downloaded and replaced before the swap stay in files/versions. Once the screen in use is confirmed (or is
   * the embedded one), everything that is neither in use, nor the pending one, nor the embedded one is deleted.
   */
  async function cleanOrphans(currentId: string, confirmed: boolean): Promise<void> {
    if (!confirmed) return;
    try {
      const pending = await updater.getNextBundle();
      const { bundles } = await updater.list();
      for (const b of bundles) {
        if (b.id === currentId || b.id === BUILTIN_VERSION || b.version === BUILTIN_VERSION || b.id === pending?.id) continue;
        if (!['success', 'pending', 'error'].includes(b.status)) continue;
        try {
          await updater.delete({ id: b.id });
        } catch {
          // Still held by the plugin: the next check tries again.
        }
      }
    } catch {
      // No list: nothing to clean this time.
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
      const confirmed = info.id === BUILTIN_VERSION || info.status === 'success';
      const decision = decideUpdate({
        manifest,
        currentCommit,
        currentVersion: info.version,
        nativeVersionCode: nativeVersionCode(info.native),
        skipped: readSkipped(),
        builtinStamp,
      });
      if (decision.action === 'needs-apk') {
        storage.setItem(NEEDS_APK_KEY, String(decision.minNative));
        return { kind: 'needs-apk', minNative: decision.minNative };
      }
      storage.removeItem(NEEDS_APK_KEY);
      if (decision.action === 'reset') {
        await cancelPending(info.id);
        if (info.version !== BUILTIN_VERSION) {
          await updater.reset();
          return { kind: 'reset' };
        }
        return { kind: 'up-to-date' };
      }
      if (decision.action === 'none') {
        if (decision.reason === 'disabled') {
          await cancelPending(info.id);
          return { kind: 'disabled' };
        }
        await cleanOrphans(info.id, confirmed);
        return { kind: 'up-to-date' };
      }
      // The registry (raw) still holds a package the plugin rolled back and deleted ("deleted"/"deleting"; not "error", which
      // the plugin also writes for a download that failed on network, checksum or disk and that download() must redo): download()
      // would delete that entry and fetch the same version again, so a failed package is skipped here too.
      const { bundles } = await updater.list({ raw: true });
      if (bundles.some((b) => b.version === manifest.build && ['deleted', 'deleting'].includes(b.status))) {
        skip({ version: manifest.build, commit: manifest.commit });
        return { kind: 'up-to-date' };
      }
      // Same version already downloaded (a check that stopped before next): just mark it for the next opening.
      const have = bundles.find((b) => b.version === manifest.build && b.id !== info.id && (b.status === 'success' || b.status === 'pending'));
      if (have) {
        rememberDownload(manifest.build, manifest.commit);
        await updater.next({ id: have.id });
        return { kind: 'downloaded', version: manifest.build };
      }
      const bundle = await updater.download({ url: manifest.url, version: manifest.build, checksum: manifest.checksum });
      rememberDownload(manifest.build, manifest.commit);
      await updater.next({ id: bundle.id });
      await cleanOrphans(info.id, confirmed);
      return { kind: 'downloaded', version: manifest.build };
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

  /** A quick look at the manifest before applying a pending package: true when it holds the emergency switch. */
  async function emergencyActive(): Promise<boolean> {
    try {
      const manifest = parseManifest(await fetchManifest(deps.peekTimeoutMs ?? 2500), site);
      return !!manifest && (manifest.disabled || manifest.rollback === 'builtin');
    } catch {
      // No network (or no answer in time): applying is what the offline opening needs.
      return false;
    }
  }

  /**
   * On opening, first what the plugin reports as failed (so a screen it rolled back is never downloaded again). Then a
   * package downloaded and marked for "next" that was never applied (the app was closed by force before it went to the
   * background, so the plugin did not switch) is applied before the user touches anything. Only when its status is
   * "pending", its version was not skipped and a quick look at the manifest does not hold the emergency switch (no
   * answer, such as offline, applies it). Then the "Tela atualizada" notice is worked out and the check runs.
   */
  async function start(): Promise<{ applied: boolean }> {
    await collectFailures();
    try {
      const pending = await updater.getNextBundle();
      if (pending && pending.status === 'pending') {
        const info = await currentInfo();
        if (pending.id !== info.id) {
          if (isSkipped(readSkipped(), { version: pending.version })) {
            await cancelPending(info.id);
          } else if (!(await emergencyActive())) {
            await updater.set({ id: pending.id });
            return { applied: true };
          }
        }
      }
    } catch {
      // The plugin could not say: carry on with the screen in use.
    }
    try {
      const info = await currentInfo();
      const seen = storage.getItem(SEEN_KEY);
      if (shouldAnnounce(seen, info.version)) {
        // The seen version is written only when the notice is taken (shown), not here.
        announce = true;
        announceVersion = info.version;
      } else if (seen !== info.version) storage.setItem(SEEN_KEY, info.version);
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
      screenRelease: displayVersion(info.version),
      screenDate: formatScreenDate(info.version),
      builtin: info.version === BUILTIN_VERSION,
      needsApk: storage.getItem(NEEDS_APK_KEY) !== null,
    };
  }

  /** True once after the switch ("Tela atualizada"); records the version as seen only now, when the caller shows it. */
  function takeAnnouncement(): boolean {
    const was = announce;
    announce = false;
    if (was && announceVersion) storage.setItem(SEEN_KEY, announceVersion);
    return was;
  }

  /**
   * The user's way out: back to the screen embedded in the APK (the plugin reloads the app). What was in use is written
   * down first, or the next check would find that package (status success) and switch to it again.
   */
  async function resetToBuiltin(): Promise<void> {
    try {
      const info = await currentInfo();
      if (info.version !== BUILTIN_VERSION) skip({ version: info.version, commit: currentCommit });
    } catch {
      // The plugin could not say what is in use: the reset still goes ahead.
    }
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
