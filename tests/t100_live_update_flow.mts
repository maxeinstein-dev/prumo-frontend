import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { checkAsync, frontSrc } from './harness.mts';

// Atualização pelo ar do app (P42 L1): o fluxo de native/liveUpdateFlow.ts com o plugin e a rede trocados por
// dublês. LIVE_UPDATE_FLOW_MODULE aponta para uma cópia alterada (sabotagem). Tudo inventado.
// O carimbo do build é UTC e a tela mostra no fuso do aparelho: estes testes fixam o fuso (America/Sao_Paulo, UTC-3).
async function inSaoPaulo<T>(fn: () => Promise<T>): Promise<T> {
  const before = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
const modPath = process.env.LIVE_UPDATE_FLOW_MODULE || frontSrc('native/liveUpdateFlow.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(modPath).href);

console.log('\n[atualização pelo ar] native/liveUpdateFlow.ts');

const SITE = 'https://prumo.maxsueleinstein.dev';
const SUM = 'cd'.repeat(32);
const raw = (over: Record<string, unknown> = {}) => ({
  version: '0.5.0-b20261207153000', commit: 'c0ffee1', builtAt: '2026-12-07T15:30:00Z',
  url: `${SITE}/app-update/0.5.0-b20261207153000.zip`, checksum: SUM, minNative: 1, disabled: false, ...over,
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
    getFailedUpdate: async () => null,
    delete: async (o: { id: string }) => { log(`delete ${o.id}`); },
    setBundleError: async (o: { id: string }) => { log(`error ${o.id}`); },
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
  assert.deepEqual(t.calls, ['fetch', `download 0.5.0-b20261207153000 ${SUM}`, 'next id-new']);
  assert.equal(t.seenDownload[0].url, `${SITE}/app-update/0.5.0-b20261207153000.zip`);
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
  const t = setup({ manifest: { rollback: 'builtin' }, current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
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
  const t = setup({ list: [{ id: 'old-id', version: '0.5.0-b20261207153000', status: 'success' }] });
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded');
  assert.deepEqual(t.calls, ['fetch', 'next old-id']);
});

await checkAsync('abertura com pacote baixado e ainda não aplicado: confere o manifesto e aplica (set) antes de qualquer outra coisa', async () => {
  const t = setup({ next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  const r = await t.lu.start();
  assert.deepEqual(r, { applied: true });
  assert.deepEqual(t.calls, ['fetch', 'set pending-1']);
});
await checkAsync('abertura sem rede com pacote pendente: aplica mesmo assim (não atrasa a abertura offline)', async () => {
  const t = setup({ fetchError: true, next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  assert.deepEqual(await t.lu.start(), { applied: true });
  assert.deepEqual(t.calls, ['fetch', 'set pending-1']);
});
await checkAsync('abertura com pacote pendente e o manifesto com disabled: não aplica e cancela o pendente (D1)', async () => {
  const t = setup({ manifest: raw({ disabled: true }), next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  assert.deepEqual(await t.lu.start(), { applied: false });
  assert.ok(!t.calls.some((c) => c.startsWith('set')), t.calls.join(' | '));
  assert.ok(t.calls.includes('error pending-1') && t.calls.includes('delete pending-1'), t.calls.join(' | '));
});
await checkAsync('abertura com pacote pendente e rollback "builtin" na tela embutida: cancela o pendente sem reset (D1)', async () => {
  const t = setup({ manifest: { rollback: 'builtin' }, next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  await t.lu.start();
  assert.ok(!t.calls.some((c) => c === 'reset' || c.startsWith('set')), t.calls.join(' | '));
  assert.ok(t.calls.includes('delete pending-1'), t.calls.join(' | '));
});
await checkAsync('rollback "builtin" com tela baixada em uso e outra pendente: cancela o pendente e faz reset (D1)', async () => {
  const t = setup({ manifest: { rollback: 'builtin' }, current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' }, next: { id: 'pending-2', version: '0.5.0-b20261208100000', status: 'pending' } });
  await t.lu.check();
  assert.deepEqual(t.calls, ['fetch', 'error pending-2', 'delete pending-2', 'reset']);
});
await checkAsync('checagem com disabled cancela o pacote pendente (a chave vale para o que já foi baixado) (D1)', async () => {
  const t = setup({ manifest: raw({ disabled: true }), next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  await t.lu.check();
  assert.deepEqual(t.calls, ['fetch', 'error pending-1', 'delete pending-1']);
});
await checkAsync('só se aplica o pendente com status "pending": error, success ou downloading ficam como estão', async () => {
  for (const status of ['error', 'success', 'downloading', 'deleted', 'deleting']) {
    const t = setup({ commit: 'c0ffee1', next: { id: 'p', version: '0.5.0-b20261207153000', status } });
    await t.lu.start();
    assert.ok(!t.calls.some((c) => c.startsWith('set')), `${status}: ${t.calls.join(' | ')}`);
  }
});
await checkAsync('pendente de uma versão já pulada não é aplicado e é cancelado', async () => {
  const t = setup({ next: { id: 'pending-1', version: '0.5.0-b20261207153000', status: 'pending' } });
  t.store.set('prumo.liveUpdate.skip', JSON.stringify({ commits: [], versions: ['0.5.0-b20261207153000'] }));
  await t.lu.start();
  assert.ok(!t.calls.some((c) => c.startsWith('set')), t.calls.join(' | '));
  assert.ok(t.calls.includes('delete pending-1'), t.calls.join(' | '));
});
await checkAsync('abertura sem pacote pendente: segue para a checagem', async () => {
  const t = setup({ commit: 'c0ffee1' });
  const r = await t.lu.start();
  assert.deepEqual(r, { applied: false });
  assert.deepEqual(t.calls, ['fetch']);
});
await checkAsync('pacote pendente que já falhou (status error) não é aplicado de novo', async () => {
  const t = setup({ commit: 'c0ffee1', next: { id: 'bad', version: '0.5.0-b20261207153000', status: 'error' } });
  await t.lu.start();
  assert.ok(!t.calls.some((c) => c.startsWith('set')));
});

await checkAsync('aviso "Tela atualizada": uma vez na abertura seguinte à troca', async () => {
  const t = setup({ commit: 'c0ffee1', current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
  t.store.set('prumo.liveUpdate.seenVersion', 'builtin');
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), true);
  assert.equal(t.lu.takeAnnouncement(), false);
  t.advance(11 * 60_000);
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), false);
});
await checkAsync('aviso: a versão vista só é gravada quando o aviso é tomado (mostrado)', async () => {
  const t = setup({ commit: 'c0ffee1', current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
  t.store.set('prumo.liveUpdate.seenVersion', 'builtin');
  await t.lu.start();
  assert.equal(t.store.get('prumo.liveUpdate.seenVersion'), 'builtin');
  assert.equal(t.lu.takeAnnouncement(), true);
  assert.equal(t.store.get('prumo.liveUpdate.seenVersion'), '0.5.0-b20261207153000');
});
await checkAsync('aviso: app fechado antes de mostrar traz o aviso na abertura seguinte', async () => {
  const t = setup({ commit: 'c0ffee1', current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
  t.store.set('prumo.liveUpdate.seenVersion', 'builtin');
  await t.lu.start();
  t.advance(11 * 60_000);
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), true);
});
await checkAsync('primeira abertura na tela embutida: sem aviso', async () => {
  const t = setup({ commit: 'c0ffee1' });
  await t.lu.start();
  assert.equal(t.lu.takeAnnouncement(), false);
});

await checkAsync('estado de "Sobre o app": versão do APK, da tela e a data', async () => {
  const t = setup({ native: '1.0.4', current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
  const s = await inSaoPaulo(() => t.lu.getState());
  assert.equal(s.apkVersion, '1.0.4');
  assert.equal(s.apkCode, 4);
  assert.equal(s.screenVersion, '0.5.0-b20261207153000');
  assert.equal(s.screenDate, '07/12/2026 12:30');
  assert.equal(s.builtin, false);
});
await checkAsync('tela embutida: estado marca builtin e não tem data', async () => {
  const t = setup();
  const s = await t.lu.getState();
  assert.equal(s.builtin, true);
  assert.equal(s.screenDate, null);
});

await checkAsync('voltar para a tela original chama reset', async () => {
  const t = setup({ current: { id: 'b1', version: '0.5.0-b20261207153000', status: 'success' } });
  await t.lu.resetToBuiltin();
  assert.deepEqual(t.calls, ['reset']);
});
await checkAsync('notifyAppReady é chamado uma vez só', async () => {
  const t = setup();
  await t.lu.markReady(); await t.lu.markReady();
  assert.deepEqual(t.calls, ['ready']);
});


// ---- Plugin com estado (B1, D2 e pacotes órfãos): o comportamento real do plugin, não só chamadas registradas ----
type Reg = { id: string; version: string; status: string };
function realSetup(opts: { manifest?: unknown; commit?: string; builtinBuiltAt?: string; fetchError?: boolean } = {}) {
  const calls: string[] = [];
  const log = (s: string) => calls.push(s);
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const BUILTIN: Reg = { id: 'builtin', version: 'builtin', status: 'success' };
  let seq = 0;
  const now = 1_000_000_000_000;
  let clock = now;
  let manifest: unknown = opts.manifest ?? raw();
  let offline = opts.fetchError === true;
  const reg = new Map<string, Reg>(); // registro do plugin (list raw)
  const dirs = new Set<string>(); // pastas em disco (list sem raw)
  let current: Reg = BUILTIN;
  let next: string | null = null;
  let failed: Reg | null = null;
  const listeners: Array<(e: { bundle: Reg }) => void> = [];
  const updater = {
    current: async () => ({ bundle: current, native: '1.0.1' }),
    // O plugin cura um "next" que já é o atual antes de responder.
    getNextBundle: async () => (next && next !== current.id ? reg.get(next) ?? null : null),
    list: async (o?: { raw?: boolean }) => ({ bundles: [...reg.values()].filter((b) => (o?.raw ? true : dirs.has(b.id))) }),
    download: async (o: { url: string; version: string; checksum: string }) => {
      // CapgoUpdater.download: pacote da mesma versão em erro/deleted/deleting é apagado e baixado de novo.
      const old = [...reg.values()].find((b) => b.version === o.version && ['error', 'deleted', 'deleting'].includes(b.status));
      if (old) { log(`retry-after-failed ${o.version}`); reg.delete(old.id); dirs.delete(old.id); }
      seq += 1;
      const b: Reg = { id: `id${seq}`, version: o.version, status: 'pending' };
      reg.set(b.id, b); dirs.add(b.id);
      log(`download ${o.version}`);
      return b;
    },
    next: async (o: { id: string }) => {
      const b = reg.get(o.id);
      if (!b) throw new Error('Set next id failed');
      next = o.id; b.status = 'pending'; log(`next ${o.id}`);
    },
    set: async (o: { id: string }) => { current = reg.get(o.id)!; next = null; log(`set ${o.id}`); },
    reset: async () => { current = BUILTIN; next = null; log('reset'); },
    delete: async (o: { id: string }) => {
      if (o.id === current.id || o.id === next) throw new Error('Delete failed (current or next)');
      reg.delete(o.id); dirs.delete(o.id); log(`delete ${o.id}`);
    },
    setBundleError: async (o: { id: string }) => { reg.get(o.id)!.status = 'error'; log(`error ${o.id}`); },
    getFailedUpdate: async () => { const f = failed; failed = null; return f ? { bundle: f } : null; },
    addListener: async (_e: string, cb: (e: { bundle: Reg }) => void) => { listeners.push(cb); return { remove: async () => {} }; },
    notifyAppReady: async () => { if (current.id !== 'builtin') current.status = 'success'; log('ready'); },
  };
  const fetchFn = async () => {
    log('fetch');
    if (offline) throw new TypeError('Failed to fetch');
    return { ok: true, status: 200, json: async () => manifest };
  };
  let lu: ReturnType<typeof F.createLiveUpdate>;
  const open = (commit?: string) => { lu = F.createLiveUpdate({ updater, fetchFn, now: () => clock, storage, currentCommit: commit ?? opts.commit ?? 'old0000', builtinBuiltAt: opts.builtinBuiltAt ?? '', site: SITE }); return lu; };
  open();
  return {
    get lu() { return lu; },
    calls, store, reg, dirs,
    reopen: open,
    advance: (ms: number) => { clock += ms; },
    setManifest: (m: unknown) => { manifest = m; },
    setOffline: (v: boolean) => { offline = v; },
    // O app foi para o segundo plano: o plugin aplica o "next".
    swap: () => { if (next) { current = reg.get(next)!; next = null; } },
    // A tela nova não chamou notifyAppReady: o plugin marca erro, volta e apaga o pacote (status "deleted").
    crash: () => { failed = { ...current }; reg.get(current.id)!.status = 'deleted'; dirs.delete(current.id); current = BUILTIN; next = null; },
    emitUpdateFailed: (b: Reg) => listeners.forEach((cb) => cb({ bundle: b })),
    downloads: () => calls.filter((c) => c.startsWith('download')).length,
    currentId: () => current.id,
    nextId: () => next,
    setCurrent: (b: Reg) => { reg.set(b.id, b); dirs.add(b.id); current = b; },
  };
}
const NEWER = (over: Record<string, unknown> = {}) => raw({ version: '0.5.0-b20261207170000', url: `${SITE}/app-update/0.5.0-b20261207170000.zip`, ...over });

await checkAsync('B1: tela que não chamou notifyAppReady e foi apagada pelo plugin não volta na checagem seguinte', async () => {
  const t = realSetup();
  await t.lu.start();
  assert.equal(t.downloads(), 1);
  t.swap(); t.crash();
  t.reopen();
  await t.lu.start();
  t.advance(11 * 60_000);
  await t.lu.check();
  t.advance(11 * 60_000);
  await t.lu.check({ force: true });
  assert.equal(t.downloads(), 1, t.calls.join(' | '));
  assert.ok(!t.calls.some((c) => c.startsWith('retry-after-failed')), t.calls.join(' | '));
});
await checkAsync('B1: o mesmo commit publicado de novo (outro deploy, outra versão) continua pulado; outro commit baixa', async () => {
  const t = realSetup();
  await t.lu.start();
  t.swap(); t.crash(); t.reopen();
  await t.lu.start();
  t.setManifest(NEWER());
  t.advance(11 * 60_000);
  assert.equal((await t.lu.check()).kind, 'up-to-date');
  assert.equal(t.downloads(), 1);
  t.setManifest(NEWER({ version: '0.5.0-b20261207180000', commit: 'beef123', url: `${SITE}/app-update/0.5.0-b20261207180000.zip` }));
  t.advance(11 * 60_000);
  assert.equal((await t.lu.check()).kind, 'downloaded');
  assert.equal(t.downloads(), 2);
});
await checkAsync('B1: pacote deleted ou deleting no registro do plugin (tela que o plugin reverteu) não é baixado de novo', async () => {
  for (const status of ['deleted', 'deleting']) {
    const t = realSetup();
    t.reg.set('x1', { id: 'x1', version: '0.5.0-b20261207153000', status });
    const r = await t.lu.check();
    assert.equal(r.kind, 'up-to-date', status);
    assert.equal(t.downloads(), 0, `${status}: ${t.calls.join(' | ')}`);
  }
});
await checkAsync('download que falhou (status error no registro: rede, checksum, disco) é tentado de novo na checagem seguinte', async () => {
  const t = realSetup();
  t.reg.set('x1', { id: 'x1', version: '0.5.0-b20261207153000', status: 'error' });
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded', t.calls.join(' | '));
  assert.equal(t.downloads(), 1);
  // E o commit não foi parar na lista de pulados: um novo merge do mesmo commit também baixa.
  assert.equal(t.store.get('prumo.liveUpdate.skip') ?? '', '');
});
await checkAsync('B1: o evento updateFailed também grava o que falhou', async () => {
  const t = realSetup();
  await t.lu.start();
  t.swap();
  t.emitUpdateFailed({ id: 'id1', version: '0.5.0-b20261207153000', status: 'error' });
  t.crash(); t.reopen();
  t.advance(11 * 60_000);
  assert.equal((await t.lu.check()).kind, 'up-to-date');
  assert.equal(t.downloads(), 1);
});
await checkAsync('B1: "Voltar para a tela original" grava o commit em uso e a checagem seguinte não traz a tela de volta', async () => {
  const t = realSetup({ commit: 'c0ffee1' });
  t.setCurrent({ id: 'b1', version: '0.5.0-b20261207153000', status: 'success' });
  t.store.set('prumo.liveUpdate.seenVersion', '0.5.0-b20261207153000');
  t.setManifest(NEWER());
  await t.lu.resetToBuiltin();
  assert.equal(t.currentId(), 'builtin');
  t.reopen('old0000'); // the embedded screen was built from another commit
  await t.lu.start();
  t.advance(11 * 60_000);
  await t.lu.check({ force: true });
  assert.deepEqual(t.calls.filter((c) => c.startsWith('next') || c.startsWith('download') || c.startsWith('set')), [], t.calls.join(' | '));
});
await checkAsync('B1: depois de "Voltar", um commit novo no manifesto é baixado', async () => {
  const t = realSetup({ commit: 'c0ffee1' });
  t.setCurrent({ id: 'b1', version: '0.5.0-b20261207153000', status: 'success' });
  await t.lu.resetToBuiltin();
  t.reopen('old0000');
  t.setManifest(raw({ version: '0.5.0-b20261209100000', commit: 'beef123', url: `${SITE}/app-update/0.5.0-b20261209100000.zip` }));
  t.advance(11 * 60_000);
  assert.equal((await t.lu.check()).kind, 'downloaded');
});

await checkAsync('tela embutida com carimbo mais novo que o manifesto não baixa (D2)', async () => {
  const t = realSetup({ builtinBuiltAt: '2026-12-07T16:00:00.000Z' });
  assert.equal((await t.lu.check()).kind, 'up-to-date');
  assert.equal(t.downloads(), 0);
  const novo = realSetup({ builtinBuiltAt: '2026-12-07T15:00:00.000Z' });
  assert.equal((await novo.lu.check()).kind, 'downloaded');
});

await checkAsync('rollback do Cloudflare: manifesto com versão mais velha e commit diferente baixa e troca quando a tela em uso é um pacote baixado', async () => {
  const t = realSetup({ commit: 'bad0000' });
  t.setCurrent({ id: 'b1', version: '0.5.0-b20261208100000', status: 'success' });
  t.setManifest(raw({ version: '0.5.0-b20261207153000', commit: 'good111' }));
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded', t.calls.join(' | '));
  assert.equal(t.nextId(), 'id1');
  t.swap();
  assert.equal(t.currentId(), 'id1');
});
await checkAsync('pacote baixado e superado antes da troca é apagado; o atual, o pendente e o embutido ficam', async () => {
  const t = realSetup();
  await t.lu.check();
  t.setManifest(NEWER({ commit: 'beef123' }));
  t.advance(11 * 60_000);
  await t.lu.check();
  assert.ok(t.calls.includes('delete id1'), t.calls.join(' | '));
  assert.ok(!t.calls.includes('delete id2') && !t.calls.includes('delete builtin'), t.calls.join(' | '));
  assert.equal(t.nextId(), 'id2');
});
await checkAsync('com a tela em uso ainda não confirmada (status pending) nada é apagado', async () => {
  const t = realSetup();
  t.setCurrent({ id: 'cur', version: '0.5.0-b20261201000000', status: 'pending' });
  t.reg.set('old', { id: 'old', version: '0.5.0-b20261130000000', status: 'success' });
  t.dirs.add('old');
  await t.lu.check();
  assert.ok(!t.calls.some((c) => c.startsWith('delete')), t.calls.join(' | '));
});

// Versão visível: o manifesto traz a versão legível ("0.6.0") e o build ("0.6.0-b<carimbo>"); o app baixa e guarda pelo
// build (nome único do zip), e a tela "Sobre o app" mostra a versão legível.
await checkAsync('manifesto com "build": o download usa o build como versão do pacote', async () => {
  const build = '0.6.0-b20261214210000';
  const t = setup({ manifest: raw({ version: '0.6.0', build, url: `${SITE}/app-update/${build}.zip` }) });
  const r = await t.lu.check();
  assert.equal(r.kind, 'downloaded');
  assert.deepEqual(t.calls, ['fetch', `download ${build} ${SUM}`, 'next id-new']);
});
await checkAsync('estado de "Sobre o app" traz a versão legível (sem o carimbo do build)', async () => {
  const t = setup({ current: { id: 'b2', version: '0.6.0-b20261214210000', status: 'success' } });
  const s = await inSaoPaulo(() => t.lu.getState());
  assert.equal(s.screenRelease, '0.6.0');
  assert.equal(s.screenDate, '14/12/2026 18:00');
  assert.equal((await setup().lu.getState()).screenRelease, '');
});
