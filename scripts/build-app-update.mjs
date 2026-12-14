/* eslint-env node */

// Publishes the screen package of the Android app next to the site (P42 L2). "npm run build" runs it right after the
// site's "vite build", so Cloudflare Pages publishes dist/app-update/ with the site, with no extra service:
//   dist/app-update/<build>.zip        the app build (API https://prumo-api.maxsueleinstein.dev), zipped by @capgo/cli
//   dist/app-update/manifest.json      version (package.json, "0.6.0"), build ("0.6.0-b<stamp>", the zip name), commit, builtAt, url, checksum, minNative, disabled
// It runs under tsx because it reads the site origin and the app id from TypeScript files. Only the production build of
// Cloudflare Pages (CF_PAGES_BRANCH=main) publishes it, and there any failure fails the site build (so a broken package
// never ships quietly, and neither does an empty commit, which would make the app download again on every check). Every
// other build (preview, CI of a pull request, self-host, Vercel) skips it with a warning and stays green.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_UPDATE_SITE } from '../src/utils/liveUpdate.ts';
import capacitorConfig from '../capacitor.config.ts';
import { createAppUpdate, publishDecision, readMinNative, resolveCommit } from './app-update-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP_API = 'https://prumo-api.maxsueleinstein.dev';

const gitHead = () => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};

const decision = publishDecision(process.env);
if (!decision.publish) {
  console.warn(`
> app update package: skipping (${decision.reason}).`);
  process.exit(0);
}

const commit = resolveCommit(process.env, gitHead);
const siteDist = join(root, 'dist');
const appBuild = mkdtempSync(join(tmpdir(), 'prumo-app-build-'));

try {
  console.log(`\n> app build for the over-the-air package (commit ${commit.slice(0, 7)}, API ${APP_API})`);
  const build = spawnSync(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', appBuild, '--emptyOutDir'],
    { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_API_BASE_URL: APP_API, VITE_APP_COMMIT: commit } },
  );
  if (build.status !== 0) throw new Error(`vite build for the app failed (${build.status})`);

  const packageVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const minNative = readMinNative(readFileSync(join(root, 'android/version.properties'), 'utf8'));
  const result = await createAppUpdate({
    root,
    distDir: appBuild,
    outDir: join(siteDist, 'app-update'),
    commit,
    now: new Date(),
    packageVersion,
    siteOrigin: LIVE_UPDATE_SITE,
    appId: capacitorConfig.appId,
    minNative,
    env: process.env,
  });
  console.log(`app update ${result.version} (build ${result.build}): ${result.zipName} (${(result.sizeBytes / 1024).toFixed(0)} KiB), minNative ${minNative}, sha256 ${result.checksum}`);
} finally {
  rmSync(appBuild, { recursive: true, force: true });
}
