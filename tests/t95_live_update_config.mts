import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Atualização pelo ar do app (P42 L1): a configuração em volta do módulo. O CSP do index.html precisa deixar o app
// (origem https://localhost) buscar o manifesto no site; o plugin entra em modo manual; nada da configuração do ensaio
// (L0) vai para o código final.

console.log('\n[atualização pelo ar] configuração');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf-8');
const SITE = 'https://recta.maxsueleinstein.dev';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const viteConfig: any = await import(pathToFileURL(root + 'vite.config.ts').href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/liveUpdate.ts')).href);

function builtHtml(): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const config: any = viteConfig.default({ mode: 'production', command: 'build' });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const plugin = config.plugins.flat().find((p: any) => p?.name === 'api-origin-csp');
  assert.ok(plugin, 'plugin api-origin-csp is not in the build');
  return plugin.transformIndexHtml(read('index.html'));
}
const connectSrc = (html: string) => /connect-src ([^;"]*)/.exec(html)![1].split(/\s+/);

check('o connect-src do build lista o domínio do site (de onde vem o manifesto)', () => {
  assert.ok(connectSrc(builtHtml()).includes(SITE), connectSrc(builtHtml()).join(' '));
});
check('o domínio do site no CSP é o mesmo que o módulo consulta', () => {
  assert.equal(L.LIVE_UPDATE_SITE, SITE);
});
check('o plugin de CSP não duplica uma origem que já está na lista', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const once = viteConfig.apiOriginCspPlugin(undefined, [SITE]).transformIndexHtml(builtHtml());
  assert.equal(connectSrc(once).filter((s) => s === SITE).length, 1);
});

check('capacitor.config.ts: modo manual, sem estatísticas, https obrigatório, sem restos do ensaio', () => {
  const cfg = read('capacitor.config.ts');
  assert.match(cfg, /CapacitorUpdater:\s*\{/);
  assert.match(cfg, /autoUpdate:\s*false/);
  assert.match(cfg, /statsUrl:\s*['"]{2}/);
  assert.doesNotMatch(cfg, /httpsOnly/);
  assert.doesNotMatch(cfg, /allowMixedContent|cleartext/i);
  assert.doesNotMatch(cfg, /\.ota\b/);
  assert.match(cfg, /appId:\s*'dev\.maxsueleinstein\.prumo'/);
});
check('o plugin fica na linha 8, só no package.json', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.dependencies['@capgo/capacitor-updater'], /^\^8\./);
});

// O site na web não muda: fora do app nativo o módulo não roda e as telas não o mostram.
await checkAsync('fora do app nativo getLiveUpdate() é null (o plugin nem é chamado)', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const native: any = await import(pathToFileURL(frontSrc('native/liveUpdate.ts')).href);
  assert.equal(native.getLiveUpdate(), null);
});
check('Ajustes só mostra "Sobre o app" de atualização quando getLiveUpdate() existe; o gancho fica no App', () => {
  const settings = read('src/pages/Settings.tsx');
  assert.match(settings, /\{liveUpdate && <LiveUpdateAbout controller=\{liveUpdate\} \/>\}/);
  assert.match(read('src/App.tsx'), /useLiveUpdate\(\);/);
  assert.match(read('src/hooks/useLiveUpdate.ts'), /if \(!liveUpdate\) return;/);
});
