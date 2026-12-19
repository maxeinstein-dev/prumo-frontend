import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 02: a card purchase only the bank saw (Open Finance, package 'open-finance', kind CARD_PURCHASE) arrives in
// the Caixa de capturas. The Caixa names its origin ("Banco (Open Finance)") and its kind ("Compra no cartão"); the
// form is the one of every capture. Invented values only. CAPTURE_READING_MODULE points to a changed copy (bite-checks).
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

console.log('\n[compra do banco na caixa] utils/captureReading.ts, CaptureCard, CaptureConfirmModal, demo');

const bankCard = { package: 'open-finance', parsed: { kind: 'CARD_PURCHASE', type: 'EXPENSE', amountCents: 8490, method: 'CREDIT', source: 'open-finance' } };

check('captureOrigin: a capture of the open-finance package comes from the bank; the phone apps keep their name', () => {
  L.setActiveLocale('pt-BR');
  assert.equal(R.captureOrigin('open-finance'), 'Banco (Open Finance)');
  assert.equal(inEn(() => R.captureOrigin('open-finance')), 'Bank (Open Finance)');
  assert.equal(R.captureOrigin('com.nu.production'), 'Nubank');
  assert.equal(R.captureOrigin('br.com.xp.carteira'), 'XP');
});

check('isBankCardPurchase: only a card purchase of the open-finance package (a notification of the card, or a Pix of the bank, is not)', () => {
  assert.equal(R.isBankCardPurchase(bankCard), true);
  assert.equal(R.isBankCardPurchase({ ...bankCard, package: 'com.nu.production' }), false);
  assert.equal(R.isBankCardPurchase({ ...bankCard, parsed: { ...bankCard.parsed, kind: 'PIX_OUT' } }), false);
  for (const parsed of [null, undefined, 'x', {}]) assert.equal(R.isBankCardPurchase({ package: 'open-finance', parsed }), false);
});

check('the texts exist in Portuguese and in English', () => {
  for (const key of ['appRdOriginBank', 'appCcdBankCardPurchase']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
  }
  assert.equal(pt.appCcdBankCardPurchase, 'Compra no cartão');
  assert.equal(en.appCcdBankCardPurchase, 'Card purchase');
});

check('the Caixa and the form name the origin through captureOrigin (not the raw package label)', () => {
  assert.match(read('components/captures/CaptureCard.tsx'), /captureOrigin\(item\.package(, item\.parsed)?\)/);
  assert.match(read('components/captures/CaptureCard.tsx'), /isBankCardPurchase\(item\)/);
  assert.match(read('components/captures/CaptureConfirmModal.tsx'), /captureOrigin\(item\.package(, item\.parsed)?\)/);
});

check('demo: the Caixa has a card purchase from the bank (invented), on a card of the demo, and the count follows the list', () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = (url: string, params: Record<string, string> = {}) =>
    A.handleDemoRequest({ method: 'get', url, params: { householdId: A.DEMO_HOUSEHOLD_ID, ...params } }, NOW).body.data;
  const list = get('/captures', { status: 'PENDING' });
  // P50 03 added a purchase in installments from the bank: this one is the purchase paid at once. P50 06: the items
  // "O banco mostra diferente" are about purchases already in the books, not new ones.
  const bank = list.filter((c: { package: string; parsed: { adjust?: unknown } | null; suggestion: { installments?: number | null } }) => R.isBankCardPurchase(c) && !c.suggestion.installments && !c.parsed?.adjust);
  assert.equal(bank.length, 1, 'one card purchase from the bank paid at once');
  const cards = get('/accounts').accounts.filter((a: { type: string }) => a.type === 'CREDIT').map((a: { id: string }) => a.id);
  assert.ok(cards.includes(bank[0].suggestion.accountId), 'the card is already chosen');
  assert.equal(bank[0].suggestion.type, 'EXPENSE');
  assert.equal(get('/captures/count', { status: 'PENDING' }).count, list.length);
  assert.equal(get('/captures/count', { status: 'PENDING' }).backlog.pending, list.length);
});
