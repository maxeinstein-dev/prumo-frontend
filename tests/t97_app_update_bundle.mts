import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Publicação do pacote da tela do app (P42 L2). O build do site gera, junto do dist, /app-update/<version>.zip e
// /app-update/manifest.json. O manifesto tem de bater com o zip (SHA-256), o zip tem index.html na raiz e o manifesto
// tem de passar no parseManifest do app, senão o app recusa a tela em silêncio. Cabeçalhos: manifesto sem cache, zip
// com cache longo, CORS para a origem do app nativo, e nenhuma outra rota tocada.

console.log('\n[atualização pelo ar] publicação do pacote');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/liveUpdate.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B: any = await import(pathToFileURL(root + 'scripts/app-update-lib.mjs').href);

const SHA = '0123456789abcdef0123456789abcdef01234567';

check('o commit vazio faz o build falhar (um commit vazio faria o app baixar de novo a cada checagem)', () => {
  for (const bad of ['', '   ', undefined, null]) {
    assert.throws(() => B.requireCommit(bad), /commit/i, `aceitou ${JSON.stringify(bad)}`);
  }
  assert.equal(B.requireCommit(` ${SHA}\n`), SHA);
});

check('o commit vem do Pages, depois do Actions, depois do git, e vazio em todos falha', () => {
  const git = () => 'fromgit';
  assert.equal(B.resolveCommit({ CF_PAGES_COMMIT_SHA: 'cf', GITHUB_SHA: 'gh' }, git), 'cf');
  assert.equal(B.resolveCommit({ GITHUB_SHA: 'gh' }, git), 'gh');
  assert.equal(B.resolveCommit({}, git), 'fromgit');
  assert.throws(() => B.resolveCommit({ CF_PAGES_COMMIT_SHA: '' }, () => ''), /commit/i);
});

check('a versão é 0.5.0-b<AAAAMMDDHHmm> em UTC, a partir da versão do package.json', () => {
  assert.equal(B.formatBuildStamp(new Date('2026-12-07T15:30:45Z')), '202612071530');
  assert.equal(B.formatBuildStamp(new Date('2026-01-02T00:05:00-03:00')), '202601020305');
  assert.equal(B.makeVersion('0.5.0-beta', new Date('2026-12-07T15:30:00Z')), '0.5.0-b202612071530');
  assert.equal(B.makeVersion('1.2.3', new Date('2026-12-07T15:30:00Z')), '1.2.3-b202612071530');
  assert.throws(() => B.makeVersion('beta', new Date()), /version/i);
});

check('o minNative sai do android/version.properties', () => {
  assert.equal(B.readMinNative('# c\nversionCode=7\n'), 7);
  assert.equal(B.readMinNative('versionCode=7\nminNative=5\n'), 5);
  assert.throws(() => B.readMinNative('# nada\n'), /versionCode/);
  assert.equal(B.readMinNative(read('android/version.properties')) >= 2, true);
});

check('sha256Hex dá hex minúsculo de 64 caracteres', () => {
  assert.equal(B.sha256Hex(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

check('o manifesto tem os campos da spec e passa no parseManifest do app', () => {
  const manifest = B.buildManifest({
    version: '0.5.0-b202612071530',
    commit: SHA,
    builtAt: '2026-12-07T15:30:45.000Z',
    siteOrigin: L.LIVE_UPDATE_SITE,
    zipName: '0.5.0-b202612071530.zip',
    checksum: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    minNative: 2,
  });
  assert.deepEqual(Object.keys(manifest).sort(), ['builtAt', 'checksum', 'commit', 'disabled', 'minNative', 'url', 'version']);
  assert.equal(manifest.url, `${L.LIVE_UPDATE_SITE}/app-update/0.5.0-b202612071530.zip`);
  assert.equal(manifest.disabled, false);
  const parsed = L.parseManifest(JSON.parse(JSON.stringify(manifest)));
  assert.ok(parsed, 'parseManifest recusou o manifesto gerado');
  assert.equal(parsed.commit, SHA);
  assert.equal(parsed.minNative, 2);
});

check('o manifesto não sai com checksum fora de hex minúsculo, commit vazio nem site sem https', () => {
  const base = { version: '0.5.0-b202612071530', commit: SHA, builtAt: 'x', siteOrigin: L.LIVE_UPDATE_SITE, zipName: 'a.zip', checksum: 'a'.repeat(64), minNative: 2 };
  assert.throws(() => B.buildManifest({ ...base, checksum: 'A'.repeat(64) }), /checksum/i);
  assert.throws(() => B.buildManifest({ ...base, checksum: 'abc' }), /checksum/i);
  assert.throws(() => B.buildManifest({ ...base, commit: '' }), /commit/i);
  assert.throws(() => B.buildManifest({ ...base, siteOrigin: 'http://recta.maxsueleinstein.dev' }), /https/i);
});

const options = (work: string, dist: string) => ({
  root,
  distDir: dist,
  outDir: join(work, 'out'),
  commit: SHA,
  now: new Date('2026-12-07T15:30:45Z'),
  packageVersion: '0.5.0-beta',
  siteOrigin: L.LIVE_UPDATE_SITE,
  appId: 'dev.maxsueleinstein.prumo',
  minNative: 2,
});

await checkAsync('o pacote gerado: checksum = SHA-256 do zip, index.html na raiz, manifesto aceito pelo app', async () => {
  const work = mkdtempSync(join(tmpdir(), 'prumo-app-update-'));
  try {
    const dist = join(work, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>t</title>');
    writeFileSync(join(dist, 'assets', 'a.js'), 'console.log(1)');
    const result = await B.createAppUpdate(options(work, dist));
    const out = join(work, 'out');
    assert.equal(result.version, '0.5.0-b202612071530');
    const zipPath = join(out, '0.5.0-b202612071530.zip');
    assert.ok(existsSync(zipPath), 'falta o zip em app-update/<version>.zip');
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf-8'));
    assert.equal(manifest.checksum, B.sha256Hex(readFileSync(zipPath)), 'o checksum do manifesto não é o SHA-256 do zip');
    assert.match(manifest.checksum, /^[0-9a-f]{64}$/);
    const names: string[] = B.listZipEntries(readFileSync(zipPath));
    assert.ok(names.includes('index.html'), `index.html não está na raiz do zip (${names.join(', ')})`);
    assert.ok(names.includes('assets/a.js'), 'o conteúdo do dist não entrou no zip');
    assert.ok(L.parseManifest(manifest), 'o parseManifest do app recusou o manifesto gerado');
    assert.equal(manifest.commit, SHA);
    assert.equal(manifest.minNative, 2);
    assert.deepEqual(B.listAppUpdateFiles(out).sort(), ['0.5.0-b202612071530.zip', 'manifest.json']);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await checkAsync('dist sem index.html na raiz não vira pacote', async () => {
  const work = mkdtempSync(join(tmpdir(), 'prumo-app-update-'));
  try {
    const dist = join(work, 'dist');
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, 'other.html'), 'x');
    await assert.rejects(B.createAppUpdate(options(work, dist)), /index\.html/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ---- cabeçalhos do Pages (public/_headers) ----

function parseHeaders(text: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      rules.set(line.trim(), current);
    } else if (current) {
      const i = line.indexOf(':');
      current.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
    }
  }
  return rules;
}

check('public/_headers: manifesto sem cache, zip com cache longo, CORS para a origem do app, nada fora de /app-update', () => {
  assert.ok(existsSync(root + 'public/_headers'), 'falta public/_headers');
  const rules = parseHeaders(read('public/_headers'));
  const manifest = rules.get('/app-update/manifest.json');
  const zips = rules.get('/app-update/*.zip');
  assert.ok(manifest, 'falta a regra /app-update/manifest.json');
  assert.ok(zips, 'falta a regra /app-update/*.zip');
  assert.match(manifest.get('cache-control') ?? '', /no-store|no-cache|max-age=0/);
  assert.match(zips.get('cache-control') ?? '', /max-age=31536000/);
  assert.match(zips.get('cache-control') ?? '', /immutable/);
  // A origem do app nativo é a do WebView: androidScheme https + localhost (capacitor.config.ts).
  assert.match(read('capacitor.config.ts'), /androidScheme: 'https'/);
  for (const [path, headers] of rules) {
    assert.ok(path.startsWith('/app-update/'), `a regra ${path} muda cabeçalhos fora de /app-update`);
    assert.equal(headers.get('access-control-allow-origin'), 'https://localhost', `${path} sem CORS para https://localhost`);
  }
});

check('o build do site roda a publicação do pacote depois do vite build', () => {
  const build: string = JSON.parse(read('package.json')).scripts.build;
  assert.match(build, /^vite build && .*scripts\/build-app-update\.mjs/);
  assert.ok(existsSync(root + 'scripts/build-app-update.mjs'), 'falta scripts/build-app-update.mjs');
});
