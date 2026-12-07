import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { checkAsync, frontSrc } from './harness.mts';

// Atualização pelo ar do app (P42 L1): o fluxo de native/liveUpdateFlow.ts com o plugin e a rede trocados por
// dublês. LIVE_UPDATE_FLOW_MODULE aponta para uma cópia alterada (sabotagem). Tudo inventado.
const modPath = process.env.LIVE_UPDATE_FLOW_MODULE || frontSrc('native/liveUpdateFlow.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(modPath).href);

console.log('\n[atualização pelo ar] native/liveUpdateFlow.ts');

const SITE = 'https://recta.maxsueleinstein.dev';
const SUM = 'cd'.repeat(32);
const raw = (over: Record<string, unknown> = {}) => ({
  version: '0.5.0-b202612071530', commit: 'c0ffee1', builtAt: '2026-12-07T15:30:00Z',
  url: `${SITE}/app-update/0.5.0-b202612071530.zip`, checksum: SUM, minNative: 1, disabled: false, ...over,
});

type Bundle = { id: string; version: string; status: string };
function setup(opts: { manifest?: unknown; fetchError?: boolean; httpStatus?: number; current?: Bundle; native?: string; next?: Bundle | null; list?: Bundle[]; downloadError?: boolean; commit?: string; start?: number } = {}) {
  const calls: string[] = [];
  const log = (s: string) => calls.push(s);
  const seenFetch: Array<{ url: string; init: unknown }> = [];
  const seenDownload: Array<{ url: string; version: string; checksum: string }> = [];
  let now = opts.start ?? 1_000_000_000_000;
  const store = new Map<string, string>();
  const bundle: Bundle = opts.current ?? { id: 'builtin', version: 'builtin', status: 'success' };
  const updater = {
    current: async () => ({ bundle, native: opts.native ?? '1.0.1' }),
    getNextBundle: async () => opts.next ?? null,
    list: async () => ({ bundles: opts.list ?? [] }),
    download: async (o: { url: string; version: string; checksum: string }) => {
      log(`download ${o.version} ${o.checksum}`); seenDownload.push(o);
      if (opts.downloadError) throw new Error('checksum');
      return { id: 'id-new', version: o.version, status: 'pending' };
    },
    next: async (o: { id: string }) => { log(`next ${o.id}`); },
    set: async (o: { id: string }) => { log(`set ${o.id}`); },
    reset: async () => { log('reset'); },
    notifyAppReady: async () => { log('ready'); return { bundle }; },
  };
  const fetchFn = async (url: string, init: unknown) => {
    log('fetch'); seenFetch.push({ url, init });
    if (opts.fetchError) throw new TypeError('Failed to fetch');
    const status = opts.httpStatus ?? 200;
    return { ok: status < 400, status, json: async () => opts.manifest ?? raw() };
  };
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const lu = F.createLiveUpdate({ updater, fetchFn, now: () => now, storage, currentCommit: opts.commit ?? 'old0000', site: SITE });
  return { lu, calls, seenFetch, seenDownload, store, advance: (ms: number) => { now += ms; } };
}

await checkAsync('checa o manifesto do domínio do site, sem cache', async () => {
  const t = setup({ commit: 'c0ffee1' });
  await t.lu.check();
  assert.equal(t.seenFetch[0].url, `${SITE}/app-update/manifest.json`);
  assert.equal((t.seenFetch[0].init as { cache: string }).cache, 'no-store');
});
await checkAsync('commit igual: não baixa', async () => {
  const t = setup({ commit: 'c0ffee1' });
  const r = await t.lu.check();
  assert.equal(r.kind, 'up-to-date');
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('commit diferente: download com checksum em minúsculas e depois next', async () => {
  const t = setup({ manifest: raw({ checksum: 'CD'.repeat(32) }) });
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded');
  assert.deepEqual(t.calls, ['fetch', `download 0.5.0-b202612071530 ${SUM}`, 'next id-new']);
  assert.equal(t.seenDownload[0].url, `${SITE}/app-update/0.5.0-b202612071530.zip`);
});
await checkAsync('disabled: não baixa', async () => {
  const t = setup({ manifest: raw({ disabled: true }) });
  const r = await t.lu.check();
  assert.equal(r.kind, 'disabled');
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('minNative acima do APK: não baixa, marca "precisa de APK novo" e lembra depois', async () => {
  const t = setup({ manifest: raw({ minNative: 5 }), native: '1.0.2' });
  const r = await t.lu.check();
  assert.deepEqual(r, { kind: 'needs-apk', minNative: 5 });
  assert.deepEqual(t.calls, ['fetch']);
  assert.equal((await t.lu.getState()).needsApk, true);
});
await checkAsync('o aviso de APK novo some quando a checagem seguinte não o pede', async () => {
  const ok = setup({ manifest: raw({ minNative: 2 }), native: '1.0.2' });
  ok.store.set('prumo.liveUpdate.needsApk', '5');
  assert.equal((await ok.lu.getState()).needsApk, true);
  await ok.lu.check({ force: true });
  assert.equal((await ok.lu.getState()).needsApk, false);
});
await checkAsync('rollback "builtin" com tela baixada em uso: reset', async () => {
  const t = setup({ manifest: { rollback: 'builtin' }, current: { id: 'b1', version: '0.5.0-b202612071530', status: 'success' } });
  const r = await t.lu.check();
  assert.equal(r.kind, 'reset');
  assert.deepEqual(t.calls, ['fetch', 'reset']);
});
await checkAsync('rollback "builtin" já na tela embutida: não faz nada', async () => {
  const t = setup({ manifest: { rollback: 'builtin' } });
  await t.lu.check();
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('no máximo uma checagem a cada 10 minutos; force e o prazo liberam', async () => {
  const t = setup({ commit: 'c0ffee1' });
  await t.lu.check();
  assert.equal((await t.lu.check()).kind, 'throttled');
  t.advance(9 * 60_000);
  assert.equal((await t.lu.check()).kind, 'throttled');
  assert.equal((await t.lu.check({ force: true })).kind, 'up-to-date');
  t.advance(10 * 60_000);
  assert.equal((await t.lu.check()).kind, 'up-to-date');
  assert.equal(t.calls.filter((c) => c === 'fetch').length, 3);
});
await checkAsync('sem rede: não faz nada e não lança', async () => {
  const t = setup({ fetchError: true });
  const r = await t.lu.check();
  assert.equal(r.kind, 'offline');
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('manifesto com resposta HTTP de erro ou inválido: erro, sem baixar', async () => {
  const a = setup({ httpStatus: 404 });
  assert.equal((await a.lu.check()).kind, 'error');
  const b = setup({ manifest: raw({ url: 'https://evil.example/x.zip' }) });
  assert.equal((await b.lu.check()).kind, 'error');
  assert.deepEqual(b.calls, ['fetch']);
});
await checkAsync('download recusado (checksum): erro e next não é chamado', async () => {
  const t = setup({ downloadError: true });
  const r = await t.lu.check();
  assert.equal(r.kind, 'error');
  assert.ok(!t.calls.some((c) => c.startsWith('next')));
});
await checkAsync('pacote da mesma versão já baixado: usa next sem baixar de novo', async () => {
  const t = setup({ list: [{ id: 'old-id', version: '0.5.0-b202612071530', status: 'success' }] });
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded');
  assert.deepEqual(t.calls, ['fetch', 'next old-id']);
});

await checkAsync('abertura com pacote baixado e ainda não aplicado: aplica (set) antes de qualquer consulta', async () => {
  const t = setup({ next: { id: 'pending-1', version: '0.5.0-b202612071530', status: 'pending' } });
  const r = await t.lu.start();
  assert.deepEqual(r, { applied: true });
  assert.deepEqual(t.calls, ['set pending-1']);
});
await checkAsync('abertura sem pacote pendente: segue para a checagem', async () => {
  const t = setup({ commit: 'c0ffee1' });
  const r = await t.lu.start();
  assert.deepEqual(r, { applied: false });
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('pacote pendente que já falhou (status error) não é aplicado de novo', async () => {
  const t = setup({ commit: 'c0ffee1', next: { id: 'bad', version: '0.5.0-b202612071530', status: 'error' } });
  await t.lu.start();
  assert.ok(!t.calls.some((c) => c.startsWith('set')));
});

await checkAsync('aviso "Tela atualizada": uma vez na abertura seguinte à troca', async () => {
  const t = setup({ commit: 'c0ffee1', current: { id: 'b1', version: '0.5.0-b202612071530', status: 'success' } });
  t.store.set('prumo.liveUpdate.seenVersion', 'builtin');
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), true);
  assert.equal(t.lu.takeAnnouncement(), false);
  t.advance(11 * 60_000);
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), false);
});
await checkAsync('primeira abertura na tela embutida: sem aviso', async () => {
  const t = setup({ commit: 'c0ffee1' });
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), false);
});

await checkAsync('estado de "Sobre o app": versão do APK, da tela e a data', async () => {
  const t = setup({ native: '1.0.4', current: { id: 'b1', version: '0.5.0-b202612071530', status: 'success' } });
  const s = await t.lu.getState();
  assert.equal(s.apkVersion, '1.0.4');
  assert.equal(s.apkCode, 4);
  assert.equal(s.screenVersion, '0.5.0-b202612071530');
  assert.equal(s.screenDate, '07/12/2026 15:30');
  assert.equal(s.builtin, false);
});
await checkAsync('tela embutida: estado marca builtin e não tem data', async () => {
  const t = setup();
  const s = await t.lu.getState();
  assert.equal(s.builtin, true);
  assert.equal(s.screenDate, null);
});

await checkAsync('voltar para a tela original chama reset', async () => {
  const t = setup({ current: { id: 'b1', version: '0.5.0-b202612071530', status: 'success' } });
  await t.lu.resetToBuiltin();
  assert.deepEqual(t.calls, ['reset']);
});
await checkAsync('notifyAppReady é chamado uma vez só', async () => {
  const t = setup();
  await t.lu.markReady(); await t.lu.markReady();
  assert.deepEqual(t.calls, ['ready']);
});
