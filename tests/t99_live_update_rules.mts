import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Atualização pelo ar do app (P42 L1): regras puras de utils/liveUpdate.ts. LIVE_UPDATE_MODULE aponta para uma cópia
// alterada do módulo (sabotagem). Tudo inventado.
// O carimbo do build é UTC e a tela mostra no fuso do aparelho: estes testes fixam o fuso (America/Sao_Paulo, UTC-3).
function inSaoPaulo<T>(fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
const modPath = process.env.LIVE_UPDATE_MODULE || frontSrc('utils/liveUpdate.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(modPath).href);

console.log('\n[atualização pelo ar] utils/liveUpdate.ts');

const SITE = 'https://prumo.maxsueleinstein.dev';
const SUM = 'ab'.repeat(32);
const raw = (over: Record<string, unknown> = {}) => ({
  version: '0.5.0-b20261207153000', commit: 'c0ffee1', builtAt: '2026-12-07T15:30:00Z',
  url: `${SITE}/app-update/0.5.0-b20261207153000.zip`, checksum: SUM, minNative: 1, disabled: false, ...over,
});
const manifest = (over: Record<string, unknown> = {}) => L.parseManifest(raw(over));
const input = (over: Record<string, unknown> = {}) => ({
  manifest: manifest(), currentCommit: 'old0000', currentVersion: 'builtin', nativeVersionCode: 1, ...over,
});

check('manifesto válido é lido; url relativa vira url do site', () => {
  const m = L.parseManifest(raw({ url: '/app-update/0.5.0-b20261207153000.zip' }));
  assert.equal(m.url, `${SITE}/app-update/0.5.0-b20261207153000.zip`);
  assert.equal(m.commit, 'c0ffee1');
  assert.equal(m.minNative, 1);
  assert.equal(m.disabled, false);
});
check('manifesto com url de outro domínio ou sem https é recusado', () => {
  assert.equal(L.parseManifest(raw({ url: 'https://evil.example/x.zip' })), null);
  assert.equal(L.parseManifest(raw({ url: 'http://prumo.maxsueleinstein.dev/x.zip' })), null);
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

check('versões 0.5.0-b<AAAAMMDDHHmmss> comparam pela data e hora', () => {
  assert.ok(L.compareVersions('0.5.0-b20261207153000', '0.5.0-b20261207152900') > 0);
  assert.ok(L.compareVersions('0.5.0-b20261207153000', '0.5.0-b20270101000000') < 0);
  assert.equal(L.compareVersions('0.5.0-b20261207153000', '0.5.0-b20261207153000'), 0);
  assert.ok(L.compareVersions('0.5.1-b20200101000000', '0.5.0-b20261207153000') > 0);
  assert.ok(L.compareVersions('0.10.0-b20200101000000', '0.9.0-b20261207153000') > 0);
  assert.equal(L.compareVersions('0.5.0-b20261207153000', '0.5.0'), 0); // a versão e o seu build são o mesmo número
});
check('versão fora do formato não compara (null)', () => {
  assert.equal(L.compareVersions('builtin', '0.5.0-b20261207153000'), null);
  assert.equal(L.compareVersions('0.5.0-beta', '0.5.0-b20261207153000'), null);
});
check('a data da tela sai da versão', () => {
  assert.equal(inSaoPaulo(() => L.formatScreenDate('0.5.0-b20261207153000')), '07/12/2026 12:30');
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
check('o manifesto publicado manda: commit diferente baixa mesmo com versão mais velha que a da tela baixada em uso (rollback do Cloudflare)', () => {
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b20270101000000' })), { action: 'download' });
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b20260101000000' })), { action: 'download' });
  // O mesmo commit continua sem baixar, e a lista de pulados continua valendo.
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b20270101000000', currentCommit: 'c0ffee1' })), { action: 'none', reason: 'same-commit' });
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b20270101000000', skipped: { commits: ['c0ffee1'], versions: [] } })), { action: 'none', reason: 'skipped' });
});

check('dois builds no mesmo minuto têm versões diferentes e comparam pelos segundos', () => {
  assert.ok(L.compareVersions('0.5.0-b20261207153012', '0.5.0-b20261207153011') > 0);
  assert.notEqual(L.parseManifest(raw({ version: '0.5.0-b20261207153012' })).version, L.parseManifest(raw({ version: '0.5.0-b20261207153013' })).version);
  assert.equal(L.parseManifest(raw({ version: '0.5.0-b202612071530' })), null);
});
check('commit ou versão já falhados/recusados não baixam até aparecer outro (B1)', () => {
  const skipped = { commits: ['c0ffee1'], versions: [] as string[] };
  assert.deepEqual(L.decideUpdate(input({ skipped })), { action: 'none', reason: 'skipped' });
  const byVersion = { commits: [] as string[], versions: ['0.5.0-b20261207153000'] };
  assert.deepEqual(L.decideUpdate(input({ skipped: byVersion })), { action: 'none', reason: 'skipped' });
  // O mesmo commit republicado com outra versão (novo deploy do mesmo código) continua pulado.
  assert.deepEqual(L.decideUpdate(input({ skipped, manifest: manifest({ version: '0.5.0-b20261207160000' }) })), { action: 'none', reason: 'skipped' });
  // Outro commit e outra versão: baixa.
  assert.deepEqual(L.decideUpdate(input({ skipped, manifest: manifest({ commit: 'beef123', version: '0.5.0-b20261207160000' }) })), { action: 'download' });
});
check('lista de pulados: sem repetir, sem vazio, limitada e lida de forma tolerante', () => {
  let list = L.parseSkipList(null);
  assert.deepEqual(list, { commits: [], versions: [] });
  list = L.addSkipped(list, { commit: 'a1', version: 'v1' });
  list = L.addSkipped(list, { commit: 'a1', version: 'v1' });
  list = L.addSkipped(list, { commit: '', version: '' });
  assert.deepEqual(list, { commits: ['a1'], versions: ['v1'] });
  for (let i = 0; i < 30; i += 1) list = L.addSkipped(list, { commit: `c${i}`, version: `v${i}` });
  assert.equal(list.commits.length, 10);
  assert.equal(list.commits[9], 'c29');
  assert.deepEqual(L.parseSkipList('{lixo'), { commits: [], versions: [] });
  assert.deepEqual(L.parseSkipList(JSON.stringify({ commits: [1, 'x'], versions: 'y' })), { commits: ['x'], versions: [] });
});
check('tela embutida no APK: não baixa tela publicada mais velha que o build do APK (D2)', () => {
  const apk = { currentVersion: 'builtin', builtinStamp: '20261207160000' };
  assert.deepEqual(L.decideUpdate(input({ ...apk })), { action: 'none', reason: 'older' });
  assert.deepEqual(L.decideUpdate(input({ ...apk, builtinStamp: '20261207150000' })), { action: 'download' });
  // Sem carimbo do APK (build sem a informação): como antes, baixa.
  assert.deepEqual(L.decideUpdate(input({ currentVersion: 'builtin', builtinStamp: '' })), { action: 'download' });
  // O carimbo só vale para a tela embutida; com uma tela baixada em uso, vale o commit do manifesto.
  assert.deepEqual(L.decideUpdate(input({ currentVersion: '0.5.0-b20260101000000', builtinStamp: '20261207160000' })), { action: 'download' });
});
check('o carimbo do build sai de uma data ISO ou já vem em 14 dígitos', () => {
  assert.equal(L.buildStampOf('2026-12-07T15:30:12.345Z'), '20261207153012');
  assert.equal(L.buildStampOf('20261207153012'), '20261207153012');
  assert.equal(L.buildStampOf(''), '');
  assert.equal(L.buildStampOf('ontem'), '');
});
check('logout limpa o localStorage mas guarda as chaves da atualização pelo ar', () => {
  const store = new Map<string, string>([['token', 'x'], ['prumo.liveUpdate.seenVersion', '0.5.0-b20261207153000'], ['prumo.liveUpdate.skip', '{}'], ['outra', '1']]);
  const storage = {
    get length() { return store.size; },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
  L.clearStorageKeepingLiveUpdate(storage);
  assert.deepEqual([...store.keys()].sort(), ['prumo.liveUpdate.seenVersion', 'prumo.liveUpdate.skip']);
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
  assert.equal(L.shouldAnnounce('builtin', '0.5.0-b20261207153000'), true);
  assert.equal(L.shouldAnnounce('0.5.0-b20261207153000', '0.5.0-b20261207153000'), false);
  assert.equal(L.shouldAnnounce(null, 'builtin'), false);
  assert.equal(L.shouldAnnounce('0.5.0-b20261207153000', 'builtin'), false);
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

// P42: o aviso "Tela atualizada" só é tomado e mostrado com a tela visível.
function announcer(visible: boolean, pending = true) {
  let vis = visible;
  let handler: (() => void) | null = null;
  let taken = 0; let shown = 0; let stopped = 0;
  const stop = L.announceWhenVisible({
    isVisible: () => vis,
    onVisibilityChange: (fn: () => void) => { handler = fn; return () => { handler = null; stopped += 1; }; },
    take: () => { taken += 1; return pending; },
    show: () => { shown += 1; },
  });
  return { stop, setVisible: (v: boolean) => { vis = v; handler?.(); }, get taken() { return taken; }, get shown() { return shown; }, get stopped() { return stopped; }, get listening() { return handler !== null; } };
}
check('aviso: com a tela oculta não toma nem mostra, e espera o próximo visibilitychange', () => {
  const a = announcer(false);
  assert.equal(a.taken, 0);
  assert.equal(a.shown, 0);
  assert.equal(a.listening, true);
  a.setVisible(false);
  assert.equal(a.taken, 0);
});
check('aviso: ao ficar visível, toma e mostra uma vez só, e para de escutar', () => {
  const a = announcer(false);
  a.setVisible(true);
  a.setVisible(true);
  assert.equal(a.taken, 1);
  assert.equal(a.shown, 1);
  assert.equal(a.listening, false);
});
check('aviso: com a tela já visível mostra na hora; sem aviso pendente não mostra', () => {
  const a = announcer(true);
  assert.equal(a.shown, 1);
  const b = announcer(true, false);
  assert.equal(b.taken, 1);
  assert.equal(b.shown, 0);
});
check('aviso: cancelar antes de ficar visível não mostra', () => {
  const a = announcer(false);
  a.stop();
  a.setVisible(true);
  assert.equal(a.shown, 0);
});
