/* eslint-env node */

// Pieces of the over-the-air package publication (P42 L2). The pure rules (commit, version, minNative, checksum,
// manifest) and the zip step live here so tests/t103_app_update_bundle.mts can run them; scripts/build-app-update.mjs is
// the thin command that the site build calls.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The package is published only by the production build of Cloudflare Pages (CF_PAGES_BRANCH=main). Any other build (a
 * preview, the CI of a pull request, a self-host, Vercel) skips it with a warning and stays green: the zip step needs
 * the CLI and Node 20+, and a package from a branch must never reach the app.
 */
export function publishDecision(env) {
  if (env.CF_PAGES_BRANCH === 'main') return { publish: true };
  return {
    publish: false,
    reason: `CF_PAGES_BRANCH is ${JSON.stringify(env.CF_PAGES_BRANCH ?? '')}, not "main": the app update package is published only by the production build on Cloudflare Pages`,
  };
}

/** The commit of the build; throws when empty (an empty commit would make the app download again on every check). */
export function requireCommit(value) {
  const commit = typeof value === 'string' ? value.trim() : '';
  if (!commit) throw new Error('The build has no commit (VITE_APP_COMMIT would be empty): refusing to publish an app update.');
  return commit;
}

/** Cloudflare Pages sets CF_PAGES_COMMIT_SHA; GitHub Actions sets GITHUB_SHA; locally ask git. */
export function resolveCommit(env, gitHead) {
  return requireCommit(env.CF_PAGES_COMMIT_SHA || env.GITHUB_SHA || gitHead());
}

/** "20261207153045" (UTC, AAAAMMDDHHmmss; the seconds keep two builds in one minute from sharing a cached zip name). */
export function formatBuildStamp(date) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}

/** "0.6.0": the package.json version as the user reads it (a suffix such as "-beta" is dropped). It goes in the manifest "version". */
export function releaseVersion(packageVersion) {
  const m = /^(\d+\.\d+\.\d+)/.exec(String(packageVersion ?? ''));
  if (!m) throw new Error(`package.json version "${packageVersion}" is not x.y.z`);
  return m[1];
}

/** "0.6.0-b20261207153045": the build id (zip name and plugin bundle version), the release version plus the build stamp. */
export function makeVersion(packageVersion, date) {
  return `${releaseVersion(packageVersion)}-b${formatBuildStamp(date)}`;
}

/** The lowest APK versionCode this screen runs on: `minNative=` in android/version.properties, else its versionCode. */
export function readMinNative(propertiesText) {
  const find = (key) => {
    const m = new RegExp(`^${key}\\s*=\\s*(\\d+)\\s*$`, 'm').exec(propertiesText);
    return m ? Number(m[1]) : null;
  };
  const value = find('minNative') ?? find('versionCode');
  if (value === null) throw new Error('android/version.properties has no versionCode=<number> line');
  return value;
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * The emergency switch, read from the environment of the build so it takes one variable in the Pages settings and a new
 * deploy, no code: APP_UPDATE_DISABLED=1 stops distributing (and cancels a package a phone already downloaded and has
 * not applied); APP_UPDATE_ROLLBACK=builtin sends phones back to the screen embedded in the APK. Any other rollback
 * value fails the build instead of publishing a normal update by mistake.
 */
export function emergencyFromEnv(env) {
  const disabled = ['1', 'true', 'yes'].includes(String(env.APP_UPDATE_DISABLED ?? '').trim().toLowerCase());
  const rollbackRaw = String(env.APP_UPDATE_ROLLBACK ?? '').trim();
  if (rollbackRaw !== '' && rollbackRaw !== 'builtin') {
    throw new Error(`APP_UPDATE_ROLLBACK must be "builtin" or empty (got "${rollbackRaw}")`);
  }
  return { disabled, rollback: rollbackRaw === 'builtin' ? 'builtin' : null };
}

export function buildManifest({ version, build, commit, builtAt, siteOrigin, zipName, checksum, minNative, emergency = { disabled: false, rollback: null } }) {
  if (!/^[0-9a-f]{64}$/.test(checksum)) throw new Error('checksum must be 64 lowercase hex characters (the plugin compares it exactly)');
  if (!/^\d+\.\d+\.\d+-b\d{14}$/.test(String(build ?? '')) || !String(build).startsWith(`${version}-b`)) {
    throw new Error(`build "${build}" must be "<version>-b<AAAAMMDDHHmmss>" of version "${version}"`);
  }
  if (!/^https:\/\//.test(siteOrigin)) throw new Error(`the site origin must be https (got "${siteOrigin}")`);
  return {
    version,
    build,
    commit: requireCommit(commit),
    builtAt,
    // Relative: each app resolves it against the site it read the manifest from (parseManifest), so the same deploy
    // serves an app that still reads the old address and one that already reads the new one.
    url: `/app-update/${zipName}`,
    checksum,
    minNative,
    disabled: emergency.disabled,
    ...(emergency.rollback ? { rollback: emergency.rollback } : {}),
  };
}

/** File names in a zip, read from its central directory (no zip64, which a 4 MB app never needs). */
export function listZipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file (no end of central directory)');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < count; n += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('broken zip central directory');
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push(buffer.toString('utf8', offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

export function listAppUpdateFiles(dir) {
  return readdirSync(dir);
}

/**
 * How to run the CLI: the copy pinned in devDependencies (package-lock.json), straight from node_modules with the
 * running Node (no npx, no download at build time, no shell). The CLI sends usage statistics unless told not to; it
 * respects CAPGO_DISABLE_TELEMETRY and CAPGO_DISABLE_POSTHOG (checked in its source, version 8.123.2), so both are set.
 */
export function capgoCommand({ root, args, env }) {
  return {
    command: process.execPath,
    args: [join(root, 'node_modules', '@capgo', 'cli', 'dist', 'index.js'), ...args],
    env: { ...env, CAPGO_DISABLE_TELEMETRY: '1', CAPGO_DISABLE_POSTHOG: '1' },
  };
}

/** Runs `capgo bundle zip` (cwd = root: it needs capacitor.config.ts and node_modules) and returns its JSON. */
function capgoZip({ root, distDir, appId, version, zipName }) {
  const { command, args, env } = capgoCommand({
    root,
    env: process.env,
    args: [
      'bundle',
      'zip',
      appId,
      '--path',
      distDir,
      '--bundle',
      version,
      '--name',
      zipName,
      // The CLI looks for notifyAppReady() in the source; the app calls it from a module the check does not follow.
      // The layout check it also skips (index.html at the root) is done by createAppUpdate.
      '--no-code-check',
      '--json',
    ],
  });
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`@capgo/cli bundle zip failed (${result.status}): ${(result.stderr || result.stdout || result.error?.message || '').trim()}`);
  }
  const start = result.stdout.indexOf('{');
  return JSON.parse(result.stdout.slice(start));
}

/**
 * Zips `distDir` and writes `<version>.zip` and `manifest.json` into `outDir`. Only the current zip stays there: the
 * app reads the manifest on every check and the manifest points at the newest zip.
 */
export async function createAppUpdate({ root, distDir, outDir, commit, now, packageVersion, siteOrigin, appId, minNative, env = {} }) {
  const checkedCommit = requireCommit(commit);
  const emergency = emergencyFromEnv(env);
  if (!existsSync(join(distDir, 'index.html'))) throw new Error(`index.html is not at the root of ${distDir}: the package would not open`);
  const version = releaseVersion(packageVersion);
  const build = makeVersion(packageVersion, now);
  const zipName = `${build}.zip`;
  const produced = join(root, zipName);
  rmSync(produced, { force: true });
  const info = capgoZip({ root, distDir, appId, version: build, zipName });
  try {
    const zip = readFileSync(produced);
    const names = listZipEntries(zip);
    if (!names.includes('index.html')) throw new Error(`index.html is not at the root of the zip (${names.slice(0, 5).join(', ')})`);
    const checksum = sha256Hex(zip);
    if (info.checksum_algorithm && info.checksum_algorithm !== 'sha256') throw new Error(`the CLI used ${info.checksum_algorithm}, expected sha256`);
    if (info.checksum && info.checksum !== checksum) throw new Error(`the CLI checksum (${info.checksum}) differs from the SHA-256 of the zip (${checksum})`);
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    copyFileSync(produced, join(outDir, zipName));
    const manifest = buildManifest({ version, build, commit: checkedCommit, builtAt: now.toISOString(), siteOrigin, zipName, checksum, minNative, emergency });
    writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return { version, build, zipName, checksum, sizeBytes: zip.length, manifest };
  } finally {
    rmSync(produced, { force: true });
  }
}
