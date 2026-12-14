import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Versão visível do app: o package.json sobe a cada PR (feat = minor, fix/chore = patch), o manifesto da atualização pelo
// ar publica essa versão (e leva o carimbo do build num campo próprio), o app compara pela versão e a tela "Sobre o app"
// mostra "Versão X.Y.Z". A conferência no celular passa a ser por número legível, não por commit. Tudo inventado.

console.log('\n[versão visível] package.json, bump, manifesto, updater e guarda do PR');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const V: any = await import(pathToFileURL(root + 'scripts/version-lib.mjs').href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B: any = await import(pathToFileURL(root + 'scripts/app-update-lib.mjs').href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = await import(pathToFileURL(root + 'scripts/native-guard.mjs').href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/liveUpdate.ts')).href);

// ---- 1. bump não interativo ----

function bump(version: string, args: string[]): { status: number | null; out: string; version: string } {
  const dir = mkdtempSync(join(tmpdir(), 'prumo-bump-'));
  const file = join(dir, 'package.json');
  try {
    writeFileSync(file, `${JSON.stringify({ name: 'x', version }, null, 2)}\n`);
    // stdin fechado (EOF), como num agente: o script não pode esperar resposta.
    const run = spawnSync(process.execPath, [root + 'scripts/bump-version.js', ...args, '--file', file], { encoding: 'utf8', input: '', timeout: 15000 });
    return { status: run.status, out: `${run.stdout}${run.stderr}`, version: JSON.parse(readFileSync(file, 'utf8')).version };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

check('bump --patch e --minor sobem sem perguntar e tiram o sufixo -beta', () => {
  assert.equal(bump('0.5.0-beta', ['--patch']).version, '0.5.1');
  assert.equal(bump('0.5.3', ['--minor']).version, '0.6.0');
  assert.equal(bump('0.5.0-beta', ['--minor']).version, '0.6.0');
  assert.equal(bump('0.9.9', ['--major']).version, '1.0.0');
  assert.equal(bump('0.6.0', ['--patch']).status, 0);
});
check('bump sem flag e sem terminal (EOF) não trava, não muda a versão e avisa como usar', () => {
  const r = bump('0.6.0', []);
  assert.equal(r.status, 0);
  assert.equal(r.version, '0.6.0');
  assert.match(r.out, /--patch|--minor/);
});
check('bump com flag inválida ou versão fora do formato falha sem mexer no arquivo', () => {
  assert.notEqual(bump('0.6.0', ['--huge']).status, 0);
  const bad = bump('beta', ['--patch']);
  assert.notEqual(bad.status, 0);
  assert.equal(bad.version, 'beta');
});
check('bumpVersion (função pura) e npm run bump-version aceita os mesmos argumentos', () => {
  assert.equal(V.bumpVersion('0.6.9', 'patch'), '0.6.10');
  assert.equal(V.bumpVersion('0.6.9', 'minor'), '0.7.0');
  assert.throws(() => V.bumpVersion('0.6.9', 'huge'), /huge|tipo/i);
  assert.equal(JSON.parse(read('package.json')).scripts['bump-version'], 'node scripts/bump-version.js');
});

// ---- 2. gancho de pre-commit: não pergunta, só avisa ----

check('o pre-commit não chama mais o bump interativo: só avisa se a versão não subiu', () => {
  const hook = read('.husky/pre-commit');
  assert.doesNotMatch(hook, /node scripts\/bump-version\.js/, 'o gancho ainda pergunta a versão');
  assert.match(hook, /check-version\.mjs --warn/);
});
check('versionCheck: versão maior que a da base passa; igual ou menor falha com a mensagem do comando', () => {
  assert.equal(V.versionCheck({ base: '0.5.0-beta', current: '0.6.0' }).ok, true);
  assert.equal(V.versionCheck({ base: '0.6.0', current: '0.6.1' }).ok, true);
  assert.equal(V.versionCheck({ base: '0.6.9', current: '0.7.0' }).ok, true);
  assert.equal(V.versionCheck({ base: '0.9.0', current: '0.10.0' }).ok, true, 'comparou como texto, não como número');
  for (const current of ['0.6.0', '0.5.9', '0.6.0-beta']) {
    const r = V.versionCheck({ base: '0.6.0', current });
    assert.equal(r.ok, false, current);
    assert.match(r.message, /npm run bump-version/);
    assert.match(r.message, /0\.6\.0/);
  }
  assert.equal(V.versionCheck({ base: '0.6.0', current: 'beta' }).ok, false);
});
check('check-version.mjs --warn sai com 0 mesmo quando a versão não subiu; sem --warn sai com 1', () => {
  const run = (args: string[]) => spawnSync(process.execPath, [root + 'scripts/check-version.mjs', '--base-version', '9.9.9', ...args], { encoding: 'utf8' });
  const warn = run(['--warn']);
  assert.equal(warn.status, 0, warn.stderr);
  assert.match(`${warn.stdout}${warn.stderr}`, /bump-version/);
  assert.equal(run([]).status, 1);
});

// ---- 3. guarda: a versão do PR é maior que a da base ----

const git = (args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
function baseRef(): string {
  const candidates: string[] = G.baseCandidates(process.env);
  for (const c of candidates) {
    try {
      git(['rev-parse', '--verify', '--quiet', `${c}^{commit}`]);
      return c;
    } catch {
      // próxima candidata
    }
  }
  throw new Error(`sem base para comparar (${candidates.join(', ')}): faça git fetch da base (no CI, fetch-depth: 0)`);
}

check('guarda: o package.json deste PR tem versão maior que a do main (sem isso nenhum merge sai sem versão nova)', () => {
  const base = baseRef();
  if (git(['rev-parse', base]).trim() === git(['rev-parse', 'HEAD']).trim()) return; // nada além da base: não há o que publicar
  const baseVersion = JSON.parse(git(['show', `${base}:package.json`])).version;
  const current = JSON.parse(read('package.json')).version;
  const r = V.versionCheck({ base: baseVersion, current });
  assert.equal(r.ok, true, r.message);
});
check('o package.json está em x.y.z, sem -beta, e o CI roda este teste (npm test) em pull request e em push no main', () => {
  assert.match(JSON.parse(read('package.json')).version, /^\d+\.\d+\.\d+$/);
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /pull_request:/);
  assert.match(ci, /branches: \[main\]/);
  assert.match(ci, /fetch-depth: 0/);
  assert.match(read('tests/run.mts'), /t175_versao_visivel/);
});

// ---- 4. manifesto e updater ----

const SHA = '0123456789abcdef0123456789abcdef01234567';
const SITE = 'https://prumo.maxsueleinstein.dev';
const OLD_BUILD = '0.5.0-b20261214194848';
const NOW = new Date('2026-12-14T21:00:00Z');

check('o manifesto publica a versão do package.json em "version" e o carimbo do build em "build"', () => {
  assert.equal(B.releaseVersion('0.6.0'), '0.6.0');
  assert.equal(B.releaseVersion('0.5.0-beta'), '0.5.0');
  assert.throws(() => B.releaseVersion('beta'), /version/i);
  assert.equal(B.makeVersion('0.6.0', NOW), '0.6.0-b20261214210000');
  const build = B.makeVersion('0.6.0', NOW);
  const manifest = B.buildManifest({ version: '0.6.0', build, commit: SHA, builtAt: NOW.toISOString(), siteOrigin: SITE, zipName: `${build}.zip`, checksum: 'a'.repeat(64), minNative: 2 });
  assert.equal(manifest.version, '0.6.0');
  assert.equal(manifest.build, '0.6.0-b20261214210000');
  assert.equal(manifest.url, '/app-update/0.6.0-b20261214210000.zip', 'o nome do zip segue o build (o zip é cacheado como imutável)');
  const parsed = L.parseManifest(JSON.parse(JSON.stringify(manifest)));
  assert.ok(parsed, 'o app recusou o manifesto novo');
  assert.equal(parsed.version, '0.6.0');
  assert.equal(parsed.build, '0.6.0-b20261214210000');
});
check('manifesto antigo, sem "build", continua válido: o build é a própria versão', () => {
  const old = L.parseManifest({ version: OLD_BUILD, commit: SHA, checksum: 'a'.repeat(64), url: `${SITE}/app-update/${OLD_BUILD}.zip` });
  assert.equal(old.build, OLD_BUILD);
  assert.equal(L.parseManifest({ version: '0.6.0', build: 'latest', commit: SHA, checksum: 'a'.repeat(64), url: `${SITE}/app-update/x.zip` }), null);
  assert.equal(L.parseManifest({ version: '0.6.0', build: '0.7.0-b20261214210000', commit: SHA, checksum: 'a'.repeat(64), url: `${SITE}/app-update/x.zip` }), null, 'build de outra versão');
});
check('a versão 0.6.0 é mais nova que 0.5.0-b20261214194848 (e qualquer build do 0.5.0), e um build de 0.6.0 também', () => {
  assert.ok(L.compareVersions('0.6.0', OLD_BUILD) > 0);
  assert.ok(L.compareVersions(OLD_BUILD, '0.6.0') < 0);
  assert.ok(L.compareVersions('0.6.0', '0.5.99-b20300101000000') > 0);
  assert.ok(L.compareVersions('0.6.0-b20261214210000', OLD_BUILD) > 0);
  assert.ok(L.compareVersions('0.10.0', '0.9.0') > 0);
  assert.equal(L.compareVersions('0.6.0', '0.6.0'), 0);
  assert.equal(L.compareVersions('0.6.0-b20261214210000', '0.6.0'), 0, 'a versão e o seu build são o mesmo número');
  assert.ok(L.compareVersions('0.6.0-b20261214210100', '0.6.0-b20261214210000') > 0);
});
check('celular na 0.5.0-b... baixa a tela 0.6.0; na mesma versão e commit não baixa de novo; na tela embutida mais nova que o manifesto, não rebaixa', () => {
  const manifest = L.parseManifest({ version: '0.6.0', build: '0.6.0-b20261214210000', commit: 'new0001', builtAt: '2026-12-14T21:00:00Z', checksum: 'a'.repeat(64), url: `${SITE}/app-update/0.6.0-b20261214210000.zip`, minNative: 1 });
  const input = { manifest, currentCommit: 'old0000', currentVersion: OLD_BUILD, nativeVersionCode: 1 };
  assert.equal(L.decideUpdate(input).action, 'download');
  assert.deepEqual(L.decideUpdate({ ...input, currentCommit: 'new0001', currentVersion: '0.6.0-b20261214210000' }), { action: 'none', reason: 'same-commit' });
  // APK gerado depois do deploy: o carimbo vem de builtAt, já que "version" não tem mais data.
  const older = L.decideUpdate({ ...input, currentVersion: 'builtin', builtinStamp: '20261215000000' });
  assert.deepEqual(older, { action: 'none', reason: 'older' });
  assert.equal(L.decideUpdate({ ...input, currentVersion: 'builtin', builtinStamp: '20261201000000' }).action, 'download');
});
check('versão legível: sem o carimbo do build, e a data vem do build', () => {
  assert.equal(L.displayVersion('0.6.0-b20261214210000'), '0.6.0');
  assert.equal(L.displayVersion('0.6.0'), '0.6.0');
  assert.equal(L.displayVersion(OLD_BUILD), '0.5.0');
  assert.equal(L.displayVersion('builtin'), '');
  assert.equal(inZone('America/Sao_Paulo', () => L.formatScreenDate('0.6.0-b20261214210000')), '14/12/2026 18:00');
});

// ---- 5. textos da tela "Sobre o app" ----

check('"Versão X.Y.Z" tem texto em português e em inglês, e a tela usa a versão legível', () => {
  const pt = JSON.parse(read('src/i18n/pt-BR.json'));
  const en = JSON.parse(read('src/i18n/en-US.json'));
  assert.match(pt.appLuVersionTitle, /\{version\}/);
  assert.match(en.appLuVersionTitle, /^Version \{version\}$/);
  assert.match(read('src/utils/appTexts.ts'), /appLuVersionTitle: 'Versão \{version\}'/);
  assert.match(read('src/components/liveUpdate/LiveUpdateAbout.tsx'), /appLuVersionTitle/);
  assert.match(read('src/native/liveUpdateFlow.ts'), /screenRelease/);
});

// ---- 6. hora no fuso do aparelho (nunca em UTC, nem num fuso fixo no código) ----
// Os testes fixam TZ de propósito: America/Sao_Paulo (UTC-3 o ano todo desde 2019, o mesmo do America/Bahia do usuário)
// e Asia/Tokyo (UTC+9), que prova que o fuso vem do aparelho e não do código.

function inZone<T>(zone: string, fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);

check('Sobre o app: a data da publicação aparece no fuso do aparelho (19:48 UTC é 16:48 em America/Sao_Paulo)', () => {
  assert.equal(inZone('America/Sao_Paulo', () => L.formatScreenDate('0.6.0-b20261214194800')), '14/12/2026 16:48');
  assert.equal(inZone('America/Bahia', () => L.formatScreenDate('0.6.0-b20261214194800')), '14/12/2026 16:48');
  assert.equal(inZone('Asia/Tokyo', () => L.formatScreenDate('0.6.0-b20261214194800')), '15/12/2026 04:48', 'o fuso está fixo no código');
  assert.equal(inZone('UTC', () => L.formatScreenDate('0.6.0-b20261214194800')), '14/12/2026 19:48');
  assert.equal(L.formatScreenDate('0.6.0'), null);
  assert.equal(L.formatScreenDate('builtin'), null);
});
check('aviso de saldo do Início: a hora da leitura do banco também segue o fuso do aparelho', () => {
  const strip = () => H.warningStrips({ captures: 0, negativeDate: null, balances: [{ prumoAccountId: 'a', accountName: 'Conta Exemplo', diffCents: 1000, estimated: false, alert: true, at: '2026-11-28T13:05:00.000Z', entriesAfterReading: 1 }] })[0].subtitle;
  assert.match(inZone('America/Sao_Paulo', strip), /leitura do banco de 10:05/);
  assert.match(inZone('Asia/Tokyo', strip), /leitura do banco de 22:05/);
});
