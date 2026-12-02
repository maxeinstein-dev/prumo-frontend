import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P26 L4: "Reduzir" on a category above its normal sets its budget from the recent average minus a percent
// (POST /review/reductions, previewed by GET /review/reductions). A budget in force with a lower limit is never raised
// without saying so. The budget screen says how far below the average it started from the limit is. Invented values.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(process.env.REVIEW_MODULE || frontSrc('utils/review.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const T: any = await import(pathToFileURL(frontSrc('utils/reviewTexts.ts')).href);

const tx = (key: string, vars?: Record<string, string | number>) => T.reviewText(null, key, vars);
const money = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
const s = (over: Record<string, unknown>) => ({
  kind: 'INCREASE',
  key: 'FOOD@2026-11',
  label: 'FOOD',
  categoryName: 'FOOD',
  monthlyCents: 20000,
  yearlyCents: 240000,
  oneOffCents: null,
  transactionIds: [],
  detail: { baselineCents: 20000, currentCents: 40000, baselineMonths: ['2026-08', '2026-09', '2026-10'] },
  ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  categoryName: 'FOOD',
  percent: 10,
  baselineCents: 20000,
  baselineMonths: ['2026-08', '2026-09', '2026-10'],
  limitCents: 18000,
  startMonth: '2026-12',
  currentLimitCents: null,
  higherThanCurrent: false,
  laterBudgetMonth: null,
  budgetId: null,
  ...over,
});

console.log('\n[t79] reduzir categoria pelo orçamento');

check('canReduce: only a category above its normal, with a category; the percent choices start at 10%', () => {
  assert.equal(R.canReduce(s({})), true);
  assert.equal(R.canReduce(s({ categoryName: null })), false);
  for (const kind of ['FIXED', 'ANT', 'DUPLICATE', 'NEW']) assert.equal(R.canReduce(s({ kind })), false);
  assert.deepEqual(R.REDUCE_PERCENTS, [0, 10, 20, 30]);
  assert.equal(R.REDUCE_DEFAULT_PERCENT, 10);
});

check('reductionSummary: the new limit, from which month, and the average it comes from', () => {
  assert.equal(
    R.reductionSummary(preview(), tx, money),
    'Teto de R$ 180,00 por mês a partir de 12/2026: 10% abaixo da média de R$ 200,00 (08/2026 a 10/2026).',
  );
  assert.equal(
    R.reductionSummary(preview({ percent: 0, limitCents: 20000 }), tx, money),
    'Teto de R$ 200,00 por mês a partir de 12/2026: a média de R$ 200,00 (08/2026 a 10/2026).',
  );
  assert.equal(
    R.reductionSummary(preview({ baselineMonths: ['2026-10'] }), tx, money),
    'Teto de R$ 180,00 por mês a partir de 12/2026: 10% abaixo da média de R$ 200,00 (10/2026).',
  );
});

check('reductionWarning: a budget in force with a lower limit is said before saving; otherwise the current limit is a note', () => {
  assert.equal(R.reductionWarning(preview(), tx, money), null);
  assert.deepEqual(R.reductionWarning(preview({ currentLimitCents: 25000 }), tx, money), {
    tone: 'note',
    text: 'Hoje o teto é R$ 250,00; passa a ser R$ 180,00.',
  });
  assert.deepEqual(R.reductionWarning(preview({ currentLimitCents: 15000, higherThanCurrent: true }), tx, money), {
    tone: 'warning',
    text: 'Seu orçamento atual já é menor: R$ 150,00. Reduzir assim subiria o teto para R$ 180,00.',
  });
});

check('reductionWarning: a budget already set for a later month blocks the reduction and says where to change it', () => {
  assert.deepEqual(R.reductionWarning(preview({ laterBudgetMonth: '2027-02', currentLimitCents: 15000, higherThanCurrent: true }), tx, money), {
    tone: 'blocked',
    text: 'Já existe um orçamento desta categoria a partir de 02/2027, que passaria a valer por cima. Ajuste aquele em Orçamentos.',
  });
  assert.equal(R.reductionBlocked(preview({ laterBudgetMonth: '2027-02' })), true);
  assert.equal(R.reductionBlocked(preview()), false);
});

check('reductionConfirmLabel: raising a lower budget needs its own words; confirmHigher only then', () => {
  assert.equal(R.reductionConfirmLabel(preview(), tx), 'Criar o orçamento');
  assert.equal(R.reductionConfirmLabel(preview({ currentLimitCents: 25000 }), tx), 'Trocar o teto');
  assert.equal(R.reductionConfirmLabel(preview({ currentLimitCents: 15000, higherThanCurrent: true }), tx), 'Subir o teto mesmo assim');
  assert.deepEqual(R.reductionBody('hh', s({}), '2026-11', 20, preview({ higherThanCurrent: true })), { householdId: 'hh', categoryName: 'FOOD', month: '2026-11', percent: 20, confirmHigher: true });
  assert.deepEqual(R.reductionBody(undefined, s({}), '2026-11', 10, preview()), { categoryName: 'FOOD', month: '2026-11', percent: 10, confirmHigher: false });
});

check('belowReferenceText: how far the limit is from the average it started from; nothing without one', () => {
  assert.equal(R.belowReferenceText(180, 200, tx, money), '10% abaixo do que era (R$ 200,00)');
  assert.equal(R.belowReferenceText(200, 200, tx, money), 'Na média do que era (R$ 200,00)');
  assert.equal(R.belowReferenceText(230, 200, tx, money), '15% acima do que era (R$ 200,00)');
  assert.equal(R.belowReferenceText(180, null, tx, money), null);
  assert.equal(R.belowReferenceText(180, undefined, tx, money), null);
  assert.equal(R.belowReferenceText(180, 0, tx, money), null);
  assert.equal(R.belowReferenceText(180, -200, tx, money), null);
  assert.equal(R.belowReferenceText(Number.NaN, 200, tx, money), null);
});
