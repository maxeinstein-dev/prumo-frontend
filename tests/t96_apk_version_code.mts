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
  const candidates = process.env.GITHUB_BASE_REF ? [`origin/${process.env.GITHUB_BASE_REF}`] : ['fork/main', 'origin/main'];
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

const showAt = (base: string, rel: string): string | null => {
  try {
    return git(['show', `${base}:${rel}`]);
  } catch {
    return null;
  }
};

// Arquivos nativos: tudo em android/ (menos version.properties), capacitor.config.ts e as dependências nativas do
// package.json. Inclui arquivos novos ainda não rastreados.
const isNativeDep = (name: string) => name.startsWith('@capacitor/') || name.startsWith('@capgo/');

function nativeDeps(json: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!json) return out;
  const pkg = JSON.parse(json);
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries<string>(pkg[section] ?? {})) {
      if (isNativeDep(name)) out.set(name, String(version));
    }
  }
  return out;
}

function nativeChanges(base: string): string[] {
  const pathspec = ['android', 'capacitor.config.ts', ':(exclude)android/version.properties'];
  const tracked = git(['diff', '--name-only', base, '--', ...pathspec]).split('\n');
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', ...pathspec]).split('\n');
  const files = [...tracked, ...untracked].filter(Boolean);

  const before = nativeDeps(showAt(base, 'package.json'));
  const now = nativeDeps(read('package.json'));
  const names = new Set([...before.keys(), ...now.keys()]);
  for (const name of names) {
    if (before.get(name) !== now.get(name)) files.push(`package.json (${name})`);
  }
  return [...new Set(files)];
}

function baseVersionCode(base: string): number {
  const props = showAt(base, PROPS);
  if (props !== null) return versionCodeIn(props);
  // Antes do arquivo, o versionCode era o literal do build.gradle da base.
  const gradle = showAt(base, 'android/app/build.gradle') ?? '';
  const m = /versionCode\s+(\d+)/.exec(gradle);
  assert.ok(m, 'a base não tem versionCode');
  return Number(m[1]);
}

check('guarda: mudança nativa desde a base exige versionCode maior, e o versionCode nunca diminui', () => {
  const base = git(['merge-base', baseRef(), 'HEAD']).trim();
  const changed = nativeChanges(base);
  const before = baseVersionCode(base);
  const now = versionCodeIn(currentProps());
  assert.ok(now >= before, `versionCode diminuiu (${before} -> ${now}) em ${PROPS}`);
  if (changed.length === 0) return;
  assert.ok(
    now > before,
    `mudou ${changed.join(', ')} sem subir o versionCode (base ${before}, agora ${now}): suba ${PROPS}`,
  );
});
