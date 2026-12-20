import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P50 ticket 14: the installments as the bank charges them. A purchase in cash of 57,99 that the bank charges 2 x 29,00
// becomes two installments of 29,00 (total 58,00): PUT /transactions/:id/installment-plan carries `installmentAmountCents`,
// the preview says the total before and after, and a change over 5 cents per installment asks a second confirmation
// (`acknowledgeTotalChange`). Three paths: the item "O banco mostra diferente", the card OFX check and the edit form.
// Invented values only.
const planPath = process.env.INSTALLMENT_PLAN_MODULE || frontSrc('utils/installmentPlan.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(planPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(frontSrc('utils/captureAdjust.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(frontSrc('utils/cardOfxCheck.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/statementTexts.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');
const en = JSON.parse(read('i18n/en-US.json')) as Record<string, unknown>;
const pt = JSON.parse(read('i18n/pt-BR.json')) as Record<string, unknown>;
const money = (value: number) => `R$ ${value.toFixed(2).replace('.', ',')}`;
const st = (key: string, vars?: Record<string, string | number>) => S.statementText(pt, key, vars);

console.log('\n[parcelas com o valor do banco] utils/installmentPlan.ts, captureAdjust, cardOfxCheck, demo');

check('the body carries the bank installment only when given; the confirmation of the total only on a confirmed save', () => {
  assert.deepEqual(P.installmentPlanBody(2, true), { installments: 2, preview: true }, 'without it the body is as before');
  assert.deepEqual(P.installmentPlanBody(2, false), { installments: 2 });
  assert.deepEqual(P.installmentPlanBody(2, true, false, { installmentAmountCents: 2900 }), { installments: 2, preview: true, installmentAmountCents: 2900 });
  assert.deepEqual(P.installmentPlanBody(2, false, false, { installmentAmountCents: 2900 }), { installments: 2, installmentAmountCents: 2900 });
  assert.deepEqual(P.installmentPlanBody(2, false, true, { installmentAmountCents: 2900, acknowledgeTotalChange: true }), {
    installments: 2,
    acknowledgePaidInvoices: true,
    installmentAmountCents: 2900,
    acknowledgeTotalChange: true,
  });
  assert.deepEqual(P.installmentPlanBody(2, true, false, { installmentAmountCents: 2900, acknowledgeTotalChange: true }), { installments: 2, preview: true, installmentAmountCents: 2900 }, 'a preview never confirms');
});

check('the preview says the total before and after: "R$ 57,99 → R$ 58,00, ajuste de R$ 0,01 para bater com o banco."', () => {
  const plan = { installments: 2, total: 58, totalBefore: 57.99, totalAdjustment: 0.01, totalAdjustLimit: 0.1, rows: [], paidInvoices: [] };
  assert.equal(P.totalAdjustNotice(plan, money, st), 'R$ 57,99 → R$ 58,00, ajuste de R$ 0,01 para bater com o banco.');
  assert.equal(P.totalAdjustNotice({ ...plan, total: 57.98, totalAdjustment: -0.01 }, money, st), 'R$ 57,99 → R$ 57,98, ajuste de R$ 0,01 para bater com o banco.');
  assert.equal(P.totalAdjustNotice({ ...plan, total: 57.99, totalAdjustment: 0 }, money, st), null, 'no change, no notice');
  assert.equal(P.totalAdjustNotice({ installments: 2, total: 57.99, rows: [], paidInvoices: [] }, money, st), null, 'a server before ticket 14 says nothing');
  assert.equal(P.needsTotalChangeConfirmation(plan), false, '1 cent is within 10');
  assert.equal(P.needsTotalChangeConfirmation({ ...plan, total: 69, totalAdjustment: 1.01 }), true);
  assert.equal(P.needsTotalChangeConfirmation({ ...plan, total: 57.89, totalAdjustment: -0.1 }), false, 'the limit itself needs no confirmation');
  assert.equal(P.needsTotalChangeConfirmation(undefined), false);
});

check('the field "Valor de cada parcela": empty divides the total as today; a value is cents; zero or text is invalid', () => {
  assert.equal(P.installmentAmountFromText(''), null);
  assert.equal(P.installmentAmountFromText('   '), null);
  assert.equal(P.installmentAmountFromText('29,00'), 2900);
  assert.equal(P.installmentAmountFromText('1.034,50'), 103450);
  assert.equal(P.installmentAmountFromText('0,00'), 'invalid');
  assert.equal(P.installmentAmountFromText('abc'), 'invalid');
  // The same number of installments with the bank amount is a plan too (29,00 + 28,99 -> 2 x 29,00); without it, not
  assert.equal(P.wantsInstallmentPlan(2, 2), false);
  assert.equal(P.wantsInstallmentPlan(2, 2, 2900), true);
  assert.equal(P.wantsInstallmentPlan(1, 2, 2900), true);
  assert.equal(P.wantsInstallmentPlan(3, 1), true);
});

check('the item "O banco mostra diferente" keeps the bank installment and the preview asks with it', () => {
  const prumo = { amountCents: 5799, date: '2026-12-08', description: 'Loja Inventada' };
  const adjust = M.captureAdjustOf({ adjust: { transactionId: 'compra-14', kind: 'INSTALLMENTS', installments: 2, installmentAmountCents: 2900, prumo } });
  assert.equal(adjust.installmentAmountCents, 2900);
  assert.deepEqual(M.adjustPlanRequest(adjust), { transactionId: 'compra-14', installments: 2, installmentAmountCents: 2900 });
  const plain = M.captureAdjustOf({ adjust: { transactionId: 'compra-15', kind: 'INSTALLMENTS', installments: 2, prumo } });
  assert.deepEqual(M.adjustPlanRequest(plain), { transactionId: 'compra-15', installments: 2 }, 'an item of the same total divides as before');
  assert.equal(M.captureAdjustOf({ adjust: { transactionId: 'x', kind: 'INSTALLMENTS', installments: 2, installmentAmountCents: '29,00', prumo } }).installmentAmountCents, undefined);
  assert.equal(M.adjustPlanRequest(M.captureAdjustOf({ adjust: { transactionId: 'y', kind: 'AMOUNT', bankAmountCents: 5370, prumo } })), null);
});

check('the card OFX check: "Parcelar em Nx" with the bank installment, and the total it becomes', () => {
  const fix = { kind: 'installments', transactionId: 'compra-16', installments: 2, installmentAmountCents: 2900 };
  assert.deepEqual(C.splitPlanRequest(fix), { transactionId: 'compra-16', installments: 2, installmentAmountCents: 2900 });
  assert.deepEqual(C.splitPlanRequest({ ...fix, installmentAmountCents: undefined }), { transactionId: 'compra-16', installments: 2 });
  assert.deepEqual(C.splitBankTotals(57.99, fix), { installment: 29, total: 58, difference: 0.01 });
  assert.equal(C.splitBankTotals(58, { ...fix, installmentAmountCents: undefined }), null);
});

check('texts in Portuguese and English, and the refusal of a change over the limit', () => {
  for (const key of ['statementPlanTotalAdjust', 'statementPlanTotalConfirmHint', 'statementPlanInstallmentAmount', 'statementPlanInstallmentAmountHint', 'statementPlanInstallmentAmountInvalid', 'impCheckSplitBankHint', 'err_INSTALLMENT_PLAN_TOTAL_CHANGE']) {
    assert.equal(typeof pt[key], 'string', `pt ${key}`);
    assert.equal(typeof en[key], 'string', `en ${key}`);
    assert.notEqual(pt[key], en[key], `en ${key} is translated`);
  }
  assert.equal(pt.statementPlanInstallmentAmount, 'Valor de cada parcela');
  const codes = JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
  assert.ok(JSON.stringify(codes).includes('INSTALLMENT_PLAN_TOTAL_CHANGE'), 'the copy of the backend catalog has the code');
});

check('the demo: the purchase of the item differs from N x the bank installment by 1 cent; the preview says it', () => {
  const NOW = new Date('2026-12-19T12:00:00.000Z');
  const ask = (method: string, url: string, data?: unknown) => A.handleDemoRequest({ method, url, params: { householdId: A.DEMO_HOUSEHOLD_ID }, data }, NOW);
  const list = ask('get', '/captures').body.data as Array<{ parsed: Record<string, unknown> }>;
  const inTwo = list.map((c) => M.captureAdjustOf(c.parsed)).find((a) => a?.kind === 'INSTALLMENTS');
  assert.ok(inTwo, 'the demo has the item in installments');
  assert.equal(Math.abs(inTwo.installmentAmountCents * inTwo.installments - inTwo.prumo.amountCents), 1, 'one cent apart');
  const preview = ask('put', `/transactions/${inTwo.transactionId}/installment-plan`, { ...M.adjustPlanRequest(inTwo), transactionId: undefined, preview: true });
  assert.equal(preview.status, 200, JSON.stringify(preview.body).slice(0, 200));
  const plan = preview.body.data;
  assert.deepEqual(plan.rows.map((r: { amount: number }) => Math.round(r.amount * 100)), Array(inTwo.installments).fill(inTwo.installmentAmountCents));
  assert.equal(Math.round(plan.totalBefore * 100), inTwo.prumo.amountCents);
  assert.equal(Math.round(plan.total * 100), inTwo.installmentAmountCents * inTwo.installments);
  assert.equal(Math.round(Math.abs(plan.totalAdjustment) * 100), 1);
  // The OFX check of the demo: the purchase in cash and the bank installment are one cent apart too
  const check = ask('post', '/transactions/import/card-ofx/preview', 'arquivo').body.data?.check;
  const split = check?.missing.find((m: { fix: unknown }) => m.fix);
  assert.ok(split?.fix?.installmentAmountCents, 'the demo OFX fix carries the bank installment');
});
