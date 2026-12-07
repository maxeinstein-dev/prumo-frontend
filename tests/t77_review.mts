import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Revisão de gastos (P26 L3): src/utils/review.ts shapes GET /review (suggestions, decisions, totals, all in cents and
// computed by the server) into the page: groups in a fixed order, the amount line of each suggestion, which ones take
// "Cancelei" and which ask to end the recurrence, the status of each decision and the month of the URL. REVIEW_MODULE
// points at a mutated copy. Invented data only.
const R: any = await import(pathToFileURL(process.env.REVIEW_MODULE || frontSrc('utils/review.ts')).href);
const T: any = await import(pathToFileURL(frontSrc('utils/reviewTexts.ts')).href);

const s = (over: Record<string, unknown>) => ({
  kind: 'FIXED',
  key: 'k',
  label: 'Loja',
  categoryName: 'SHOPPING',
  monthlyCents: null,
  yearlyCents: null,
  oneOffCents: null,
  transactionIds: [],
  detail: {},
  ...over,
});

console.log('\n[t77] revisão de gastos');

check('groups follow the kind order and skip empty kinds', () => {
  const groups = R.reviewGroups([
    s({ kind: 'NEW', key: 'n' }),
    s({ kind: 'FIXED', key: 'f1' }),
    s({ kind: 'INCREASE', key: 'i' }),
    s({ kind: 'FIXED', key: 'f2' }),
  ]);
  assert.deepEqual(groups.map((g: any) => g.kind), ['INCREASE', 'FIXED', 'NEW']);
  assert.deepEqual(groups[1].items.map((x: any) => x.key), ['f1', 'f2']);
  assert.deepEqual(R.reviewGroups([]), []);
  assert.deepEqual(R.reviewGroups(undefined), []);
});

check('amount: recurring kinds show the year and the month; one-off kinds the amount once', () => {
  assert.deepEqual(R.suggestionAmount(s({ kind: 'FIXED', monthlyCents: 3990, yearlyCents: 47880 })), { cents: 47880, period: 'year', monthlyCents: 3990 });
  assert.deepEqual(R.suggestionAmount(s({ kind: 'DUPLICATE', oneOffCents: 5730 })), { cents: 5730, period: 'once', monthlyCents: null });
  assert.deepEqual(R.suggestionAmount(s({ kind: 'NEW', oneOffCents: 12000 })), { cents: 12000, period: 'once', monthlyCents: null });
});

check('title: an increase is its category (resolved by the caller); the rest is the label', () => {
  const cat = (name: string) => (name === 'GROCERIES' ? 'Mercado' : name);
  assert.equal(R.suggestionTitle(s({ kind: 'INCREASE', label: 'GROCERIES', categoryName: 'GROCERIES' }), cat), 'Mercado');
  assert.equal(R.suggestionTitle(s({ kind: 'FIXED', label: 'Streaming' }), cat), 'Streaming');
  assert.equal(R.suggestionTitle(s({ kind: 'NEW', label: '' }), cat), 'SHOPPING');
});

check('"Cancelei" only on FIXED and ANT with a cost; the recurrence question only for a registered recurrence', () => {
  assert.equal(R.canDecide(s({ kind: 'FIXED', yearlyCents: 100 })), true);
  assert.equal(R.canDecide(s({ kind: 'ANT', yearlyCents: 100 })), true);
  assert.equal(R.canDecide(s({ kind: 'FIXED', yearlyCents: 0 })), false);
  for (const kind of ['INCREASE', 'DUPLICATE', 'NEW']) assert.equal(R.canDecide(s({ kind, yearlyCents: 100 })), false, kind);
  assert.equal(R.offersEndRecurrence(s({ kind: 'FIXED', detail: { source: 'recurrence', recurrenceId: 'r1' } })), true);
  assert.equal(R.offersEndRecurrence(s({ kind: 'FIXED', detail: { source: 'detected' } })), false);
  assert.equal(R.offersEndRecurrence(s({ kind: 'ANT', detail: { source: 'recurrence' } })), false);
});

check('detail line: each kind says where the number comes from', () => {
  const money = (c: number) => `R$ ${(c / 100).toFixed(2)}`;
  const t = (key: string, vars?: Record<string, string | number>) => T.reviewText(null, key, vars);
  assert.equal(R.suggestionDetail(s({ kind: 'INCREASE', detail: { currentCents: 30000, baselineCents: 20000, baselineMonths: ['2026-08', '2026-09', '2026-10'] } }), t, money),
    'R$ 300.00 no mês; média de R$ 200.00 nos 3 meses anteriores');
  assert.equal(R.suggestionDetail(s({ kind: 'FIXED', monthlyCents: 3990, detail: { source: 'recurrence', accountName: 'Banco A' } }), t, money),
    'R$ 39.90 por mês · recorrência em Banco A');
  assert.equal(R.suggestionDetail(s({ kind: 'FIXED', monthlyCents: 9990, detail: { source: 'detected', accountName: 'Banco A', monthsSeen: 5 } }), t, money),
    'R$ 99.90 por mês · cobrada em 5 meses, sem recorrência cadastrada');
  assert.equal(R.suggestionDetail(s({ kind: 'ANT', detail: { count: 5, totalCents: 9000 } }), t, money), '5 compras somando R$ 90.00 no mês');
  assert.equal(R.suggestionDetail(s({ kind: 'DUPLICATE', detail: { amountCents: 5730, dates: ['2026-11-10', '2026-11-12'] } }), t, money),
    'R$ 57.30 em 10/11 e 12/11');
  assert.equal(R.suggestionDetail(s({ kind: 'NEW', detail: { count: 2 } }), t, money), 'Primeira vez neste lugar (2 lançamentos)');
  assert.equal(R.suggestionDetail(s({ kind: 'NEW', detail: { count: 1 } }), t, money), 'Primeira vez neste lugar');
});

check('decision status: pending, confirmed with the months, returned with the month', () => {
  const t = (key: string, vars?: Record<string, string | number>) => T.reviewText(null, key, vars);
  const money = (c: number) => `R$ ${(c / 100).toFixed(2)}`;
  assert.equal(R.decisionLine({ status: 'PENDING', confirmedMonths: 0, realizedCents: 0, returnedMonth: null }, t, money), 'Aguardando o primeiro mês fechado');
  assert.equal(R.decisionLine({ status: 'CONFIRMED', confirmedMonths: 3, realizedCents: 12000, returnedMonth: null }, t, money),
    'Confirmado: 3 meses sem a cobrança, R$ 120.00 economizados');
  assert.equal(R.decisionLine({ status: 'RETURNED', confirmedMonths: 1, realizedCents: 4000, returnedMonth: '2026-10' }, t, money),
    'Voltou em 10/2026 (R$ 40.00 economizados antes)');
  assert.equal(R.decisionTone('CONFIRMED'), 'good');
  assert.equal(R.decisionTone('RETURNED'), 'bad');
  assert.equal(R.decisionTone('PENDING'), 'neutral');
});

check('month of the URL: a valid month up to the current one, otherwise the current one', () => {
  assert.equal(R.reviewMonthFromParam('2026-11', '2026-12-10'), '2026-11');
  assert.equal(R.reviewMonthFromParam('2026-12', '2026-12-10'), '2026-12');
  assert.equal(R.reviewMonthFromParam('2027-01', '2026-12-10'), '2026-12');
  assert.equal(R.reviewMonthFromParam('2026-13', '2026-12-10'), '2026-12');
  assert.equal(R.reviewMonthFromParam(null, '2026-12-10'), '2026-12');
  assert.equal(R.reviewHref('2026-11'), '/app/spending?month=2026-11#spending-cut');
});

check('"Cancelei" is offered only for the last 12 months (the server refuses older ones)', () => {
  assert.equal(R.decisionAllowed('2026-12', '2026-12-10'), true);
  assert.equal(R.decisionAllowed('2025-12', '2026-12-10'), true);
  assert.equal(R.decisionAllowed('2025-11', '2026-12-10'), false);
});

check('cents to reais for formatCurrency', () => {
  assert.equal(R.reais(47880), 478.8);
  assert.equal(R.reais(0), 0);
});

check('month buttons cross the year turn', () => {
  assert.equal(R.shiftReviewMonth('2026-01', -1), '2025-12');
  assert.equal(R.shiftReviewMonth('2025-12', 1), '2026-01');
  assert.equal(R.shiftReviewMonth('2026-11', 1), '2026-12');
});

check('the 12-month window seen from January, and never a future month', () => {
  assert.equal(R.decisionAllowed('2025-01', '2026-01-15'), true);
  assert.equal(R.decisionAllowed('2024-12', '2026-01-15'), false);
  assert.equal(R.decisionAllowed('2026-02', '2026-01-15'), false);
});

check('kind and key go in the query string encoded (a key may carry + # : @)', () => {
  const q = new URLSearchParams(R.kindKeyQuery({ kind: 'DUPLICATE', key: 'a+b#c:1@2026-11', householdId: 'hh' }));
  assert.equal(q.get('kind'), 'DUPLICATE');
  assert.equal(q.get('key'), 'a+b#c:1@2026-11');
  assert.equal(q.get('householdId'), 'hh');
  assert.equal(new URLSearchParams(R.kindKeyQuery({ kind: 'NEW', key: 'x' })).has('householdId'), false);
});

check('a returned decision without the month still reads; one month is singular', () => {
  const t = (key: string, vars?: Record<string, string | number>) => T.reviewText(null, key, vars);
  const money = (c: number) => `R$ ${(c / 100).toFixed(2)}`;
  assert.equal(R.decisionLine({ status: 'RETURNED', confirmedMonths: 0, realizedCents: 0, returnedMonth: null }, t, money), 'Voltou (R$ 0.00 economizados antes)');
  assert.equal(R.decisionLine({ status: 'CONFIRMED', confirmedMonths: 1, realizedCents: 4000, returnedMonth: null }, t, money),
    'Confirmado: 1 mês sem a cobrança, R$ 40.00 economizados');
});

check('a charge without a description shows its category, not the system name', () => {
  const cat = (name: string) => (name === 'SUBSCRIPTIONS' ? 'Assinaturas' : name);
  assert.equal(R.suggestionTitle(s({ kind: 'FIXED', label: 'SUBSCRIPTIONS', categoryName: 'SUBSCRIPTIONS' }), cat), 'Assinaturas');
  assert.equal(R.decisionTitle({ label: 'SUBSCRIPTIONS', categoryName: 'SUBSCRIPTIONS' }, cat), 'Assinaturas');
  assert.equal(R.decisionTitle({ label: 'Streaming', categoryName: 'SUBSCRIPTIONS' }, cat), 'Streaming');
});

check('the dialog says the check starts at the next closed month', () => {
  assert.match(T.reviewText(null, 'reviewDecideBody'), /próximo mês fechado/);
});
