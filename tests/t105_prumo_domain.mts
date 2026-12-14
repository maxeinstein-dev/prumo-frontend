import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Endereço do Prumo (prumo.maxsueleinstein.dev e prumo-api.maxsueleinstein.dev). O manifesto sai com URL relativa, que
// cada app resolve contra o site de onde o leu: um domínio novo servindo o mesmo deploy não exige manifesto novo.

console.log('\n[endereço prumo] site, API e manifesto');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');

const NEW_SITE = 'https://prumo.maxsueleinstein.dev';
const OTHER_SITE = 'https://outro-dominio.example.dev';
const NEW_API = 'https://prumo-api.maxsueleinstein.dev';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/liveUpdate.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B: any = await import(pathToFileURL(root + 'scripts/app-update-lib.mjs').href);

const SHA = '0123456789abcdef0123456789abcdef01234567';
const manifest = () =>
  JSON.parse(
    JSON.stringify(
      B.buildManifest({
        version: '0.5.0',
        build: '0.5.0-b20261208120000',
        commit: SHA,
        builtAt: '2026-12-08T12:00:00.000Z',
        siteOrigin: L.LIVE_UPDATE_SITE,
        zipName: '0.5.0-b20261208120000.zip',
        checksum: 'a'.repeat(64),
        minNative: 2,
      }),
    ),
  );

check('o app consulta o manifesto em prumo.maxsueleinstein.dev', () => {
  assert.equal(L.LIVE_UPDATE_SITE, NEW_SITE);
});

check('o manifesto aponta o zip por caminho relativo, sem domínio', () => {
  assert.equal(manifest().url, '/app-update/0.5.0-b20261208120000.zip');
});

check('o mesmo manifesto serve dois domínios do mesmo deploy, cada app no próprio site', () => {
  const old = L.parseManifest(manifest(), OTHER_SITE);
  assert.ok(old, 'o app que consulta o outro domínio recusou o manifesto');
  assert.equal(old.url, `${OTHER_SITE}/app-update/0.5.0-b20261208120000.zip`);
  const fresh = L.parseManifest(manifest(), NEW_SITE);
  assert.ok(fresh, 'o app que consulta prumo recusou o manifesto');
  assert.equal(fresh.url, `${NEW_SITE}/app-update/0.5.0-b20261208120000.zip`);
});

check('a tela publicada para o app e o build do APK falam com prumo-api', () => {
  assert.match(read('scripts/build-app-update.mjs'), new RegExp(`const APP_API = '${NEW_API}'`));
  assert.match(read('scripts/android-sync.mjs'), new RegExp(`const DEFAULT_API = '${NEW_API}'`));
});
