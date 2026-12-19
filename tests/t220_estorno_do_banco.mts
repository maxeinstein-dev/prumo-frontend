import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 07: a refund the bank lists on the card ("Estorno de <loja>") comes to the Caixa as a capture of kind REFUND
// already pointing to the probable purchase (`parsed.refundOf`, only when the server found exactly one) and with the
// purchases the user may pick instead (`parsed.refundCandidates`). The form shows "Estorno de", lets the user change or
// take it out, and confirming sends `refundOfTransactionId` (the link of P48 01). Invented values only.
const refundPath = process.env.CAPTURE_REFUND_MODULE || frontSrc('utils/captureRefund.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(refundPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

console.log('\n[estorno do banco] utils/captureRefund.ts, CaptureCard, CaptureConfirmModal, demo');

const origin = (over: Record<string, unknown> = {}) => ({ transactionId: 'compra-1', description: 'Streaming Exemplo', date: '2026-11-28', amountCents: 3990, categoryName: 'SUBSCRIPTIONS', ...over });
const refundItem = (parsedOver: Record<string, unknown> = {}) => ({
  package: 'open-finance',
  parsed: { kind: 'REFUND', type: 'INCOME', amountCents: 3990, description: 'Estorno de Streaming Exemplo', refundOf: origin(), refundCandidates: [origin()], ...parsedOver },
});

check('the origin and the candidates are read from the capture; fields of the wrong shape are dropped', () => {
  assert.deepEqual(R.refundOriginOf(refundItem().parsed), origin());
  assert.equal(R.refundOriginOf(refundItem({ refundOf: null }).parsed), null);
  assert.equal(R.refundOriginOf(refundItem({ refundOf: { transactionId: '' } }).parsed), null);
  assert.equal(R.refundOriginOf(refundItem({ kind: 'CARD_PURCHASE' }).parsed), null, 'only a refund has an origin');
  assert.equal(R.refundOriginOf(null), null);
  const two = refundItem({ refundOf: null, refundCandidates: [origin(), origin({ transactionId: 'compra-2', date: '2026-10-28' }), { transactionId: 7 }] });
  assert.deepEqual(R.refundOptionsOf(two.parsed).map((o: { transactionId: string }) => o.transactionId), ['compra-1', 'compra-2']);
  // An origin missing from the list (an older reading) is still offered, first
  assert.deepEqual(R.refundOptionsOf(refundItem({ refundCandidates: [] }).parsed).map((o: { transactionId: string }) => o.transactionId), ['compra-1']);
  assert.deepEqual(R.refundOptionsOf({ kind: 'REFUND' }), [], 'a notification read before P50 07 has none');
});

check('a refund with a purchase to show never goes in one tap: the form opens with "Estorno de"', () => {
  assert.equal(R.refundNeedsForm(refundItem()), true);
  assert.equal(R.refundNeedsForm(refundItem({ refundOf: null, refundCandidates: [origin()] })), true);
  assert.equal(R.refundNeedsForm(refundItem({ refundOf: null, refundCandidates: [] })), false, 'nothing to choose: as before');
  assert.equal(R.refundNeedsForm({ package: 'com.nu.production', parsed: { kind: 'CARD_PURCHASE' } }), false);
});

check('the body sends refundOfTransactionId only for a refund that is still a refund (an income) and has an origin', () => {
  const body = { type: 'INCOME', accountId: 'acc-card', categoryName: 'SUBSCRIPTIONS', amount: 39.9, date: '2026-12-08', paid: true };
  assert.deepEqual(R.withRefundOrigin(body, { refund: true, originId: 'compra-1' }), { ...body, refundOfTransactionId: 'compra-1' });
  assert.deepEqual(R.withRefundOrigin(body, { refund: true, originId: null }), body, 'taken out: the field is not sent');
  assert.deepEqual(R.withRefundOrigin({ ...body, type: 'EXPENSE' }, { refund: true, originId: 'compra-1' }), { ...body, type: 'EXPENSE' }, 'turned into an expense: no link');
  assert.deepEqual(R.withRefundOrigin(body, { refund: false, originId: 'compra-1' }), body, 'not a refund capture');
});

check('the category of the purchase opens the form when the server suggests none', () => {
  assert.equal(R.refundCategory(refundItem().parsed, ''), 'SUBSCRIPTIONS');
  assert.equal(R.refundCategory(refundItem().parsed, 'FOOD'), 'FOOD', 'a suggested category stays');
  assert.equal(R.refundCategory(refundItem({ refundOf: null }).parsed, ''), '');
});

check('"Estorno de: <compra>, <data>" in Portuguese and in English', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(R.refundOriginText(origin()), 'Streaming Exemplo, 28/11/2026');
  assert.equal(inEn(() => R.refundOriginText(origin())), 'Streaming Exemplo, 11/28/2026');
  assert.match(R.refundOptionText(origin()), /^Streaming Exemplo, 28\/11\/2026 · R\$\s?39,90$/);
  for (const key of ['appCcdRefundOf', 'appCcmRefundOf', 'appCcmRefundNone', 'appCcdRefund']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
  }
  assert.equal(pt.appCcdRefundOf, 'Estorno de');
  assert.equal(en.appCcdRefundOf, 'Refund of');
});

check('the card and the form use the reading (no second copy of the rule in the components)', () => {
  const card = read('components/captures/CaptureCard.tsx');
  const modal = read('components/captures/CaptureConfirmModal.tsx');
  assert.match(card, /refundOriginOf\(/);
  assert.match(card, /refundNeedsForm\(/);
  assert.match(modal, /withRefundOrigin\(/);
  assert.match(modal, /refundOptionsOf\(/);
  for (const file of ['components/transactions/MobileCaptureBox.tsx', 'pages/Captures.tsx']) assert.match(read(file), /refundNeedsForm\(/, file);
});

check('/demo: a refund from the bank, invented, already linked to a purchase of the demo', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = (url: string, params: Record<string, string> = {}) =>
    A.handleDemoRequest({ method: 'get', url, params: { householdId: A.DEMO_HOUSEHOLD_ID, ...params } }, NOW).body.data;
  const items = get('/captures', { status: 'PENDING' }) as Array<{ package: string; parsed: Record<string, unknown> | null }>;
  const refund = items.find((c) => c.package === 'open-finance' && c.parsed?.kind === 'REFUND');
  assert.ok(refund, 'the demo has a refund from the bank');
  const of = R.refundOriginOf(refund!.parsed);
  assert.ok(of, 'already linked');
  const detail = A.handleDemoRequest({ method: 'get', url: `/transactions/${of.transactionId}`, params: { householdId: A.DEMO_HOUSEHOLD_ID } }, NOW);
  assert.equal(detail.status, 200, 'the purchase is one of the demo');
  assert.equal(detail.body.data.type, 'EXPENSE');
});
