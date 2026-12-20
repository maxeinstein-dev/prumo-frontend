import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P50 ticket 10: o aviso da Caixa acumulada no celular. O servidor não manda nada ao celular: ao abrir o app a tela lê
// o backlog do GET /captures/count e passa ao plugin (CaptureReader.syncBacklog); o nativo decide (um aviso por dia,
// some abaixo do limite; testes JVM em CaptureBacklogTest.kt). Aqui: a ponte da tela e os textos do aviso em pt e en.
// Valores inventados.

console.log('\n[P50 10] aviso da Caixa acumulada no celular');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const N: any = await import(pathToFileURL(frontSrc('utils/nativeBacklog.ts')).href);

function fakePlugin(fail = false) {
  const calls: unknown[] = [];
  return {
    calls,
    syncBacklog: async (options: unknown) => {
      calls.push(options);
      if (fail) throw new Error('not implemented');
    },
  };
}

await checkAsync('ao abrir o app com a Caixa acima do limite, o plugin recebe a contagem', async () => {
  const plugin = fakePlugin();
  await N.syncBacklogToPhone(plugin, { pending: 12, oldestWaitingDays: 0, overLimit: true });
  assert.deepEqual(plugin.calls, [{ pending: 12, overLimit: true }]);
});

await checkAsync('abaixo do limite o plugin também recebe, para o aviso sumir', async () => {
  const plugin = fakePlugin();
  await N.syncBacklogToPhone(plugin, { pending: 2, oldestWaitingDays: 1, overLimit: false });
  assert.deepEqual(plugin.calls, [{ pending: 2, overLimit: false }]);
});

await checkAsync('sem plugin (navegador) ou sem backlog (servidor antigo), nada acontece', async () => {
  await N.syncBacklogToPhone(null, { pending: 12, oldestWaitingDays: 0, overLimit: true });
  const plugin = fakePlugin();
  await N.syncBacklogToPhone(plugin, null);
  await N.syncBacklogToPhone(plugin, undefined);
  assert.deepEqual(plugin.calls, []);
});

await checkAsync('APK antigo sem o método: a recusa do plugin não vira erro na tela', async () => {
  const plugin = fakePlugin(true);
  await N.syncBacklogToPhone(plugin, { pending: 12, oldestWaitingDays: 0, overLimit: true });
  assert.equal(plugin.calls.length, 1);
  await N.syncBacklogToPhone({}, { pending: 12, oldestWaitingDays: 0, overLimit: true });
});

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel: string) => readFileSync(root + rel, 'utf8');
const RES = 'android/app/src/main/res/';

function plurals(rel: string, name: string): Record<string, string> {
  const block = new RegExp(`<plurals name="${name}">([\\s\\S]*?)</plurals>`).exec(read(rel));
  assert.ok(block, `${rel} sem <plurals name="${name}">`);
  return Object.fromEntries([...block[1]!.matchAll(/<item quantity="(\w+)">([^<]*)<\/item>/g)].map((m) => [m[1]!, m[2]!]));
}

check('o título do aviso tem singular e plural, em português e inglês, com a contagem (%d)', () => {
  const pt = plurals(RES + 'values/strings.xml', 'capture_backlog_title');
  const en = plurals(RES + 'values-en/strings.xml', 'capture_backlog_title');
  for (const [lang, p] of [['pt', pt], ['en', en]] as const) {
    assert.ok(p.one?.includes('%d') && p.other?.includes('%d'), `${lang}: one/other com %d`);
  }
  assert.match(pt.other!, /^Caixa com %d capturas esperando$/);
  assert.doesNotMatch(en.one! + en.other!, /[ãõçáéíóúâêô]|Caixa|captura\b/i);
});

check('o código do aviso usa o canal que já existe e um id fixo (um aviso só, atualizado no lugar)', () => {
  const kt = read('android/app/src/main/java/dev/maxsueleinstein/prumo/capture/CaptureNotifier.kt');
  assert.match(kt, /const val BACKLOG_ID = /);
  assert.match(kt, /notify\(BACKLOG_ID,/);
  assert.match(kt, /cancel\(BACKLOG_ID\)/);
  assert.match(kt, /CaptureBacklogRule\.decide\(/);
  assert.doesNotMatch(kt, /NotificationChannel\("(?!\$)/, 'nenhum canal novo');
});
