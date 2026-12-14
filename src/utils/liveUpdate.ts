/**
 * Over-the-air screen updates of the Android app (P42, specs/atualizacao-pelo-ar.md). The pure rules: reading the
 * manifest the site publishes, comparing versions, deciding whether to download, the 10-minute interval, when to show
 * "Tela atualizada" and the gate that says the new screen is healthy (notifyAppReady). No React, no Capacitor and no
 * `import.meta`, so tests/t99_live_update_rules.mts runs it under tsx.
 */

/** The site that serves /app-update/ (Cloudflare Pages). Downloads are accepted only from this origin, over https. */
export const LIVE_UPDATE_SITE = 'https://prumo.maxsueleinstein.dev';
export const MANIFEST_PATH = '/app-update/manifest.json';
/** At most one check in this interval (opening the app and coming back from the background). */
export const CHECK_INTERVAL_MS = 10 * 60_000;
/**
 * The plugin rolls back by itself when a screen that is not yet confirmed does not call notifyAppReady in 30 s (its
 * floor for an unconfirmed package; capacitor.config.ts sets appReadyTimeout to the same 30 s). This stays below it.
 */
export const READY_GRACE_MS = 20_000;

/** What the screen in use is called when it is the one embedded in the APK. */
export const BUILTIN_VERSION = 'builtin';

export interface UpdateManifest {
  /** The version of package.json as the user reads it ("0.6.0"); an old manifest carried "0.5.0-b<stamp>" here. */
  version: string;
  /**
   * "0.6.0-b<AAAAMMDDHHmmss>" (UTC, with the seconds: two builds in the same minute must not share a zip name): the id of
   * the package the plugin downloads and reports. An old manifest has no "build": it is the version.
   */
  build: string;
  commit: string;
  builtAt: string;
  /** Absolute https URL on the site's origin; empty only for a disabled/rollback manifest. */
  url: string;
  /** SHA-256 of the zip, lowercase hex (the plugin compares it exactly). */
  checksum: string;
  /** The lowest APK versionCode this screen runs on. */
  minNative: number;
  /** Emergency switch: stop distributing. */
  disabled: boolean;
  /** "builtin": go back to the screen embedded in the APK. */
  rollback: 'builtin' | null;
}

export function normalizeChecksum(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

const VERSION_SHAPE = /^(\d+)\.(\d+)\.(\d+)(?:-b(\d{14}))?$/;

interface ParsedVersion {
  parts: [number, number, number];
  stamp: string | null;
}

function parseVersion(version: string): ParsedVersion | null {
  const m = VERSION_SHAPE.exec(version);
  if (!m) return null;
  return { parts: [Number(m[1]), Number(m[2]), Number(m[3])], stamp: m[4] ?? null };
}

/**
 * Positive when a is newer than b, negative when older, 0 when equal; null when either is not "x.y.z[-bAAAAMMDDHHmmss]".
 * A version and its own build ("0.6.0" and "0.6.0-b2026...") are the same number; the stamp only orders two builds.
 */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] - pb.parts[i];
  }
  if (pa.stamp === pb.stamp || pa.stamp === null || pb.stamp === null) return 0;
  return pa.stamp > pb.stamp ? 1 : -1;
}

/** "0.6.0" from "0.6.0-b20261214210000" or "0.6.0": the number the user reads; "" for "builtin" or anything else. */
export function displayVersion(version: string): string {
  const parts = parseVersion(version)?.parts;
  return parts ? parts.join('.') : '';
}

/**
 * "14/12/2026 16:48" from "0.6.0-b20261214194800": the build stamp is UTC, shown in the time zone of the device (no zone
 * is fixed here). Null when the version carries no build stamp.
 */
export function formatScreenDate(version: string): string | null {
  const stamp = parseVersion(version)?.stamp;
  if (!stamp) return null;
  const at = new Date(Date.UTC(Number(stamp.slice(0, 4)), Number(stamp.slice(4, 6)) - 1, Number(stamp.slice(6, 8)), Number(stamp.slice(8, 10)), Number(stamp.slice(10, 12))));
  const part = new Map(
    new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${part.get('day')}/${part.get('month')}/${part.get('year')} ${part.get('hour')}:${part.get('minute')}`;
}

/** The build stamp "AAAAMMDDHHmmss" (UTC) from an ISO date or a stamp already in that form; "" when it is neither. */
export function buildStampOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/\D/g, '');
  return digits.length >= 14 && /^\d{4}-?\d{2}-?\d{2}/.test(value) ? digits.slice(0, 14) : '';
}

/** The build stamp inside a version ("0.5.0-b20261207153012" gives "20261207153012"); "" when it has none. */
export function versionStamp(version: string): string {
  return parseVersion(version)?.stamp ?? '';
}

/**
 * The APK's versionCode from its versionName. The APK carries it as "1.0.<versionCode>" (P42 L3); a name without the
 * third number is the first APK, versionCode 1.
 */
export function nativeVersionCode(versionName: string): number {
  const m = /^\d+\.\d+\.(\d+)$/.exec((versionName ?? '').trim());
  const code = m ? Number(m[1]) : 1;
  return Number.isSafeInteger(code) && code >= 1 ? code : 1;
}

function sameOriginHttps(url: string, site: string): string | null {
  try {
    const siteUrl = new URL(site);
    const resolved = new URL(url, siteUrl);
    if (resolved.protocol !== 'https:' || resolved.origin !== siteUrl.origin) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Reads the manifest JSON. Null when it is not usable: a regular manifest needs a version, a commit, a checksum and a
 * zip on the site's own origin over https. The emergency answers (`disabled`, `rollback`) stand alone.
 */
export function parseManifest(raw: unknown, site: string = LIVE_UPDATE_SITE): UpdateManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const disabled = r.disabled === true;
  const rollback = r.rollback === 'builtin' ? 'builtin' : null;
  const version = typeof r.version === 'string' ? r.version : '';
  let build = version;
  if (r.build !== undefined) {
    // The build is the package id: a version with the same x.y.z as "version", or the manifest is refused.
    if (typeof r.build !== 'string' || displayVersion(r.build) === '' || displayVersion(r.build) !== displayVersion(version)) return null;
    build = r.build;
  }
  const commit = typeof r.commit === 'string' ? r.commit.trim() : '';
  const builtAt = typeof r.builtAt === 'string' ? r.builtAt : '';
  let minNative = 0;
  if (r.minNative !== undefined) {
    if (typeof r.minNative !== 'number' || !Number.isInteger(r.minNative) || r.minNative < 0) return null;
    minNative = r.minNative;
  }
  if (disabled || rollback) {
    return { version, build, commit, builtAt, url: '', checksum: normalizeChecksum(r.checksum), minNative, disabled, rollback };
  }
  const checksum = normalizeChecksum(r.checksum);
  const url = typeof r.url === 'string' ? sameOriginHttps(r.url, site) : null;
  if (!parseVersion(version) || !commit || !/^[0-9a-f]{64}$/.test(checksum) || !url) return null;
  return { version, build, commit, builtAt, url, checksum, minNative, disabled, rollback };
}

/**
 * Commits and versions the app must not download again: a screen the plugin rolled back (it never called
 * notifyAppReady) or that the user sent away with "Voltar para a tela original". The plugin deletes a failed package and
 * downloads the same version again on the next download() call, so without this memory a broken screen would come back
 * on every check. An entry stays until the site publishes another commit and version.
 */
export interface SkipList {
  commits: string[];
  versions: string[];
}
export const SKIP_LIMIT = 10;

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : []);

export function parseSkipList(raw: string | null): SkipList {
  if (!raw) return { commits: [], versions: [] };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return { commits: strings(parsed?.commits), versions: strings(parsed?.versions) };
  } catch {
    return { commits: [], versions: [] };
  }
}

export function addSkipped(list: SkipList, entry: { commit?: string; version?: string }): SkipList {
  const add = (items: string[], value: string | undefined) => {
    if (!value) return items;
    return [...items.filter((i) => i !== value), value].slice(-SKIP_LIMIT);
  };
  return { commits: add(list.commits, entry.commit), versions: add(list.versions, entry.version) };
}

export function isSkipped(list: SkipList | undefined, entry: { commit?: string; version?: string }): boolean {
  if (!list) return false;
  return (!!entry.commit && list.commits.includes(entry.commit)) || (!!entry.version && list.versions.includes(entry.version));
}

export type UpdateDecision =
  | { action: 'download' }
  | { action: 'reset' }
  | { action: 'needs-apk'; minNative: number }
  | { action: 'none'; reason: 'disabled' | 'same-commit' | 'older' | 'skipped' };

export interface DecideInput {
  manifest: UpdateManifest;
  /** The commit this screen was built from (build-time constant); empty when unknown. */
  currentCommit: string;
  /** Version of the screen in use ("builtin" for the one embedded in the APK). */
  currentVersion: string;
  nativeVersionCode: number;
  /** Commits and versions that failed or were sent away: never downloaded again. */
  skipped?: SkipList;
  /** Build stamp of the screen embedded in the APK ("AAAAMMDDHHmmss"); "" when the build did not say. */
  builtinStamp?: string;
}

/**
 * What to do with the manifest the site published. Order: rollback, disabled, same commit, skipped, APK too old. The
 * published manifest is the source of truth: with a downloaded screen in use, a different commit is downloaded even when
 * its version is older (that is what a rollback in the Cloudflare panel publishes). The one protection by age is for the
 * screen embedded in the APK, which has no version: it is compared by its build stamp, so an APK built after the
 * published screen is not "updated" to an older one (it stays on the APK's screen until the next deploy).
 */
export function decideUpdate({ manifest, currentCommit, currentVersion, nativeVersionCode: apkCode, skipped, builtinStamp = '' }: DecideInput): UpdateDecision {
  if (manifest.rollback === 'builtin') return { action: 'reset' };
  if (manifest.disabled) return { action: 'none', reason: 'disabled' };
  if (currentCommit && manifest.commit === currentCommit) return { action: 'none', reason: 'same-commit' };
  if (isSkipped(skipped, manifest)) return { action: 'none', reason: 'skipped' };
  if (manifest.minNative > apkCode) return { action: 'needs-apk', minNative: manifest.minNative };
  if (currentVersion === BUILTIN_VERSION) {
    // "version" no longer carries a date: the stamp is in the build, and in builtAt for a manifest without one.
    const published = versionStamp(manifest.build) || versionStamp(manifest.version) || buildStampOf(manifest.builtAt);
    if (builtinStamp && published && published < builtinStamp) return { action: 'none', reason: 'older' };
  }
  return { action: 'download' };
}

/** False inside the interval, unless the user asked ("Procurar atualização"). */
export function shouldCheck(lastCheckAt: number | null, now: number, force: boolean): boolean {
  if (force || lastCheckAt === null) return true;
  return now - lastCheckAt >= CHECK_INTERVAL_MS;
}

/** "Tela atualizada" shows once, when the screen in use is a downloaded one that differs from the last one seen. */
export function shouldAnnounce(seenVersion: string | null, currentVersion: string): boolean {
  return currentVersion !== BUILTIN_VERSION && seenVersion !== currentVersion;
}

export interface ReadyGateOptions {
  onReady: () => void;
  graceMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * The new screen is healthy once the shell has mounted AND the first API query has settled (answered or failed on the
 * network). A screen with no query at all (the login) never settles one, so after `graceMs` with the shell mounted it
 * also counts as ready: a page whose script still runs is not the white screen the rollback exists for.
 */
export function createReadyGate({ onReady, graceMs = READY_GRACE_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (h) => clearTimeout(h as ReturnType<typeof setTimeout>) }: ReadyGateOptions) {
  let mounted = false;
  let settled = false;
  let done = false;
  let timer: unknown = null;
  const finish = () => {
    if (done) return;
    done = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
    onReady();
  };
  const evaluate = () => {
    if (mounted && settled) finish();
  };
  return {
    shellMounted() {
      if (mounted || done) return;
      mounted = true;
      timer = setTimer(() => { if (mounted) finish(); }, graceMs);
      evaluate();
    },
    querySettled() {
      settled = true;
      evaluate();
    },
  };
}

const KEY_PREFIX = 'prumo.liveUpdate.';
export const LIVE_UPDATE_KEY_PREFIX = KEY_PREFIX;

/**
 * Logout and "apagar dados" clear localStorage; the over-the-air state is about the app, not the account (the version
 * last seen, what failed, what the user sent away), so it stays. Otherwise the next opening would announce "Tela
 * atualizada" without any change and would download a screen the user already rejected.
 */
export function clearStorageKeepingLiveUpdate(storage: { length: number; key(i: number): string | null; getItem(k: string): string | null; setItem(k: string, v: string): void; clear(): void }): void {
  const kept: Array<[string, string]> = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    const value = key ? storage.getItem(key) : null;
    if (key && key.startsWith(KEY_PREFIX) && value !== null) kept.push([key, value]);
  }
  storage.clear();
  for (const [key, value] of kept) storage.setItem(key, value);
}

export interface AnnounceWhenVisibleOptions {
  isVisible: () => boolean;
  onVisibilityChange: (fn: () => void) => () => void;
  take: () => boolean;
  show: () => void;
}

/**
 * Shows the "Tela atualizada" notice only while the screen is visible. Hidden (phone at rest): nothing is taken and the
 * notice waits for the next visibilitychange to visible. take() is what records the version as seen, so it runs only
 * when the notice is about to be shown. Returns a function that cancels the wait.
 */
export function announceWhenVisible(opts: AnnounceWhenVisibleOptions): () => void {
  let stopListening: (() => void) | null = null;
  const stop = () => {
    if (stopListening) stopListening();
    stopListening = null;
  };
  const tryNow = (): boolean => {
    if (!opts.isVisible()) return false;
    if (opts.take()) opts.show();
    return true;
  };
  if (!tryNow()) {
    stopListening = opts.onVisibilityChange(() => {
      if (tryNow()) stop();
    });
  }
  return stop;
}
