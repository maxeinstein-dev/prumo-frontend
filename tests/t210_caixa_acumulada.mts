import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 01: when the Caixa de capturas "acumulou" (the server says so in GET /captures/count, field `backlog`), the
// Início and the Extrato show one line that opens the Caixa. With the backlog under the limit, or a server that does not
// send it yet, nothing shows. Invented values only. HOME_MOBILE_MODULE points to a changed copy (bite-checks).
const homePath = process.env.HOME_MOBILE_MODULE || frontSrc('utils/homeMobile.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(homePath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const T: any = await import(pathToFileURL(frontSrc('utils/homeTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;

console.log('\n[caixa acumulada] utils/homeMobile.ts, BankNoticeStrip, demo');

const over = { pending: 3, oldestWaitingDays: 3, overLimit: true };

check('parseCaptureBacklog: reads the backlog of the server; a missing or broken one is null (old server: nothing shows)', () => {
  assert.deepEqual(H.parseCaptureBacklog(over), over);
  assert.deepEqual(H.parseCaptureBacklog({ pending: 0, oldestWaitingDays: null, overLimit: false }), { pending: 0, oldestWaitingDays: null, overLimit: false });
  for (const bad of [undefined, null, 'x', {}, { pending: 3 }, { pending: '3', oldestWaitingDays: 3, overLimit: true }, { pending: 3, oldestWaitingDays: 3, overLimit: 'yes' }]) {
    assert.equal(H.parseCaptureBacklog(bad), null, JSON.stringify(bad));
  }
});

check('captureBacklogStrip: over the limit, one line to the Caixa with one number; the age opens with the "i"', () => {
  const strip = H.captureBacklogStrip(over);
  assert.ok(strip, 'a strip over the limit');
  assert.equal(strip.id, 'captureBacklog');
  assert.equal(strip.title, 'Caixa com 3 capturas esperando');
  assert.equal(strip.subtitle, 'A mais antiga espera há 3 dias');
  assert.equal(strip.to, '/app/captures');
  assert.equal((strip.title.match(/\d+/g) ?? []).length, 1, 'one number on the line');
  assert.equal(H.captureBacklogStrip({ pending: 1, oldestWaitingDays: 4, overLimit: true }).title, 'Caixa com 1 captura esperando');
  assert.equal(H.captureBacklogStrip({ pending: 12, oldestWaitingDays: 0, overLimit: true }).subtitle, 'A mais antiga chegou hoje');
  assert.equal(H.captureBacklogStrip({ pending: 10, oldestWaitingDays: 1, overLimit: true }).subtitle, 'A mais antiga espera há 1 dia');
});

check('captureBacklogStrip: under the limit, an empty Caixa or no backlog (old server): no line', () => {
  assert.equal(H.captureBacklogStrip({ pending: 9, oldestWaitingDays: 1, overLimit: false }), null);
  assert.equal(H.captureBacklogStrip({ pending: 0, oldestWaitingDays: null, overLimit: false }), null);
  assert.equal(H.captureBacklogStrip(null), null);
  assert.equal(H.captureBacklogStrip(undefined), null);
});

check('captureBacklogStrip: in English, from the translations', () => {
  const strip = H.captureBacklogStrip(over, T.homeTx(en));
  assert.equal(strip.title, 'Capture box: 3 captures waiting');
  assert.equal(strip.subtitle, 'The oldest has been waiting for 3 days');
  for (const key of ['homeBacklogTitleOne', 'homeBacklogTitleOther', 'homeBacklogOldestToday', 'homeBacklogOldestOne', 'homeBacklogOldestOther', 'homeBacklogAbout']) {
    assert.equal(typeof en[key], 'string', `en-US ${key}`);
    assert.equal(pt[key], T.HOME_TEXTS_PT[key], `pt-BR ${key}`);
  }
});

check('the Início and the Extrato draw the line of the Caixa (phone and desktop: the same components)', () => {
  const strip = read('components/BankNoticeStrip.tsx');
  assert.match(strip, /export function CaptureBacklogStrip/);
  assert.match(strip, /useCaptureBacklog\(/);
  assert.match(strip, /captureBacklogStrip\(/);
  assert.match(read('components/home/MobileHome.tsx'), /<CaptureBacklogStrip\b/);
  assert.match(read('components/transactions/MobileExtrato.tsx'), /<CaptureBacklogStrip\b/);
});

check('useCaptureBacklog reads `backlog` of GET /captures/count, in the same query as the count (a confirm refreshes both)', () => {
  const hooks = read('hooks/api/useCaptures.ts');
  assert.match(hooks, /export function useCaptureBacklog/);
  assert.match(hooks, /parseCaptureBacklog\(/);
});

check('demo: /captures/count answers a backlog over the limit (the example capture arrived days ago); the count is the same', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const res = A.handleDemoRequest({ method: 'get', url: '/captures/count', params: { status: 'PENDING', householdId: A.DEMO_HOUSEHOLD_ID } }, NOW);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.count, 8); // P50 02: + a card purchase from the bank; P50 03: + one in 3x; P50 04: + notification + bank; P50 05: + a Pix of e-mail + bank; P50 07: + a refund from the bank; P50 06: + two "O banco mostra diferente"
  const backlog = H.parseCaptureBacklog(res.body.data.backlog);
  assert.ok(backlog, 'the demo sends a backlog');
  assert.equal(backlog.pending, 8);
  assert.equal(backlog.overLimit, true);
  assert.ok(backlog.oldestWaitingDays > 2);
  const list = A.handleDemoRequest({ method: 'get', url: '/captures', params: { status: 'PENDING', householdId: A.DEMO_HOUSEHOLD_ID } }, NOW).body.data;
  const days = Math.floor((NOW.getTime() - new Date(list[0].postedAt).getTime()) / 86_400_000);
  assert.equal(backlog.oldestWaitingDays, days, 'the age matches the example capture');
});
