import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 04: the same card purchase seen by the phone notification and by the bank (Pluggy) is ONE capture in the
// Caixa: the notification's, with the bank data in `parsed.bank`. Its origin is "Notificação + banco"; value and
// installments come from the bank (the server's suggestion); when the bank has another value, the capture warns ("o banco
// registrou outro valor") and the tap shows the two values. One number per card (P47). Invented values only.
const readingPath = process.env.CAPTURE_READING_MODULE || frontSrc('utils/captureReading.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(readingPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

console.log('\n[notificação e banco] utils/captureReading.ts, CaptureCard, CaptureConfirmModal, demo');

const bank = (over: Record<string, unknown> = {}) => ({ pluggyTransactionId: 'linha-inventada', amountCents: 6140, date: '2026-12-07', ...over });
const merged = (parsedOver: Record<string, unknown> = {}, suggestionOver: Record<string, unknown> = {}) => ({
  package: 'com.nu.production',
  parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 5990, merchant: 'FARMACIA INVENTADA', warning: 'BANK_VALUE_DIFFERS', bank: bank(), ...parsedOver },
  suggestion: { type: 'EXPENSE', accountId: 'acc-card', categoryName: 'HEALTH', amount: 61.4, description: 'Farmácia inventada', date: '2026-12-07T15:05:00.000Z', cardLast4: '1234', warning: 'BANK_VALUE_DIFFERS', ...suggestionOver },
});

check('a notification that took the bank data: both values, and whether they differ', () => {
  assert.deepEqual(R.bankMergeOf(merged()), { notificationAmount: 59.9, bankAmount: 61.4, differs: true });
  assert.deepEqual(R.bankMergeOf(merged({ amountCents: 6140, warning: undefined })), { notificationAmount: 61.4, bankAmount: 61.4, differs: false });
  // A notification of one installment of a purchase in 3x is not another value
  assert.equal(R.bankMergeOf(merged({ amountCents: 10000, bank: bank({ amountCents: 30000, installments: 3, installmentAmountCents: 10000 }) })).differs, false);
  assert.equal(R.bankMergeOf({ package: 'com.nu.production', parsed: { kind: 'CARD_PURCHASE', amountCents: 5990 } }), null, 'no bank data');
  assert.equal(R.bankMergeOf({ package: 'com.nu.production', parsed: { bank: { amountCents: 'x' } } }), null, 'bank data of the wrong shape');
  assert.equal(R.bankMergeOf({ package: 'open-finance', parsed: { bank: bank() } }), null, 'a bank draft is the bank itself');
});

check('origin "Notificação + banco"; the warning "o banco registrou outro valor", in Portuguese and in English', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(R.captureOrigin('com.nu.production', merged().parsed), 'Notificação + banco');
  assert.equal(R.captureOrigin('open-finance', {}), 'Banco (Open Finance)');
  assert.equal(R.captureOrigin('com.nu.production', { kind: 'CARD_PURCHASE' }), R.captureOrigin('com.nu.production'));
  assert.equal(R.readingOf(merged()).warning, 'BANK_VALUE_DIFFERS');
  assert.equal(R.warningText('BANK_VALUE_DIFFERS'), 'O banco registrou outro valor');
  assert.equal(inEn(() => R.warningText('BANK_VALUE_DIFFERS')), 'The bank recorded another value');
  assert.equal(inEn(() => R.captureOrigin('com.nu.production', merged().parsed)), 'Notification + bank');
  assert.equal(R.warningText('POSSIBLE_OWN_TRANSFER'), 'Pode ser transferência entre suas contas', 'the other warning is unchanged');
});

check('the installments come from the bank: the form opens in Nx and one tap never confirms it', () => {
  const series = merged(
    { amountCents: 30000, warning: undefined, bank: bank({ amountCents: 30000, installments: 3, installmentAmountCents: 10000 }) },
    { amount: 300, warning: null, installments: 3, installmentAmount: 100 },
  );
  assert.equal(R.readingOf(series).installments, 3);
  assert.equal(R.canConfirmInOneTap(series.suggestion), false);
  assert.equal(R.readingOf(merged()).amount, 61.4, 'the value of the row is the bank one (the server suggestion)');
});

check('the texts exist in Portuguese and in English', () => {
  for (const key of ['appRdWarnBankValue', 'appRdOriginNotifBank', 'appCcdNotifAmount', 'appCcdBankAmount', 'appCcmWarnBankValue']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
  }
});

check('the Caixa shows the two values only on the tap, and the form warns with both', () => {
  const card = read('components/captures/CaptureCard.tsx');
  assert.match(card, /bankMergeOf\(item\)/);
  assert.match(card, /appCcdNotifAmount/);
  assert.match(card, /captureOrigin\(item\.package, item\.parsed\)/);
  const modal = read('components/captures/CaptureConfirmModal.tsx');
  assert.match(modal, /appCcmWarnBankValue/);
  assert.match(modal, /captureOrigin\(item\.package, item\.parsed\)/);
});

check('demo: the Caixa has a notification that took the bank data (invented), with another value and the warning', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = (url: string, params: Record<string, string> = {}) =>
    A.handleDemoRequest({ method: 'get', url, params: { householdId: A.DEMO_HOUSEHOLD_ID, ...params } }, NOW).body.data;
  const list = get('/captures', { status: 'PENDING' });
  const joined = list.filter((c: { package: string; parsed: { kind?: string } | null }) => R.bankMergeOf(c) && c.parsed?.kind === 'CARD_PURCHASE');
  assert.equal(joined.length, 1, 'one card purchase of notification + bank (P50 05 adds a Pix)');
  const [capture] = joined;
  assert.equal(R.bankMergeOf(capture).differs, true);
  assert.equal(capture.suggestion.warning, 'BANK_VALUE_DIFFERS');
  assert.equal(capture.suggestion.amount, R.bankMergeOf(capture).bankAmount, 'the suggestion takes the bank value');
  assert.equal(get('/captures/count', { status: 'PENDING' }).count, list.length);
});
