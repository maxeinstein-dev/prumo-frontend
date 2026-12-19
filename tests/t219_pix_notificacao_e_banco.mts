import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 05: on the bank account, the Pix seen by the notification (or the Mercado Pago e-mail) and by the bank
// (Pluggy) is ONE capture, the notification's, with the bank data in `parsed.bank`, as the card purchase of ticket 04.
// The screen is the same: origin "Notificação + banco", the value of the bank, the warning only when the values differ.
// Invented values only.
const readingPath = process.env.CAPTURE_READING_MODULE || frontSrc('utils/captureReading.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(readingPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

console.log('\n[Pix: notificação e banco] utils/captureReading.ts, demo');

const pix = (kind: 'PIX_OUT' | 'PIX_IN', pkg = 'com.mercadopago.wallet') => ({
  package: pkg,
  parsed: {
    kind, type: kind === 'PIX_OUT' ? 'EXPENSE' : 'INCOME', amountCents: 4500, method: 'PIX', description: 'FULANO INVENTADO',
    bank: { pluggyTransactionId: 'linha-inventada', amountCents: 4500, date: '2026-12-07' },
  },
  suggestion: { type: kind === 'PIX_OUT' ? 'EXPENSE' : 'INCOME', accountId: 'acc-conta', categoryName: 'OTHER_EXPENSES', amount: 45, description: 'Fulano inventado', date: '2026-12-07T13:05:00.000Z', cardLast4: null, warning: null },
});

check('a Pix sent, a Pix received and the Mercado Pago e-mail with the bank data: origin "Notificação + banco", same value', () => {
  L.setActiveLocale('pt-BR');
  for (const item of [pix('PIX_OUT'), pix('PIX_IN'), pix('PIX_OUT', 'com.google.android.gm')]) {
    assert.equal(R.captureOrigin(item.package, item.parsed), 'Notificação + banco', item.package);
    assert.deepEqual(R.bankMergeOf(item), { notificationAmount: 45, bankAmount: 45, differs: false });
    assert.equal(R.readingOf(item).installments, null, 'a Pix has no installments');
    assert.equal(R.canConfirmInOneTap(item.suggestion), true, 'one tap still confirms a Pix');
  }
  L.setActiveLocale('en-US');
  try {
    assert.equal(R.captureOrigin('com.mercadopago.wallet', pix('PIX_IN').parsed), 'Notification + bank');
  } finally {
    L.setActiveLocale('pt-BR');
  }
});

check('demo: the Caixa has a Pix of the account that took the bank data (invented), same value, no warning', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = (url: string, params: Record<string, string> = {}) =>
    A.handleDemoRequest({ method: 'get', url, params: { householdId: A.DEMO_HOUSEHOLD_ID, ...params } }, NOW).body.data;
  const list = get('/captures', { status: 'PENDING' });
  const joined = list.filter((c: { package: string; parsed: { kind?: string } | null }) => R.bankMergeOf(c) && String(c.parsed?.kind).startsWith('PIX_'));
  assert.equal(joined.length, 1, 'one Pix of notification + bank');
  const [capture] = joined;
  assert.equal(R.captureOrigin(capture.package, capture.parsed), 'Notificação + banco');
  assert.equal(R.bankMergeOf(capture).differs, false);
  assert.equal(capture.suggestion.warning ?? null, null);
  assert.equal(capture.suggestion.categoryName, 'OTHER_EXPENSES', 'a category of the app');
  assert.equal(capture.suggestion.accountId, A.DEMO_CHECKING_ID, 'the Pix is of the checking account, not the card');
  assert.equal(get('/captures/count', { status: 'PENDING' }).count, list.length);
});

check('the screen has nothing of its own for the Pix: the card shows the origin with captureOrigin(item.package, item.parsed)', () => {
  assert.match(readFileSync(frontSrc('components/captures/CaptureCard.tsx'), 'utf-8'), /captureOrigin\(item\.package, item\.parsed\)/);
});
