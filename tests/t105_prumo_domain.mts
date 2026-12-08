import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Endereço novo (prumo.maxsueleinstein.dev e prumo-api.maxsueleinstein.dev). O site antigo (recta) continua servindo o
// mesmo deploy, e os celulares de hoje leem o manifesto lá: a tela que eles baixam de recta é a que passa a consultar
// prumo. Por isso o manifesto sai com URL relativa, que cada app resolve contra o próprio site.

console.log('\n[endereço prumo] site, API e manifesto');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');

const NEW_SITE = 'https://prumo.maxsueleinstein.dev';
const OLD_SITE = 'https://recta.maxsueleinstein.dev';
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
        version: '0.5.0-b20261208120000',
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

check('o mesmo manifesto serve o app antigo (recta) e o novo (prumo), cada um no próprio site', () => {
  const old = L.parseManifest(manifest(), OLD_SITE);
  assert.ok(old, 'o app que ainda consulta recta recusou o manifesto');
  assert.equal(old.url, `${OLD_SITE}/app-update/0.5.0-b20261208120000.zip`);
  const fresh = L.parseManifest(manifest(), NEW_SITE);
  assert.ok(fresh, 'o app que consulta prumo recusou o manifesto');
  assert.equal(fresh.url, `${NEW_SITE}/app-update/0.5.0-b20261208120000.zip`);
});

check('a tela publicada para o app e o build do APK falam com prumo-api', () => {
  assert.match(read('scripts/build-app-update.mjs'), new RegExp(`const APP_API = '${NEW_API}'`));
  assert.match(read('scripts/android-sync.mjs'), new RegExp(`const DEFAULT_API = '${NEW_API}'`));
});

check('nenhum código da tela ou dos scripts aponta para os endereços recta', () => {
  for (const rel of ['src/utils/liveUpdate.ts', 'scripts/build-app-update.mjs', 'scripts/android-sync.mjs']) {
    assert.doesNotMatch(read(rel), /recta(-api)?\.maxsueleinstein\.dev/, rel);
  }
});
