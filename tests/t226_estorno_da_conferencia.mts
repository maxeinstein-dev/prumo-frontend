import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 12: "Lançar o estorno" of the card OFX check records the credit linked to its purchase. The refund item reads
// the probable purchase (`check.missing[].refund`, the rule of the refund captures of P50 07): with one candidate it says
// "Estorno de: <compra>, <data>" and the button sends `refundOf` with it; with several, nothing is picked and the button
// opens the choice (the candidates and "Sem compra de origem"); a server before P50 12 (no `refund`) records it loose, as
// before. CARD_OFX_CHECK_MODULE points to an altered copy of the module (sabotage). Invented values only.
console.log('\n[estorno da conferência] utils/cardOfxCheck.ts: compra de origem do item de estorno e o pedido vinculado');

const modPath = process.env.CARD_OFX_CHECK_MODULE || frontSrc('utils/cardOfxCheck.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let C: any = null;
try {
  C = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/cardOfxCheck.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('demo/demoCardOfxCheck.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const W: any = await import(pathToFileURL(frontSrc('demo/demoData.ts')).href);
const need = (...names: string[]) =>
  assert.ok(C && names.every((name) => typeof C[name] === 'function'), `utils/cardOfxCheck.ts não exporta ${names.join(', ')}`);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };

const purchase = (id: string, date: string, amountCents: number) => ({ transactionId: id, description: 'Streaming Ficticio', date, amountCents, categoryName: 'ENTERTAINMENT' });
const ONE = purchase('compra-1', '2026-09-10', 3990);
const OTHER = purchase('compra-2', '2026-08-10', 3990);

function makePreview(refund: unknown) {
  const credit = {
    ref: 'ofx:E1:00000001', fitid: 'E1', date: '2026-09-20', amount: 39.9, type: 'INCOME', kind: 'refund', memo: 'Estorno de Streaming Ficticio',
    merchant: 'Estorno de Streaming Ficticio', installment: null, status: 'proposed', group: 'create|ofx:E1:00000001|',
  };
  const buy = {
    ref: 'ofx:E2:00000002', fitid: 'E2', date: '2026-09-21', amount: 12.34, type: 'EXPENSE', kind: 'purchase', memo: 'Banca Inventada',
    merchant: 'Banca Inventada', installment: null, status: 'proposed', group: 'create|ofx:E2:00000002|',
  };
  const proposal = (group: string, ref: string) => ({ group, kind: 'create', refs: [ref], defaultSelected: false, suggested: true, ambiguous: false, target: null, result: null, futureInstallments: 0 });
  return {
    accountId: 'card-1', householdId: 'hh-1', month: { year: 2026, month: 10 }, monthKey: '2026-10', monthSource: 'statement',
    period: { start: '2026-09-02', end: '2026-10-02' }, ofxTotal: -27.56, ledgerBalance: null, lines: [credit, buy],
    proposals: [proposal(credit.group, credit.ref), proposal(buy.group, buy.ref)], sheetOnly: [], payment: null, categoryMap: [],
    totals: { lines: 2, reconciled: 0, proposals: 2, create: 2, sheetOnly: 0 }, warnings: [],
    check: {
      matched: [],
      missing: [
        { group: credit.group, kind: 'create', refs: [credit.ref], action: 'create', fix: null, ...(refund === undefined ? {} : { refund }) },
        { group: buy.group, kind: 'create', refs: [buy.ref], action: 'create', fix: null },
      ],
      extra: [], statementTotal: -27.56, prumoTotal: 0,
    },
  };
}
const NO_IDS = { INCOME: new Set<string>(), EXPENSE: new Set<string>() };
const refundItemOf = (view: { missing: Array<{ actions: string[] }> }) => view.missing.find((item) => item.actions.includes('refund'))!;

check('one candidate: the item reads it and says "Estorno de: <compra>, <data>" (pt and en)', () => {
  need('buildCheckView', 'refundOfLabel');
  const item = refundItemOf(C.buildCheckView(makePreview({ origin: ONE, candidates: [ONE] })));
  assert.deepEqual(item.refund, { origin: ONE, options: [ONE] });
  assert.equal(C.refundOfLabel(ONE), 'Estorno de: Streaming Ficticio, 10/09/2026');
  assert.equal(inEn(() => C.refundOfLabel(ONE)), 'Refund of: Streaming Ficticio, 09/10/2026');
});

check('one candidate: "Lançar o estorno" sends refundOf with the purchase, the group alone', () => {
  need('buildCheckView', 'checkCorrectionRequest', 'refundPick');
  const preview = makePreview({ origin: ONE, candidates: [ONE] });
  const item = refundItemOf(C.buildCheckView(preview));
  assert.equal(C.refundPick(item), 'compra-1');
  const body = C.checkCorrectionRequest(preview, item, 'refund', {}, NO_IDS, { refundOfTransactionId: C.refundPick(item) });
  assert.deepEqual(body.selectedGroups, [item.group]);
  assert.deepEqual(body.refundOf, [{ group: item.group, transactionId: 'compra-1' }]);
});

check('two candidates: the preview picks none, the button opens the choice (the candidates and "Sem compra de origem")', () => {
  need('buildCheckView', 'refundPick', 'refundNeedsChoice', 'checkCorrectionRequest');
  const preview = makePreview({ origin: null, candidates: [ONE, OTHER] });
  const item = refundItemOf(C.buildCheckView(preview));
  assert.equal(C.refundPick(item), null, 'no purchase is picked for the user');
  assert.equal(C.refundNeedsChoice(item), true);
  assert.deepEqual(item.refund.options.map((o: { transactionId: string }) => o.transactionId), ['compra-1', 'compra-2']);
  // The user picks the second one, or none.
  const picked = C.checkCorrectionRequest(preview, item, 'refund', {}, NO_IDS, { refundOfTransactionId: 'compra-2' });
  assert.deepEqual(picked.refundOf, [{ group: item.group, transactionId: 'compra-2' }]);
  const none = C.checkCorrectionRequest(preview, item, 'refund', {}, NO_IDS, { refundOfTransactionId: null });
  assert.equal('refundOf' in none, false, '"Sem compra de origem" sends the body without the field');
  assert.equal(C.refundNeedsChoice(refundItemOf(C.buildCheckView(makePreview({ origin: ONE, candidates: [ONE, OTHER] })))), false, 'with an origin the button records at once');
});

check('no candidate (the purchase is a line of the file, say) and a server before P50 12: recorded loose, as before', () => {
  need('buildCheckView', 'refundPick', 'refundNeedsChoice', 'checkCorrectionRequest');
  for (const refund of [{ origin: null, candidates: [] }, undefined]) {
    const preview = makePreview(refund);
    const item = refundItemOf(C.buildCheckView(preview));
    assert.equal(C.refundPick(item), null);
    assert.equal(C.refundNeedsChoice(item), false);
    const body = C.checkCorrectionRequest(preview, item, 'refund', {}, NO_IDS);
    assert.equal('refundOf' in body, false);
  }
  // A link only on the refund button.
  const preview = makePreview({ origin: ONE, candidates: [ONE] });
  const other = C.buildCheckView(preview).missing.find((i: { actions: string[] }) => i.actions.includes('create'));
  assert.equal('refundOf' in C.checkCorrectionRequest(preview, other, 'create', {}, NO_IDS, { refundOfTransactionId: 'compra-1' }), false);
});

check('a reading that is not a purchase is left out (no id, no amount)', () => {
  need('buildCheckView');
  const item = refundItemOf(C.buildCheckView(makePreview({ origin: { transactionId: '', amountCents: 10 }, candidates: [{ description: 'x' }, ONE] })));
  assert.deepEqual(item.refund, { origin: null, options: [ONE] });
});

check('/demo: the invented check has a refund with "Estorno de" and another with the choice', () => {
  need('buildCheckView', 'refundPick', 'refundNeedsChoice');
  const view = C.buildCheckView(D.demoCardOfxCheckPreview(W.buildWorld(new Date('2026-12-19T12:00:00Z'))));
  const refunds = view.missing.filter((i: { actions: string[] }) => i.actions.includes('refund'));
  assert.ok(refunds.some((i: unknown) => C.refundPick(i) !== null), 'one with the purchase read');
  assert.ok(refunds.some((i: unknown) => C.refundNeedsChoice(i)), 'one with the choice');
});

check('the texts are in importTexts with the English (t116), and the panel shows them', () => {
  const texts = read('utils/importTexts.ts');
  const en = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;
  const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
  for (const key of ['impCheckRefundOf', 'impCheckRefundPick', 'impCheckRefundNone', 'impCheckRefundChange']) {
    assert.ok(texts.includes(`${key}:`), `${key} in importTexts.ts`);
    assert.ok(en[key] && pt[key], `${key} in pt-BR.json and en-US.json`);
  }
  const panel = read('components/CardOfxCheckPanel.tsx');
  assert.ok(panel.includes('refundOfLabel') && panel.includes('impCheckRefundNone'), 'the panel shows the purchase and the choice');
  assert.ok(panel.includes('error'), 'the panel shows the refusal on the item');
});
