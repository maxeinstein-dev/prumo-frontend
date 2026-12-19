import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 03: a purchase in installments the bank listed (Pluggy, installment 1 of N) arrives in the Caixa already in
// N installments: the total, N and the value of each one. The form opens with the installments filled in and says the
// invoice of the first one; when the bank puts it in another invoice, the form warns (nothing changes by itself). One tap
// never confirms it (it would post the whole total at once). Invented values only.
const readingPath = process.env.CAPTURE_READING_MODULE || frontSrc('utils/captureReading.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(readingPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/captureInstallments.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

console.log('\n[parcelada do banco] utils/captureReading.ts, utils/captureInstallments.ts, CaptureCard, CaptureConfirmModal, demo');

const suggestion = (over: Record<string, unknown> = {}) => ({
  type: 'EXPENSE', accountId: 'acc-card', categoryName: 'SHOPPING', amount: 300, description: 'Loja Inventada',
  date: '2026-12-07T15:00:00.000Z', cardLast4: null, warning: null, ...over,
});

check('one tap never confirms a purchase in installments (it would post the whole total at once): the form opens', () => {
  assert.equal(R.oneTapConfirmBody(suggestion(), '2026-12-08').ok, true, 'a purchase paid at once still goes in one tap');
  assert.equal(R.canConfirmInOneTap(suggestion()), true);
  assert.equal(R.oneTapConfirmBody(suggestion({ installments: 3, installmentAmount: 100 }), '2026-12-08').ok, false);
  assert.equal(R.canConfirmInOneTap(suggestion({ installments: 3 })), false);
  assert.equal(R.canConfirmInOneTap(suggestion({ installments: null })), true, 'an older server sends nothing: as before');
});

check('the form says the invoice of the first installment, and the bank one only when it is another', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(I.firstInvoiceNote({ count: 3, date: '2026-12-08', closingDay: 2, isCard: true }), '1ª parcela na fatura de janeiro de 2027.');
  assert.equal(I.firstInvoiceNote({ count: 3, date: '2026-12-01', closingDay: 2, isCard: true }), '1ª parcela na fatura de dezembro de 2026.');
  assert.equal(I.firstInvoiceNote({ count: 1, date: '2026-12-08', closingDay: 2, isCard: true }), null, 'à vista: nothing to say');
  assert.equal(I.firstInvoiceNote({ count: 3, date: '2026-12-08', closingDay: 2, isCard: false }), null, 'no card: no invoice');
  assert.equal(I.bankInvoiceNote('2027-02', 3), 'O banco põe a 1ª parcela na fatura de fevereiro de 2027. Confira a data da compra.');
  assert.equal(I.bankInvoiceNote(null, 3), null);
  assert.equal(I.bankInvoiceNote(undefined, 3), null);
  assert.equal(I.bankInvoiceNote('2027-02', 1), null, 'turned into à vista: the bank bill of the installment no longer applies');
  assert.equal(inEn(() => I.firstInvoiceNote({ count: 3, date: '2026-12-08', closingDay: 2, isCard: true })), '1st installment on the January 2027 bill.');
  assert.equal(inEn(() => I.bankInvoiceNote('2027-02', 3)), 'The bank puts the 1st installment on the February 2027 bill. Check the purchase date.');
});

check('the texts exist in Portuguese and in English', () => {
  for (const key of ['appCcmFirstInvoice', 'appCcmBankFirstInvoice', 'appCcdBankCardPurchaseIn']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
  }
  assert.equal(pt.appCcdBankCardPurchaseIn, 'Compra no cartão em {n}x');
  assert.equal(en.appCcdBankCardPurchaseIn, 'Card purchase in {n}x');
});

check('the Caixa names the purchase "em Nx" and the form shows both notes', () => {
  assert.match(read('components/captures/CaptureCard.tsx'), /appCcdBankCardPurchaseIn/);
  const modal = read('components/captures/CaptureConfirmModal.tsx');
  assert.match(modal, /firstInvoiceNote\(/);
  assert.match(modal, /bankInvoiceNote\(item\.suggestion\.bankInvoiceMonth/);
});

check('demo: the Caixa has a purchase in installments from the bank (invented), on the demo card, in 3x with the total', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = (url: string, params: Record<string, string> = {}) =>
    A.handleDemoRequest({ method: 'get', url, params: { householdId: A.DEMO_HOUSEHOLD_ID, ...params } }, NOW).body.data;
  const list = get('/captures', { status: 'PENDING' });
  // P50 06: the item "O banco mostra diferente" in 2x is about a purchase already in the books, not a new one
  const series = list.filter((c: { package: string; parsed: { adjust?: unknown } | null; suggestion: { installments?: number } }) => R.isBankCardPurchase(c) && c.suggestion.installments && !c.parsed?.adjust);
  assert.equal(series.length, 1, 'one purchase in installments from the bank');
  const [capture] = series;
  assert.equal(capture.suggestion.installments, 3);
  assert.equal(capture.suggestion.amount, Math.round(capture.suggestion.installmentAmount * 3 * 100) / 100, 'the amount is the total');
  assert.equal(R.readingOf(capture).installments, 3, 'the form opens in 3x');
  assert.match(capture.suggestion.bankInvoiceMonth, /^\d{4}-\d{2}$/, 'the demo shows the bank warning');
  const cards = get('/accounts').accounts.filter((a: { type: string }) => a.type === 'CREDIT').map((a: { id: string }) => a.id);
  assert.ok(cards.includes(capture.suggestion.accountId), 'the card is already chosen');
  assert.equal(get('/captures/count', { status: 'PENDING' }).count, list.length);
});
