import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Versão do APK (P42 L3). O versionCode sai de android/version.properties; o build.gradle gera o versionName
// "1.0.<versionCode>", que o módulo lê de volta (nativeVersionCode, L1). A guarda compara com a base do PR: mudança
// nativa sem o versionCode subir falha e diz qual arquivo mudou. Sem histórico (checkout raso), a base não existe e a
// guarda falha com a mensagem, em vez de passar calada. No CI, a base é origin/<GITHUB_BASE_REF> (ci.yml com
// fetch-depth: 0); localmente, fork/main e depois origin/main.

console.log('\n[atualização pelo ar] versão do APK (versionCode)');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');
const PROPS = 'android/version.properties';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/liveUpdate.ts')).href);

function currentProps(): string {
  assert.ok(existsSync(root + PROPS), `falta ${PROPS} (é dele que o build.gradle lê o versionCode)`);
  return read(PROPS);
}

function versionCodeIn(props: string): number {
  const m = /^versionCode=(\d+)\s*$/m.exec(props);
  assert.ok(m, `${PROPS} precisa da linha versionCode=<número>`);
  return Number(m[1]);
}

check('android/version.properties existe, tem versionCode >= 2 e documenta o minNative', () => {
  const props = currentProps();
  // O APK instalado hoje tem versionCode 1; o de transição (L4) tem de ser maior.
  assert.ok(versionCodeIn(props) >= 2, `versionCode ${versionCodeIn(props)} (o de transição precisa ser maior que 1)`);
  assert.match(props, /minNative/, 'o comentário precisa dizer que o minNative do manifesto é este versionCode');
});

check('build.gradle lê o versionCode do arquivo e não tem número fixo', () => {
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /rootProject\.file\('version\.properties'\)/);
  assert.match(gradle, /versionCode\s+appVersionCode/);
  assert.match(gradle, /versionName\s+"1\.0\.\$\{appVersionCode\}"/);
  assert.doesNotMatch(gradle, /^\s*versionCode\s+\d/m, 'versionCode com número fixo no build.gradle');
  // Um versionName fixo é uma string sem ${...}; "1.0.${appVersionCode}" é o formato certo.
  assert.doesNotMatch(gradle, /versionName\s+"[^"$]*"/, 'versionName com texto fixo no build.gradle');
});

check('o versionName gerado pelo build.gradle é lido pela nativeVersionCode com o mesmo número', () => {
  const gradle = read('android/app/build.gradle');
  const template = /versionName\s+"([^"]*)"/.exec(gradle);
  assert.ok(template, 'build.gradle sem versionName');
  const code = versionCodeIn(currentProps());
  // Mesmo efeito do GString do Gradle: troca ${appVersionCode} pelo valor do arquivo.
  const name = template[1].replace('${appVersionCode}', String(code));
  assert.equal(name, `1.0.${code}`);
  assert.equal(L.nativeVersionCode(name), code);
});

// ---- guarda contra mudança nativa sem subir a versão ----

const git = (args: string[]): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });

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
  throw new Error(`sem base para comparar (${candidates.join(', ')}): faça git fetch da base (no CI, fetch-depth: 0; no push, o commit anterior)`);
}

const showAt = (base: string, rel: string): string | null => {
  try {
    return git(['show', `${base}:${rel}`]);
  } catch {
    return null;
  }
};

// Arquivos nativos: tudo em android/ (menos version.properties) e capacitor.config.ts, mais as dependências nativas do
// package.json e as versões resolvidas de @capacitor/* e @capgo/* no package-lock.json. Inclui arquivos novos ainda
// não rastreados. Os testes JVM (android/app/src/test*, androidTest) não entram no APK e ficam de fora. A regra em si
// está em scripts/native-guard.mjs (provada mais abaixo com cenários).
const NATIVE_PATHSPEC = [
  'android', 'capacitor.config.ts', ':(exclude)android/version.properties',
  ':(exclude)android/app/src/test', ':(exclude)android/app/src/testDebug', ':(exclude)android/app/src/testRelease',
  ':(exclude)android/app/src/androidTest',
];
function changedNativeFiles(base: string): string[] {
  const pathspec = NATIVE_PATHSPEC;
  const tracked = git(['diff', '--name-only', base, '--', ...pathspec]).split('\n');
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', ...pathspec]).split('\n');
  return [...new Set([...tracked, ...untracked].filter(Boolean))];
}

check('guarda: mudar só um teste JVM do android/ não é mudança nativa (não pede versionCode)', () => {
  const listed = git(['ls-files', '--', ...NATIVE_PATHSPEC]).split(String.fromCharCode(10)).filter(Boolean);
  assert.deepEqual(listed.filter((f) => /^android\/app\/src\/(test|androidTest)/.test(f)), [], 'teste JVM contado como nativo');
  assert.ok(listed.includes('android/app/src/main/res/values/strings.xml'), 'código do APK deixou de contar');
});

function baseVersionCode(base: string): number {
  const props = showAt(base, PROPS);
  if (props !== null) return versionCodeIn(props);
  // Antes do arquivo, o versionCode era o literal do build.gradle da base.
  const gradle = showAt(base, 'android/app/build.gradle') ?? '';
  const m = /versionCode\s+(\d+)/.exec(gradle);
  assert.ok(m, 'a base não tem versionCode');
  return Number(m[1]);
}

// ---- a guarda provada sem editar arquivo: função pura com cenários de exemplo ----
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = await import(pathToFileURL(root + 'scripts/native-guard.mjs').href);
const lock = (versions: Record<string, string>) =>
  JSON.stringify({ packages: { '': {}, ...Object.fromEntries(Object.entries(versions).map(([n, v]) => [`node_modules/${n}`, { version: v }])), 'node_modules/react': { version: '18.3.1' } } });
const pkg = (deps: Record<string, string>) => JSON.stringify({ dependencies: deps });
const scenario = (over: Record<string, unknown> = {}) => ({
  changedFiles: [] as string[],
  packageBefore: pkg({ '@capacitor/core': '^8.6.0' }), packageNow: pkg({ '@capacitor/core': '^8.6.0' }),
  lockBefore: lock({ '@capacitor/core': '8.6.0', '@capacitor/android': '8.6.0' }), lockNow: lock({ '@capacitor/core': '8.6.0', '@capacitor/android': '8.6.0' }),
  codeBefore: 2, codeNow: 2, ...over,
});

check('guarda (cenário): sem mudança nativa passa', () => {
  assert.deepEqual(G.nativeGuard(scenario()), { ok: true, changed: [] });
});
check('guarda (cenário): arquivo de android/ mudou e o versionCode ficou igual: falha e diz qual arquivo', () => {
  const r = G.nativeGuard(scenario({ changedFiles: ['android/app/src/main/AndroidManifest.xml'] }));
  assert.equal(r.ok, false);
  assert.match(r.message, /AndroidManifest\.xml/);
  assert.match(r.message, /versionCode/);
});
check('guarda (cenário): a mesma mudança com o versionCode maior passa', () => {
  assert.equal(G.nativeGuard(scenario({ changedFiles: ['android/app/build.gradle'], codeNow: 3 })).ok, true);
});
check('guarda (cenário): o versionCode diminuiu: falha', () => {
  const r = G.nativeGuard(scenario({ codeBefore: 5, codeNow: 4 }));
  assert.equal(r.ok, false);
  assert.match(r.message, /diminuiu/);
});
check('guarda (cenário): versão resolvida de @capacitor/* no package-lock mudou com o package.json igual: falha e diz o pacote', () => {
  const r = G.nativeGuard(scenario({ lockNow: lock({ '@capacitor/core': '8.7.0', '@capacitor/android': '8.6.0' }) }));
  assert.equal(r.ok, false);
  assert.match(r.message, /@capacitor\/core/);
});
check('guarda (cenário): versão resolvida de @capgo/* no package-lock mudou: falha; pacote que não é nativo não conta', () => {
  const r = G.nativeGuard(scenario({ lockBefore: lock({ '@capgo/capacitor-updater': '8.54.2' }), lockNow: lock({ '@capgo/capacitor-updater': '8.55.0' }) }));
  assert.equal(r.ok, false);
  assert.match(r.message, /@capgo\/capacitor-updater/);
  const other = G.nativeGuard(scenario({ lockBefore: JSON.stringify({ packages: { 'node_modules/react': { version: '18.3.1' } } }), lockNow: JSON.stringify({ packages: { 'node_modules/react': { version: '18.3.2' } } }) }));
  assert.equal(other.ok, true);
});
check('guarda (cenário): dependência nativa nova ou removida no package.json: falha', () => {
  const r = G.nativeGuard(scenario({ packageNow: pkg({ '@capacitor/core': '^8.6.0', '@capgo/capacitor-updater': '^8.54.2' }) }));
  assert.equal(r.ok, false);
  assert.match(r.message, /@capgo\/capacitor-updater/);
});
check('guarda (cenário): o @capgo/cli (ferramenta de build, sem código nativo) e seus pacotes auxiliares não contam como mudança nativa', () => {
  const r = G.nativeGuard(scenario({
    packageNow: pkg({ '@capacitor/core': '^8.6.0', '@capgo/cli': '8.123.2' }),
    lockBefore: lock({ '@capacitor/core': '8.6.0' }),
    lockNow: lock({ '@capacitor/core': '8.6.0', '@capgo/cli': '8.123.2', '@capgo/cli-helper-darwin-arm64': '1.0.0' }),
  }));
  assert.equal(r.ok, true, r.message);
});
check('guarda (cenário): o @capacitor/cli (ferramenta de build) não conta como mudança nativa; @capacitor/android e core contam', () => {
  const tool = G.nativeGuard(scenario({
    packageNow: pkg({ '@capacitor/core': '^8.6.0', '@capacitor/cli': '^8.7.0' }),
    lockBefore: lock({ '@capacitor/core': '8.6.0', '@capacitor/cli': '8.6.0' }),
    lockNow: lock({ '@capacitor/core': '8.6.0', '@capacitor/cli': '8.7.0' }),
  }));
  assert.equal(tool.ok, true, tool.message);
  assert.equal(G.nativeGuard(scenario({ lockNow: lock({ '@capacitor/core': '8.6.0', '@capacitor/android': '8.7.0' }) })).ok, false);
});
check('guarda (cenário): lock ausente em um dos lados não derruba a guarda (compara só o que existe)', () => {
  assert.equal(G.nativeGuard(scenario({ lockBefore: null })).ok, true);
});

check('base de comparação: no pull request é origin/<base>; no push para o main é o commit anterior; local é fork/main depois origin/main', () => {
  assert.deepEqual(G.baseCandidates({ GITHUB_BASE_REF: 'main', GITHUB_ACTIONS: 'true' }), ['origin/main']);
  assert.deepEqual(G.baseCandidates({ GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push' }), ['HEAD~1']);
  assert.deepEqual(G.baseCandidates({}), ['fork/main', 'origin/main']);
});

check('guarda: mudança nativa desde a base exige versionCode maior, e o versionCode nunca diminui', () => {
  const base = git(['merge-base', baseRef(), 'HEAD']).trim();
  const result = G.nativeGuard({
    changedFiles: changedNativeFiles(base),
    packageBefore: showAt(base, 'package.json'),
    packageNow: read('package.json'),
    lockBefore: showAt(base, 'package-lock.json'),
    lockNow: existsSync(root + 'package-lock.json') ? read('package-lock.json') : null,
    codeBefore: baseVersionCode(base),
    codeNow: versionCodeIn(currentProps()),
  });
  assert.ok(result.ok, result.message);
});
