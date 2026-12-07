/**
 * Over-the-air screen updates of the Android app (P42, specs/atualizacao-pelo-ar.md). The pure rules: reading the
 * manifest the site publishes, comparing versions, deciding whether to download, the 10-minute interval, when to show
 * "Tela atualizada" and the gate that says the new screen is healthy (notifyAppReady). No React, no Capacitor and no
 * `import.meta`, so tests/t93_live_update_rules.mts runs it under tsx.
 */

/** The site that serves /app-update/ (Cloudflare Pages). Downloads are accepted only from this origin, over https. */
export const LIVE_UPDATE_SITE = 'https://recta.maxsueleinstein.dev';
export const MANIFEST_PATH = '/app-update/manifest.json';
/** At most one check in this interval (opening the app and coming back from the background). */
export const CHECK_INTERVAL_MS = 10 * 60_000;
/** The plugin rolls back by itself when the new screen does not call notifyAppReady in 30 s; this stays below it. */
export const READY_GRACE_MS = 20_000;

/** What the screen in use is called when it is the one embedded in the APK. */
export const BUILTIN_VERSION = 'builtin';

export interface UpdateManifest {
  /** "0.5.0-b<AAAAMMDDHHmm>". */
  version: string;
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

const VERSION_SHAPE = /^(\d+)\.(\d+)\.(\d+)(?:-b(\d{12}))?$/;

interface ParsedVersion {
  parts: [number, number, number];
  stamp: string | null;
}

function parseVersion(version: string): ParsedVersion | null {
  const m = VERSION_SHAPE.exec(version);
  if (!m) return null;
  return { parts: [Number(m[1]), Number(m[2]), Number(m[3])], stamp: m[4] ?? null };
}

/** Positive when a is newer than b, negative when older, 0 when equal; null when either is not "x.y.z[-bAAAAMMDDHHmm]". */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] - pb.parts[i];
  }
  if (pa.stamp === pb.stamp) return 0;
  if (pa.stamp === null) return -1;
  if (pb.stamp === null) return 1;
  return pa.stamp > pb.stamp ? 1 : -1;
}

/** "07/12/2026 15:30" from "0.5.0-b202612071530"; null when the version carries no build stamp. */
export function formatScreenDate(version: string): string | null {
  const stamp = parseVersion(version)?.stamp;
  if (!stamp) return null;
  return `${stamp.slice(6, 8)}/${stamp.slice(4, 6)}/${stamp.slice(0, 4)} ${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`;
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
  const commit = typeof r.commit === 'string' ? r.commit.trim() : '';
  const builtAt = typeof r.builtAt === 'string' ? r.builtAt : '';
  let minNative = 0;
  if (r.minNative !== undefined) {
    if (typeof r.minNative !== 'number' || !Number.isInteger(r.minNative) || r.minNative < 0) return null;
    minNative = r.minNative;
  }
  if (disabled || rollback) {
    return { version, commit, builtAt, url: '', checksum: normalizeChecksum(r.checksum), minNative, disabled, rollback };
  }
  const checksum = normalizeChecksum(r.checksum);
  const url = typeof r.url === 'string' ? sameOriginHttps(r.url, site) : null;
  if (!parseVersion(version) || !commit || !/^[0-9a-f]{64}$/.test(checksum) || !url) return null;
  return { version, commit, builtAt, url, checksum, minNative, disabled, rollback };
}

export type UpdateDecision =
  | { action: 'download' }
  | { action: 'reset' }
  | { action: 'needs-apk'; minNative: number }
  | { action: 'none'; reason: 'disabled' | 'same-commit' | 'older' };

export interface DecideInput {
  manifest: UpdateManifest;
  /** The commit this screen was built from (build-time constant); empty when unknown. */
  currentCommit: string;
  /** Version of the screen in use ("builtin" for the one embedded in the APK). */
  currentVersion: string;
  nativeVersionCode: number;
}

/** What to do with the manifest the site published. Order: rollback, disabled, same commit, APK too old, older version. */
export function decideUpdate({ manifest, currentCommit, currentVersion, nativeVersionCode: apkCode }: DecideInput): UpdateDecision {
  if (manifest.rollback === 'builtin') return { action: 'reset' };
  if (manifest.disabled) return { action: 'none', reason: 'disabled' };
  if (currentCommit && manifest.commit === currentCommit) return { action: 'none', reason: 'same-commit' };
  if (manifest.minNative > apkCode) return { action: 'needs-apk', minNative: manifest.minNative };
  const order = compareVersions(manifest.version, currentVersion);
  if (order !== null && order < 0) return { action: 'none', reason: 'older' };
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
