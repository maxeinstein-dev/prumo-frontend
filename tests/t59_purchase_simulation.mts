import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P20 L2: simulador de compra parcelada. Lógica pura de utils/purchaseSimulation.ts (a conta é do servidor; aqui só
// montar o pedido e escrever o que veio). Dados inventados. PURCHASE_SIMULATION_MODULE aponta para uma cópia alterada.
const modPath = process.env.PURCHASE_SIMULATION_MODULE || frontSrc('utils/purchaseSimulation.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);

console.log('\n[t59] simulador de compra parcelada');

const money = (v: number): string => `R$ ${v.toFixed(2).replace('.', ',')}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const month = (o: any): any => ({ month: '2026-12', committed: 1000, committedPosted: 1000, committedForecast: 0, postedByCategory: {}, newInstallment: 100, total: 1100, expectedIncome: 5000, leftover: 3900, leftoverWithoutPurchase: 4000, ...o });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sim = (o: any = {}): any => ({
  firstMonth: '2026-12',
  installments: [100],
  months: [month({ month: '2026-11', newInstallment: 0, total: 1000, leftover: 4000 }), month({})],
  hasExpectedIncome: true,
  tightest: { month: '2026-12', leftover: 3900, leftoverWithoutPurchase: 4000 },
  budgetOverruns: [],
  averageExpense: { months: 6, amount: 1200 },
  ...o,
});

check('amount text: Brazilian and plain formats, to cents; zero, negative and junk are refused', () => {
  assert.equal(S.parseAmountText('1.234,56'), 1234.56);
  assert.equal(S.parseAmountText('1234,5'), 1234.5);
  assert.equal(S.parseAmountText('1234.56'), 1234.56);
  assert.equal(S.parseAmountText('R$ 100'), 100);
  assert.equal(S.parseAmountText('1.200'), 1200);
  assert.equal(S.parseAmountText('0,10'), 0.1);
  for (const bad of ['', '  ', '0', '-5', 'abc', '1,234,56', '10,9999']) assert.equal(S.parseAmountText(bad), null, bad);
});

check('request: sends only what was filled, the installments as a whole number', () => {
  const r = S.simulationRequest({ cashPrice: '', installmentAmount: '100,00', installments: '12', accountId: '', categoryName: '', firstMonth: '' }, 'hh-1');
  assert.deepEqual(r, { ok: true, body: { householdId: 'hh-1', totalAmount: 1200, installments: 12 } });
  const full = S.simulationRequest({ installmentAmount: '200', installments: 3, accountId: 'acc-1', categoryName: 'ELECTRONICS', firstMonth: '2027-01' }, 'hh-1');
  assert.deepEqual(full, { ok: true, body: { householdId: 'hh-1', totalAmount: 600, installments: 3, accountId: 'acc-1', categoryName: 'ELECTRONICS', firstMonth: '2027-01' } });
});

check('request: refuses no price at all, 0 and 25 installments, and a price below a cent per installment', () => {
  assert.deepEqual(S.simulationRequest({ cashPrice: '', installmentAmount: '', installments: 12 }, 'hh'), { ok: false, error: 'amount' });
  assert.deepEqual(S.simulationRequest({ installmentAmount: '100', installments: 0 }, 'hh'), { ok: false, error: 'installments' });
  assert.deepEqual(S.simulationRequest({ installmentAmount: '100', installments: 25 }, 'hh'), { ok: false, error: 'installments' });
  assert.deepEqual(S.simulationRequest({ installmentAmount: '100', installments: 2.5 }, 'hh'), { ok: false, error: 'installments' });
  assert.deepEqual(S.simulationRequest({ cashPrice: '0,05', installments: 6 }, 'hh'), { ok: false, error: 'tooSmall' });
  assert.equal(S.simulationRequest({ installmentAmount: '100', installments: 24 }, 'hh').ok, true);
  assert.equal(S.simulationRequest({ installmentAmount: '100', installments: 1 }, 'hh').ok, true);
});

check('request: 10x of 100 or 900 at once, as the shop says it; the interest is never asked', () => {
  const r = S.simulationRequest({ cashPrice: '900,00', installments: '10', installmentAmount: '100,00' }, 'hh');
  assert.deepEqual(r, { ok: true, body: { householdId: 'hh', totalAmount: 1000, installments: 10, cashPrice: 900 } });
  // cents: 3 x 33,33 is 99,99, never 99.99000000000001
  assert.equal(S.simulationRequest({ installments: 3, installmentAmount: '33,33' }, 'hh').body.totalAmount, 99.99);
});

check('request: only the price at once means the same price in installments; the down payment comes off it', () => {
  const same = S.simulationRequest({ cashPrice: '1.000,00', installments: 10 }, 'hh');
  assert.deepEqual(same.body, { householdId: 'hh', totalAmount: 1000, installments: 10, cashPrice: 1000 });
  const down = S.simulationRequest({ cashPrice: '1.000,00', installments: 10, downPayment: '200,00' }, 'hh');
  assert.deepEqual(down.body, { householdId: 'hh', totalAmount: 800, installments: 10, cashPrice: 1000, downPayment: 200 });
  assert.deepEqual(S.simulationRequest({ cashPrice: '100', installments: 2, downPayment: '100' }, 'hh'), { ok: false, error: 'downPayment' });
});

check('request: cashback and % of the CDI are optional percentages; out of range or junk is refused', () => {
  const base = { cashPrice: '900', installments: 10, installmentAmount: '100' };
  const r = S.simulationRequest({ ...base, cashback: '1,5', yieldCdi: '110%' }, 'hh');
  assert.equal(r.body.cashbackPercent, 1.5);
  assert.equal(r.body.yieldCdiPercent, 110);
  assert.equal(S.simulationRequest({ ...base, yieldCdi: '0' }, 'hh').body.yieldCdiPercent, 0, 'no yield at all is a valid choice');
  for (const bad of ['101', '-1', 'abc']) assert.deepEqual(S.simulationRequest({ ...base, cashback: bad }, 'hh'), { ok: false, error: 'cashback' }, bad);
  for (const bad of ['301', '-1', 'abc']) assert.deepEqual(S.simulationRequest({ ...base, yieldCdi: bad }, 'hh'), { ok: false, error: 'yieldCdi' }, bad);
  for (const e of ['cashback', 'yieldCdi', 'downPayment', 'amount']) assert.ok(S.SIMULATOR_ERRORS[e], e);
});

check('preview while typing: what the installments add up to, with the down payment; null while it cannot be told', () => {
  assert.equal(S.installmentsTotal({ installments: '10', installmentAmount: '100,00' }), 1000);
  assert.equal(S.installmentsTotal({ installments: '10', installmentAmount: '100,00', downPayment: '40,00' }), 1040);
  assert.equal(S.installmentsTotal({ installments: '', installmentAmount: '100,00' }), null);
  assert.equal(S.installmentsTotal({ installments: '10', installmentAmount: '' }), null);
});

check('month label: short month and year, crossing the year', () => {
  assert.equal(S.monthLabel('2026-12'), 'dez/2026');
  assert.equal(S.monthLabel('2027-01'), 'jan/2027');
  assert.equal(S.monthLabel('2026-03'), 'mar/2026');
});

check('the shortcuts are 3, 6, 10 and 12', () => {
  assert.deepEqual([...S.INSTALLMENT_SHORTCUTS], [3, 6, 10, 12]);
});

check('rows: the month with the new installment is marked, and a month that breaks a budget is red', () => {
  const rows = S.simulationRows(sim({ budgetOverruns: [{ month: '2026-12', scope: 'GENERAL', categoryName: 'GENERAL', limit: 1050, projected: 1100, withoutPurchase: 1000 }] }));
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].hasInstallment, rows[1].hasInstallment], [false, true]);
  assert.deepEqual([rows[0].overBudget, rows[1].overBudget], [false, true]);
  assert.equal(rows[1].label, 'dez/2026');
  assert.equal(rows[1].leftoverNegative, false);
});

check('rows: a negative leftover is flagged on its own, apart from the budget', () => {
  const rows = S.simulationRows(sim({ months: [month({ leftover: -50 })] }));
  assert.equal(rows[0].leftoverNegative, true);
  assert.equal(rows[0].overBudget, false);
});

check('tightest sentence: the month, the leftover and what it would be without the purchase', () => {
  const s = S.simulationSummary(sim(), money);
  assert.equal(s.tightest, 'O mês mais apertado é dez/2026: sobra R$ 3900,00 (sem a compra seria R$ 4000,00).');
});

check('tightest sentence: a negative leftover says it is missing, not that it is left', () => {
  const s = S.simulationSummary(sim({ tightest: { month: '2026-12', leftover: -250.5, leftoverWithoutPurchase: 100 } }), money);
  assert.equal(s.tightest, 'O mês mais apertado é dez/2026: faltam R$ 250,50 (sem a compra seria R$ 100,00).');
});

check('income note: says it is an estimate, and without income says none was found', () => {
  const none = S.simulationSummary(sim({ hasExpectedIncome: false }), money);
  assert.match(none.incomeNote, /Nenhuma receita prevista/);
  const ok = S.simulationSummary(sim(), money);
  assert.match(ok.incomeNote, /estimativa/i);
});

check('budget overruns, one line each, saying what it would be without the purchase', () => {
  const s = S.simulationSummary(sim({
    budgetOverruns: [
      { month: '2026-12', scope: 'GENERAL', categoryName: 'GENERAL', limit: 2000, projected: 2200, withoutPurchase: 1800 },
      { month: '2027-01', scope: 'CATEGORY', categoryName: 'Eletrônicos', limit: 700, projected: 800, withoutPurchase: 300 },
    ],
  }), money);
  assert.equal(s.overruns.length, 2);
  assert.match(s.overruns[0], /dez\/2026.*orçamento geral.*R\$ 2200,00.*R\$ 2000,00.*sem a compra.*R\$ 1800,00/);
  assert.match(s.overruns[1], /jan\/2027.*Eletrônicos.*R\$ 800,00.*R\$ 700,00/);
  assert.deepEqual(S.simulationSummary(sim(), money).overruns, []);
});

check('average: the average of the last 6 months and the tightest total against it', () => {
  const s = S.simulationSummary(sim({ months: [month({ total: 1500 })] }), money);
  assert.equal(s.average, 'Média de despesa dos últimos 6 meses: R$ 1200,00. Com a compra, dez/2026 fica R$ 300,00 acima.');
  const below = S.simulationSummary(sim({ months: [month({ total: 1100 })] }), money);
  assert.match(below.average, /R\$ 100,00 abaixo/);
  const none = S.simulationSummary(sim({ averageExpense: { months: 6, amount: 0 } }), money);
  assert.equal(none.average, null);
});

check('no tightest month: no sentence', () => {
  assert.equal(S.simulationSummary(sim({ tightest: null }), money).tightest, null);
});

check('request: my part of a purchase that will be split goes as ownSharePercent; empty or 100 sends nothing', () => {
  const base = { installmentAmount: '200', installments: 3 };
  assert.deepEqual(S.simulationRequest({ ...base, ownShare: '50' }, 'hh').body, { householdId: 'hh', totalAmount: 600, installments: 3, ownSharePercent: 50 });
  assert.equal(S.simulationRequest({ ...base, ownShare: '33,33' }, 'hh').body.ownSharePercent, 33.33);
  assert.equal('ownSharePercent' in S.simulationRequest({ ...base, ownShare: '' }, 'hh').body, false);
  assert.equal('ownSharePercent' in S.simulationRequest({ ...base, ownShare: '100' }, 'hh').body, false);
  for (const bad of ['0', '101', '33,333', 'metade', '-10']) {
    assert.deepEqual(S.simulationRequest({ ...base, ownShare: bad }, 'hh'), { ok: false, error: 'ownShare' }, bad);
  }
  assert.ok(S.SIMULATOR_ERRORS.ownShare);
});

check('summary: a split purchase says only my part counts; a whole one says nothing', () => {
  assert.equal(S.simulationSummary(sim({ ownSharePercent: 100 }), money).share, null);
  assert.equal(S.simulationSummary(sim({}), money).share, null, 'an older answer without the field');
  assert.match(S.simulationSummary(sim({ ownSharePercent: 50 }), money).share, /só a sua parte \(50%\)/i);
});

check('budget overruns name the category as the screens do, never the internal CUSTOM:<id>', () => {
  const over = { month: '2026-12', scope: 'CATEGORY', categoryName: 'CUSTOM:abc', limit: 500, projected: 600, withoutPurchase: 400 };
  const lines = S.simulationSummary(sim({ budgetOverruns: [over] }), money, (name: string) => (name === 'CUSTOM:abc' ? 'Casa' : name)).overruns;
  assert.match(lines[0], /orçamento de Casa/);
  const unnamed = S.simulationSummary(sim({ budgetOverruns: [over] }), money, () => '').overruns;
  assert.ok(!unnamed[0].includes('CUSTOM:'), unnamed[0]);
});

/* ---------- at once or in installments ---------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const comparison = (o: any = {}): any => ({
  recommended: 'CASH', reason: 'COST', cheaper: 'CASH', savings: 57, ownSavings: 57,
  negativeWithoutPurchaseOn: null, checkedUntil: '2027-10-17',
  yield: { cdiPercent: 100, monthlyPct: 0.87, cdiDate: '2026-12-10' },
  everyday: { monthly: 800, months: 6 },
  ...o,
  cash: { price: 900, fits: true, shortfall: 0, negativeOn: null, ...o.cash },
  installments: { total: 1000, downPayment: 0, cashback: 0, extraCost: 100, todayValue: 957, yieldGain: 43, firstDueDate: '2027-01-17', monthlyInterestPct: 1.96, fits: true, shortfall: 0, negativeOn: null, ...o.installments },
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const view = (o: any = {}, extra: any = {}): any => S.comparisonView(sim({ comparison: comparison(o), ...extra }), money);

check('comparison: an answer without it (older server, or no price at once) shows nothing', () => {
  assert.equal(S.comparisonView(sim(), money), null);
  assert.equal(S.comparisonView(sim({ comparison: null }), money), null);
});

check('comparison: at once is better, and why: the yield does not cover what the installments cost more', () => {
  const v = view();
  assert.equal(v.headline, 'À vista é melhor: economiza R$ 57,00.');
  assert.equal(v.reason, 'A prazo custa R$ 100,00 a mais, e o rendimento do dinheiro guardado cobre só R$ 43,00.');
});

check('comparison: installments are better: the yield covers the difference, there is none, or they cost less', () => {
  const inst = { recommended: 'INSTALLMENTS', cheaper: 'INSTALLMENTS', savings: 13 };
  const covered = view({ ...inst, installments: { extraCost: 30, yieldGain: 43 } });
  assert.equal(covered.headline, 'A prazo é melhor: economiza R$ 13,00.');
  assert.equal(covered.reason, 'A prazo custa R$ 30,00 a mais, mas o rendimento do dinheiro guardado cobre R$ 43,00.');
  assert.equal(view({ ...inst, installments: { extraCost: 0 } }).reason, 'O preço é o mesmo, e o dinheiro rende R$ 43,00 enquanto você paga.');
  assert.equal(view({ ...inst, installments: { extraCost: -20 } }).reason, 'A prazo já custa R$ 20,00 a menos, e o dinheiro ainda rende R$ 43,00.');
});

check('comparison: a tie says so and gives the tiebreaker', () => {
  const v = view({ recommended: 'EITHER', reason: 'TIE', cheaper: 'TIE', savings: 2 });
  assert.equal(v.headline, 'Tanto faz: a diferença é de R$ 2,00.');
  assert.equal(v.reason, 'À vista, você não compromete os próximos meses.');
});

check('comparison: the cheapest does not fit: says what fits, what it costs and how much is missing', () => {
  const v = view({ recommended: 'INSTALLMENTS', reason: 'MONEY', cash: { fits: false, shortfall: 250, negativeOn: '2026-12-15' } });
  assert.equal(v.headline, 'A prazo é o que cabe.');
  assert.equal(v.reason, 'À vista economizaria R$ 57,00, mas faltariam R$ 250,00 na conta.');
  const tie = view({ recommended: 'INSTALLMENTS', reason: 'MONEY', cheaper: 'TIE', savings: 2, cash: { fits: false, shortfall: 250 } });
  assert.equal(tie.reason, 'O custo é quase o mesmo, e à vista faltariam R$ 250,00 na conta.');
  const cash = view({ recommended: 'CASH', reason: 'MONEY', cheaper: 'INSTALLMENTS', savings: 13, installments: { fits: false, shortfall: 80 } });
  assert.equal(cash.headline, 'À vista é o que cabe.');
  assert.equal(cash.reason, 'A prazo economizaria R$ 13,00, mas faltariam R$ 80,00 na conta.');
});

check('comparison: none fits, or the account was already going below zero', () => {
  const none = view({ recommended: 'NONE', reason: 'MONEY', cash: { fits: false, shortfall: 700 }, installments: { fits: false, shortfall: 800, negativeOn: '2027-03-17' } });
  assert.equal(none.headline, 'Nenhuma das duas cabe agora.');
  assert.equal(none.reason, 'Faltariam R$ 700,00 à vista. A prazo, a conta ficaria negativa em 17/03/2027.');
  const before = view({ recommended: 'NONE', reason: 'MONEY', negativeWithoutPurchaseOn: '2027-02-05', cash: { fits: false, shortfall: 700 }, installments: { fits: false, shortfall: 800 } });
  assert.equal(before.reason, 'Sua conta já ficaria negativa em 05/02/2027, mesmo sem a compra.');
});

check('comparison: the notice of the everyday spending is always there', () => {
  assert.equal(view().everyday, 'Já desconta R$ 800,00 por mês de gastos do dia a dia, a sua média dos últimos 6 meses. É uma estimativa.');
  assert.match(view({ everyday: { monthly: 800, months: 1 } }).everyday, /a sua média do último mês\. É uma estimativa/);
  assert.match(view({ everyday: { monthly: 0, months: 0 } }).everyday, /^Não conta mercado, comida e outros gastos do dia a dia/);
  assert.match(view({ cash: { fits: null }, installments: { fits: null } }).everyday, /^Não encontrei uma conta/);
});

check('comparison: the figures behind the answer, only the ones that apply', () => {
  assert.deepEqual(view().lines, [
    ['À vista', 'R$ 900,00'],
    ['Total a prazo', 'R$ 1000,00'],
    ['Rendimento do dinheiro guardado', '− R$ 43,00'],
    ['A prazo, em dinheiro de hoje', 'R$ 957,00'],
    ['Juro embutido nas parcelas', '1,96% ao mês'],
    ['Seu dinheiro rende', '0,87% ao mês'],
    ['Primeira parcela', '17/01/2027'],
  ]);
  const full = view({ ownSavings: 28.5, installments: { cashback: 10, downPayment: 200 } }, { ownSharePercent: 50 }).lines.map((l: string[]) => l[0]);
  assert.ok(full.includes('Cashback'));
  assert.ok(full.includes('Entrada, já no total'));
  assert.ok(full.includes('Sua parte da economia'));
  const bare = view({ yield: { cdiPercent: 100, monthlyPct: null, cdiDate: null }, installments: { monthlyInterestPct: null } });
  assert.ok(!bare.lines.some((l: string[]) => /Juro|rende/.test(l[0])));
  assert.match(bare.notes.join(' '), /CDI/);
});

check('comparison: the notes say what the account check leaves out: goals, and the whole amount of a split purchase', () => {
  assert.match(view().notes[0], /17\/10\/2027.*metas e cofrinhos/);
  assert.match(view().notes[1], /100% do CDI.*IR/);
  assert.match(view({}, { ownSharePercent: 50 }).notes.join(' '), /valor inteiro/);
});

check('ceilings: what is left both ways, my part only as the server sent it; over the limit is flagged', () => {
  const c = (left: number, m: string) => ({ month: m, limit: 1000, projected: 1000 - left, left });
  const rows = S.ceilingRows(sim({ ceilings: [
    { scope: 'CATEGORY', categoryName: 'ELECTRONICS', cash: c(-50, '2026-12'), installments: c(650, '2027-01') },
    { scope: 'GENERAL', categoryName: 'GENERAL', cash: null, installments: c(0, '2027-01') },
  ] }), money, () => 'Eletrônicos');
  assert.deepEqual(rows, [
    { key: 'CATEGORY:ELECTRONICS', label: 'Eletrônicos', cash: { text: 'passa R$ 50,00', month: 'dez/2026', over: true }, installments: { text: 'sobram R$ 650,00', month: 'jan/2027', over: false } },
    { key: 'GENERAL:GENERAL', label: 'Geral', cash: null, installments: { text: 'sobram R$ 0,00', month: 'jan/2027', over: false } },
  ]);
  assert.deepEqual(S.ceilingRows(sim(), money), [], 'an older answer has no ceilings');
});

await checkAsync('in English the answer, the months and the errors are in English', async () => {
  const locale = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
  locale.setActiveLocale('en-US');
  try {
    assert.equal(view().headline, 'Paying at once is better: it saves R$ 57,00.');
    assert.equal(S.monthLabel('2026-12'), 'Dec/2026');
    assert.match(S.SIMULATOR_ERRORS.downPayment, /down payment/i);
  } finally {
    locale.setActiveLocale('pt-BR');
  }
});
