/* eslint-env node */

// Pieces of the over-the-air package publication (P42 L2). The pure rules (commit, version, minNative, checksum,
// manifest) and the zip step live here so tests/t97_app_update_bundle.mts can run them; scripts/build-app-update.mjs is
// the thin command that the site build calls.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Pinned: the CLI decides how the zip is laid out and the device rejects zips made some other way. */
export const CAPGO_CLI_VERSION = '8.123.2';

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

/** "202612071530" (UTC, AAAAMMDDHHmm). */
export function formatBuildStamp(date) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, 12);
}

/** "0.5.0-b202612071530" from the package.json version ("0.5.0-beta" keeps only 0.5.0). */
export function makeVersion(packageVersion, date) {
  const m = /^(\d+\.\d+\.\d+)/.exec(String(packageVersion ?? ''));
  if (!m) throw new Error(`package.json version "${packageVersion}" is not x.y.z`);
  return `${m[1]}-b${formatBuildStamp(date)}`;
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

export function buildManifest({ version, commit, builtAt, siteOrigin, zipName, checksum, minNative }) {
  if (!/^[0-9a-f]{64}$/.test(checksum)) throw new Error('checksum must be 64 lowercase hex characters (the plugin compares it exactly)');
  if (!/^https:\/\//.test(siteOrigin)) throw new Error(`the site origin must be https (got "${siteOrigin}")`);
  return {
    version,
    commit: requireCommit(commit),
    builtAt,
    url: `${siteOrigin.replace(/\/+$/, '')}/app-update/${zipName}`,
    checksum,
    minNative,
    disabled: false,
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

const quote = (arg) => (/[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);

/** Runs `npx @capgo/cli bundle zip` (cwd = root: it needs capacitor.config.ts and node_modules) and returns its JSON. */
function capgoZip({ root, distDir, appId, version, zipName }) {
  const args = [
    '--yes',
    `@capgo/cli@${CAPGO_CLI_VERSION}`,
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
  ];
  const windows = process.platform === 'win32';
  const result = windows
    ? spawnSync(`npx ${args.map(quote).join(' ')}`, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    : spawnSync('npx', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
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
export async function createAppUpdate({ root, distDir, outDir, commit, now, packageVersion, siteOrigin, appId, minNative }) {
  const checkedCommit = requireCommit(commit);
  if (!existsSync(join(distDir, 'index.html'))) throw new Error(`index.html is not at the root of ${distDir}: the package would not open`);
  const version = makeVersion(packageVersion, now);
  const zipName = `${version}.zip`;
  const produced = join(root, zipName);
  rmSync(produced, { force: true });
  const info = capgoZip({ root, distDir, appId, version, zipName });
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
    const manifest = buildManifest({ version, commit: checkedCommit, builtAt: now.toISOString(), siteOrigin, zipName, checksum, minNative });
    writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    return { version, zipName, checksum, sizeBytes: zip.length, manifest };
  } finally {
    rmSync(produced, { force: true });
  }
}
