import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Atualização pelo ar do app (P42 L1): regras puras de utils/liveUpdate.ts. LIVE_UPDATE_MODULE aponta para uma cópia
// alterada do módulo (sabotagem). Tudo inventado.
const modPath = process.env.LIVE_UPDATE_MODULE || frontSrc('utils/liveUpdate.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(modPath).href);

console.log('\n[atualização pelo ar] utils/liveUpdate.ts');

const SITE = 'https://recta.maxsueleinstein.dev';
const SUM = 'ab'.repeat(32);
const raw = (over: Record<string, unknown> = {}) => ({
  version: '0.5.0-b202612071530', commit: 'c0ffee1', builtAt: '2026-12-07T15:30:00Z',
  url: `${SITE}/app-update/0.5.0-b202612071530.zip`, checksum: SUM, minNative: 1, disabled: false, ...over,
});
const manifest = (over: Record<string, unknown> = {}) => L.parseManifest(raw(over));
const input = (over: Record<string, unknown> = {}) => ({
  manifest: manifest(), currentCommit: 'old0000', currentVersion: 'builtin', nativeVersionCode: 1, ...over,
});

check('manifesto válido é lido; url relativa vira url do site', () => {
  const m = L.parseManifest(raw({ url: '/app-update/0.5.0-b202612071530.zip' }));
  assert.equal(m.url, `${SITE}/app-update/0.5.0-b202612071530.zip`);
  assert.equal(m.commit, 'c0ffee1');
  assert.equal(m.minNative, 1);
  assert.equal(m.disabled, false);
});
check('manifesto com url de outro domínio ou sem https é recusado', () => {
  assert.equal(L.parseManifest(raw({ url: 'https://evil.example/x.zip' })), null);
  assert.equal(L.parseManifest(raw({ url: 'http://recta.maxsueleinstein.dev/x.zip' })), null);
});
check('manifesto sem checksum hex de 64 caracteres, sem commit ou com versão fora do formato é recusado', () => {
  assert.equal(L.parseManifest(raw({ checksum: 'abc' })), null);
  assert.equal(L.parseManifest(raw({ commit: '' })), null);
  assert.equal(L.parseManifest(raw({ version: 'latest' })), null);
  assert.equal(L.parseManifest(null), null);
  assert.equal(L.parseManifest('x'), null);
});
check('disabled e rollback valem mesmo sem url nem checksum (chave de emergência)', () => {
  assert.equal(L.parseManifest({ disabled: true }).disabled, true);
  assert.equal(L.parseManifest({ rollback: 'builtin' }).rollback, 'builtin');
});

check('checksum é normalizado para minúsculas, sem espaços', () => {
  assert.equal(L.normalizeChecksum(`  ${'AB'.repeat(32)}\n`), SUM);
  assert.equal(manifest({ checksum: 'AB'.repeat(32) }).checksum, SUM);
});

check('versões 0.5.0-b<AAAAMMDDHHmm> comparam pela data e hora', () => {
  assert.ok(L.compareVersions('0.5.0-b202612071530', '0.5.0-b202612071529') > 0);
  assert.ok(L.compareVersions('0.5.0-b202612071530', '0.5.0-b202701010000') < 0);
  assert.equal(L.compareVersions('0.5.0-b202612071530', '0.5.0-b202612071530'), 0);
  assert.ok(L.compareVersions('0.5.1-b202001010000', '0.5.0-b202612071530') > 0);
  assert.ok(L.compareVersions('0.10.0-b202001010000', '0.9.0-b202612071530') > 0);
  assert.ok(L.compareVersions('0.5.0-b202612071530', '0.5.0') > 0);
});
check('versão fora do formato não compara (null)', () => {
  assert.equal(L.compareVersions('builtin', '0.5.0-b202612071530'), null);
  assert.equal(L.compareVersions('0.5.0-beta', '0.5.0-b202612071530'), null);
});
check('a data da tela sai da versão', () => {
  assert.equal(L.formatScreenDate('0.5.0-b202612071530'), '07/12/2026 15:30');
  assert.equal(L.formatScreenDate('0.5.0-beta'), null);
  assert.equal(L.formatScreenDate('builtin'), null);
});

check('commit igual não baixa', () => {
  assert.deepEqual(L.decideUpdate(input({ currentCommit: 'c0ffee1' })), { action: 'none', reason: 'same-commit' });
});
check('commit diferente baixa', () => {
  assert.deepEqual(L.decideUpdate(input()), { action: 'download' });
});
check('disabled não baixa', () => {
  assert.deepEqual(L.decideUpdate(input({ manifest: manifest({ disabled: true }) })), { action: 'none', reason: 'disabled' });
});
check('minNative maior que o versionCode instalado não baixa e pede APK novo', () => {
  assert.deepEqual(L.decideUpdate(input({ manifest: manifest({ minNative: 3 }), nativeVersionCode: 2 })), { action: 'needs-apk', minNative: 3 });
});
check('minNative igual ao versionCode instalado baixa', () => {
  assert.deepEqual(L.decideUpdate(input({ manifest: manifest({ minNative: 2 }), nativeVersionCode: 2 })), { action: 'download' });
});
check('rollback "builtin" pede a volta para a tela embutida, mesmo com disabled', () => {
  assert.deepEqual(L.decideUpdate(input({ manifest: L.parseManifest({ rollback: 'builtin', disabled: true }) })), { action: 'reset' });
});
check('versão do manifesto mais velha que a da tela em uso não baixa', () => {
  assert.deepEqual(
    L.decideUpdate(input({ currentVersion: '0.5.0-b202701010000' })),
    { action: 'none', reason: 'older' },
  );
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b202601010000' })), { action: 'download' });
});

check('versionCode do APK sai do versionName "1.0.<código>"; sem o terceiro número é 1', () => {
  assert.equal(L.nativeVersionCode('1.0.7'), 7);
  assert.equal(L.nativeVersionCode('1.0'), 1);
  assert.equal(L.nativeVersionCode(''), 1);
  assert.equal(L.nativeVersionCode('x'), 1);
});

check('checa no máximo uma vez a cada 10 minutos; force ignora o intervalo', () => {
  const now = 10_000_000;
  assert.equal(L.shouldCheck(null, now, false), true);
  assert.equal(L.shouldCheck(now - 9 * 60_000, now, false), false);
  assert.equal(L.shouldCheck(now - 10 * 60_000, now, false), true);
  assert.equal(L.shouldCheck(now - 1000, now, true), true);
});

check('aviso "Tela atualizada" só quando a tela em uso mudou desde a última abertura', () => {
  assert.equal(L.shouldAnnounce('builtin', '0.5.0-b202612071530'), true);
  assert.equal(L.shouldAnnounce('0.5.0-b202612071530', '0.5.0-b202612071530'), false);
  assert.equal(L.shouldAnnounce(null, 'builtin'), false);
  assert.equal(L.shouldAnnounce('0.5.0-b202612071530', 'builtin'), false);
});

// ---- porta de "pronto": notifyAppReady só depois da casca montar e da primeira consulta responder ----
function gate(graceMs = 20_000) {
  let timer: (() => void) | null = null;
  let ready = 0;
  const g = L.createReadyGate({ onReady: () => { ready += 1; }, graceMs, setTimer: (fn: () => void) => { timer = fn; return 1; }, clearTimer: () => { timer = null; } });
  return { g, fire: () => timer?.(), get ready() { return ready; } };
}
check('porta: casca montada sem consulta ainda não avisa', () => {
  const t = gate(); t.g.shellMounted();
  assert.equal(t.ready, 0);
});
check('porta: consulta respondeu antes da casca montar; avisa ao montar, uma vez só', () => {
  const t = gate(); t.g.querySettled(); assert.equal(t.ready, 0);
  t.g.shellMounted(); t.g.querySettled(); t.g.shellMounted();
  assert.equal(t.ready, 1);
});
check('porta: casca montada e consulta respondida avisa', () => {
  const t = gate(); t.g.shellMounted(); t.g.querySettled();
  assert.equal(t.ready, 1);
});
check('porta: sem consulta nenhuma (tela de login), avisa quando o prazo da casca montada vence', () => {
  const t = gate(); t.g.shellMounted(); t.fire();
  assert.equal(t.ready, 1);
});
check('porta: o prazo sem a casca montar não avisa', () => {
  const t = gate(); t.fire();
  assert.equal(t.ready, 0);
});
