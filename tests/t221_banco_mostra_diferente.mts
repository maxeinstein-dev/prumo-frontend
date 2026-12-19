import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 06: a purchase Prumo already has (confirmed from a notification, or typed by hand) that the bank shows in
// installments or with another value comes to the Caixa as the item "O banco mostra diferente" (`parsed.adjust`). It is
// never confirmed as a new purchase: "Virar parcelada em Nx" (the preview of P48 04) or "Usar o valor do banco" sends
// POST /captures/:id/apply-adjust { action: 'apply' }, "Deixar como está" sends { action: 'keep' }. Invented values only.
const adjustPath = process.env.CAPTURE_ADJUST_MODULE || frontSrc('utils/captureAdjust.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(adjustPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/captureReading.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;

console.log('\n[banco mostra diferente] utils/captureAdjust.ts, CaptureCard, BankAdjustDialog, demo');

const prumo = { amountCents: 24000, date: '2026-12-08', description: 'Loja Exemplo' };
const installments = (over: Record<string, unknown> = {}) => ({ transactionId: 'compra-1', kind: 'INSTALLMENTS', installments: 2, prumo, ...over });
const amount = (over: Record<string, unknown> = {}) => ({ transactionId: 'compra-2', kind: 'AMOUNT', bankAmountCents: 5370, prumo: { ...prumo, amountCents: 5000 }, ...over });

check('the fix is read from the capture; a reading of the wrong shape is no item', () => {
  assert.deepEqual(M.captureAdjustOf({ kind: 'CARD_PURCHASE', adjust: installments() }), { transactionId: 'compra-1', kind: 'INSTALLMENTS', installments: 2, bankAmountCents: null, blocked: null, prumo });
  assert.deepEqual(M.captureAdjustOf({ adjust: amount({ blocked: 'split' }) }), { transactionId: 'compra-2', kind: 'AMOUNT', installments: null, bankAmountCents: 5370, blocked: 'split', prumo: { ...prumo, amountCents: 5000 } });
  assert.equal(M.captureAdjustOf({ adjust: installments({ installments: 1 }) }), null, 'one installment is no fix');
  assert.equal(M.captureAdjustOf({ adjust: amount({ bankAmountCents: '53,70' }) }), null);
  assert.equal(M.captureAdjustOf({ adjust: { kind: 'OTHER', transactionId: 'x' } }), null);
  assert.equal(M.captureAdjustOf({ adjust: installments({ transactionId: '' }) }), null);
  assert.equal(M.captureAdjustOf({ kind: 'CARD_PURCHASE' }), null);
  assert.equal(M.captureAdjustOf(null), null);
  // An item from a server that does not send what Prumo had still works (the screen shows only the bank side)
  assert.equal(M.captureAdjustOf({ adjust: installments({ prumo: undefined }) }).prumo, null);
});

check('the bodies of the route: apply (with the paid invoices only when confirmed) and keep', () => {
  assert.equal(M.applyAdjustPath('cap-1'), '/captures/cap-1/apply-adjust');
  assert.deepEqual(M.applyAdjustBody('apply'), { action: 'apply' });
  assert.deepEqual(M.applyAdjustBody('apply', true), { action: 'apply', acknowledgePaidInvoices: true });
  assert.deepEqual(M.applyAdjustBody('keep', true), { action: 'keep' }, 'keeping never carries the confirmation');
});

check('the main action: "Virar parcelada em Nx", "Usar o valor do banco", or none when the purchase cannot take the bank value', () => {
  assert.deepEqual(M.adjustAction(M.captureAdjustOf({ adjust: installments({ installments: 3 }) })), { key: 'appBadApplyInstallments', vars: { n: 3 } });
  assert.deepEqual(M.adjustAction(M.captureAdjustOf({ adjust: amount() })), { key: 'appBadApplyAmount', vars: {} });
  assert.equal(M.adjustAction(M.captureAdjustOf({ adjust: amount({ blocked: 'recurrence' }) })), null);
});

check('the item never goes in one tap, nor through the confirm form (it is not a new purchase)', () => {
  const item = { package: 'open-finance', parsed: { kind: 'CARD_PURCHASE', adjust: installments() } };
  assert.equal(M.isBankAdjust(item), true);
  assert.equal(M.isBankAdjust({ package: 'open-finance', parsed: { kind: 'CARD_PURCHASE' } }), false);
  assert.equal(typeof R.readingOf, 'function');
});

check('texts in Portuguese and English', () => {
  for (const key of ['appBadLabel', 'appBadApplyInstallments', 'appBadApplyAmount', 'appBadKeep', 'appBadPrumoHas', 'appBadBankSays', 'appBadBlocked', 'appBadApplied', 'appBadKept']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
    assert.notEqual(pt[key], en[key], `en ${key} is translated`);
  }
  assert.equal(pt.appBadLabel, 'O banco mostra diferente');
  assert.equal(pt.appBadApplyInstallments, 'Virar parcelada em {n}x');
  assert.equal(pt.appBadKeep, 'Deixar como está');
  for (const code of ['CAPTURE_IS_ADJUST', 'CAPTURE_NOT_ADJUST', 'CAPTURE_ADJUST_BLOCKED']) {
    assert.equal(typeof pt[`err_${code}`], 'string', `pt err_${code}`);
    assert.equal(typeof en[`err_${code}`], 'string', `en err_${code}`);
  }
});

check('the demo has one item of installments and one of value; the preview answers, applying is refused like every write', () => {
  const NOW = new Date('2026-12-19T12:00:00.000Z');
  const ask = (method: string, url: string, data?: unknown) => A.handleDemoRequest({ method, url, params: { householdId: A.DEMO_HOUSEHOLD_ID }, data }, NOW);
  const list = ask('get', '/captures').body.data as Array<{ id: string; package: string; parsed: Record<string, unknown> }>;
  const adjusts = list.filter((c) => M.isBankAdjust(c));
  assert.deepEqual(adjusts.map((c) => M.captureAdjustOf(c.parsed).kind).sort(), ['AMOUNT', 'INSTALLMENTS']);
  const inTwo = M.captureAdjustOf(adjusts.find((c) => M.captureAdjustOf(c.parsed).kind === 'INSTALLMENTS')!.parsed);
  const preview = ask('put', `/transactions/${inTwo.transactionId}/installment-plan`, { installments: inTwo.installments, preview: true });
  assert.equal(preview.status, 200, JSON.stringify(preview.body).slice(0, 200));
  assert.equal(preview.body.data.rows.length, inTwo.installments);
  assert.equal(Math.round(preview.body.data.total * 100), inTwo.prumo.amountCents, 'the purchase of the demo is the one the item names');
  const kept = ask('post', `/captures/${adjusts[0]!.id}/apply-adjust`, { action: 'keep' });
  assert.equal(kept.status, 403);
});
