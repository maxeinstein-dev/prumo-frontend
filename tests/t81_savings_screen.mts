import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L5 (specs/redesign-enxuto.md): the Economias screen, at most five blocks, each answering "consegui economizar?".
// Invented values only. SAVINGS_SCREEN_MODULE points to a changed copy of utils/savingsScreen.ts (bite-checks).
const modPath = process.env.SAVINGS_SCREEN_MODULE || frontSrc('utils/savingsScreen.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(modPath).href);

console.log('\n[economias] utils/savingsScreen.ts');

const money = (cents: number): string => `${cents < 0 ? '-' : ''}R$ ${(Math.abs(cents) / 100).toFixed(2).replace('.', ',')}`;

const acc = (over: Record<string, unknown> = {}) => ({
  totalCents: 1_500_000,
  goals: { cents: 400_000, count: 3 },
  investments: { cents: 1_100_000, estimated: false },
  otherAssets: { cents: 120_000, estimated: true },
  debt: { cents: 325_000, installmentInvoices: 13, lastMonth: '2027-12' },
  ...over,
});

const divergent = {
  prumoAccountId: 'inv-1',
  accountName: 'Corretora teste',
  blocked: null,
  stocks: [{ ticker: 'AAAA11', bankQuantity: 10, prumoQuantity: 8, bankCents: null, prumoCents: null, status: 'quantity' }],
};
const aligned = { ...divergent, stocks: [{ ...divergent.stocks[0], status: 'same' }] };

// ---- os blocos -----------------------------------------------------------------------------------------

check('savingsBlocks: guardado, acumulado, renda and the confirmed savings, in this order', () => {
  assert.deepEqual(S.savingsBlocks({ hasConfirmed: true }), ['saved', 'accumulated', 'income', 'confirmed']);
});

check('savingsBlocks: with nothing confirmed, the block is not drawn', () => {
  assert.deepEqual(S.savingsBlocks({ hasConfirmed: false }), ['saved', 'accumulated', 'income']);
});

check('savingsBlocks: never more than five blocks (specs/redesign-enxuto.md, rule 1)', () => {
  assert.equal(S.SAVINGS_MAX_BLOCKS, 5);
  for (const hasConfirmed of [true, false]) assert.ok(S.savingsBlocks({ hasConfirmed }).length <= S.SAVINGS_MAX_BLOCKS);
});

// ---- guardado no mês -------------------------------------------------------------------------------------

check('savedBlock: saved against the goal, with the bar, and the tap goes to Investimentos (where the savings come from)', () => {
  const v = S.savedBlock({ savedCents: 25_000, goalCents: 100_000, accumulatedCents: 1_500_000, estimated: false }, money);
  assert.equal(v.amount, 'R$ 250,00');
  assert.equal(v.percent, 25);
  assert.equal(v.done, false);
  assert.match(v.line, /R\$ 1000,00/);
  assert.equal(v.to, '/app/investments');
});

check('savedBlock: goal reached is done (green)', () => {
  const v = S.savedBlock({ savedCents: 100_000, goalCents: 100_000, accumulatedCents: 0, estimated: false }, money);
  assert.equal(v.done, true);
  assert.equal(v.percent, 100);
});

check('savedBlock: no goal says so, with no big number', () => {
  const v = S.savedBlock({ savedCents: 0, goalCents: null, accumulatedCents: 0, estimated: false }, money);
  assert.equal(v.amount, null);
  assert.equal(v.percent, null);
  assert.match(v.line, /Sem meta/);
});

// ---- acumulado -------------------------------------------------------------------------------------------

check('accumulatedBlock: the big number is the server total, the same one the Início shows', () => {
  const v = S.accumulatedBlock(acc(), money, []);
  assert.equal(v.total, 'R$ 15000,00');
  assert.match(v.note, /Outros bens e débito/);
});

check('accumulatedBlock: five rows in order, each going to the screen that already exists', () => {
  const rows = S.accumulatedBlock(acc(), money, []).rows;
  assert.deepEqual(rows.map((r: { id: string }) => r.id), ['goals', 'investments', 'otherAssets', 'debt', 'netWorth']);
  assert.deepEqual(rows.map((r: { to: string }) => r.to), ['/app/goals', '/app/investments', '/app/net-worth', '/app/credit-cards', '/app/net-worth']);
  assert.equal(rows[0].detail, '3 metas');
  assert.equal(rows[0].amount, 'R$ 4000,00');
  assert.equal(rows[1].amount, 'R$ 11000,00');
});

// P47 #07: one value per line: what the portfolio earned is on Investimentos, the line here says how many assets
check('accumulatedBlock (P29): the Investimentos line says how many assets the portfolio has, with no second value', () => {
  const row = S.accumulatedBlock(acc(), money, [], { profitCents: 351105, positionsCount: 7 }).rows.find((r: { id: string }) => r.id === 'investments');
  assert.equal(row.detail, '7 ativos');
  const est = S.accumulatedBlock(acc({ investments: { cents: 1, estimated: true } }), money, [], { profitCents: -500, positionsCount: 1 }).rows.find((r: { id: string }) => r.id === 'investments');
  assert.equal(est.detail, 'Valor estimado · 1 ativo');
  const noPortfolio = S.accumulatedBlock(acc(), money, [], null).rows.find((r: { id: string }) => r.id === 'investments');
  assert.equal(noPortfolio.detail, null);
});

check('accumulatedBlock: the debt is negative and says how many installments are left', () => {
  const debt = S.accumulatedBlock(acc(), money, []).rows[3];
  assert.equal(debt.amount, '-R$ 3250,00');
  assert.equal(debt.negative, true);
  assert.equal(debt.detail, 'Faltam 13 parcelas');
});

check('accumulatedBlock: goals kept in an investment are told apart: the count is of the goals in the value, the others get a short note', () => {
  const one = S.accumulatedBlock(acc({ goals: { cents: 0, count: 1, inInvestmentsCount: 2 } }), money, []).rows[0];
  assert.equal(one.detail, '1 meta · 2 metas estão em Investimentos');
  const single = S.accumulatedBlock(acc({ goals: { cents: 100, count: 3, inInvestmentsCount: 1 } }), money, []).rows[0];
  assert.equal(single.detail, '3 metas · 1 meta está em Investimentos');
});

check('accumulatedBlock: an answer without inInvestmentsCount (older backend) keeps the goals line as it was', () => {
  assert.equal(S.accumulatedBlock(acc(), money, []).rows[0].detail, '3 metas');
  assert.equal(S.accumulatedBlock(acc({ goals: { cents: 0, count: 0, inInvestmentsCount: 0 } }), money, []).rows[0].detail, '0 metas');
});

check('accumulatedBlock: the Patrimônio row leads to the Patrimônio and has no number of its own', () => {
  const row = S.accumulatedBlock(acc(), money, []).rows[4];
  assert.equal(row.id, 'netWorth');
  assert.equal(row.title, 'Patrimônio');
  assert.equal(row.to, '/app/net-worth');
  assert.equal(row.amount, null);
  assert.equal(row.negative, false);
  assert.ok(row.detail);
});

// P47 #07: "Débito a quitar" shows one value (the debt); the invoice and the total live on Cartões and Patrimônio
check('accumulatedBlock: the debt row shows one value, and its line says only that it is today and the installments left', () => {
  const debt = S.accumulatedBlock(acc({ debt: { cents: 150_000, totalCents: 150_000, currentInvoiceCents: 30_000, installmentInvoices: 4, lastMonth: '2027-03' } }), money, [], null, undefined, { month: '2026-12' }).rows[3];
  assert.equal(debt.amount, '-R$ 1500,00');
  assert.equal(debt.detail, 'Hoje · Faltam 4 parcelas');
  assert.doesNotMatch(debt.detail, /R\$/, 'the line repeats a value');
});

check('accumulatedBlock: the household cardDebt of the route wins over the old debt block', () => {
  const cardDebt = { totalCents: 150_000, currentInvoiceCents: 30_000, currentInvoiceAmountCents: 40_000, previousOpenCents: 0, installmentInvoices: 4, lastMonth: '2027-03', cards: [] };
  const debt = S.accumulatedBlock(acc(), money, [], null, undefined, { month: '2026-12', cardDebt }).rows[3];
  assert.equal(debt.amount, '-R$ 1500,00');
  assert.equal(debt.detail, 'Hoje · Faltam 4 parcelas');
});

check('accumulatedBlock: with the new cardDebt the row still shows one value and says it is today', () => {
  const cardDebt = {
    totalCents: 150_000, currentInvoiceCents: 30_000, currentInvoiceAmountCents: 40_000, previousOpenCents: 0, installmentInvoices: 4, lastMonth: '2027-03',
    cards: [{ accountId: 'a', name: 'A', totalCents: 100_000, currentInvoiceCents: 20_000, currentInvoiceMonth: '2026-12', dueDate: '2026-12-12', state: 'closed' }],
  };
  const debt = S.accumulatedBlock(acc(), money, [], null, undefined, { month: '2026-12', cardDebt }).rows[3];
  assert.equal(debt.amount, '-R$ 1500,00');
  assert.equal(debt.detail, 'Hoje · Faltam 4 parcelas');
});

check('accumulatedBlock: the debt line never follows the month of the screen: it is the debt of today', () => {
  const noMonth = S.accumulatedBlock(acc({ debt: { cents: 150_000, totalCents: 150_000, currentInvoiceCents: 30_000, installmentInvoices: 0, lastMonth: null } }), money, [], null, undefined, { month: '2026-12' }).rows[3];
  assert.equal(noMonth.detail, 'Hoje', 'the debt of today, no month named (P47 #07: and no value repeated)');
  assert.equal(S.accumulatedBlock(acc(), money, [], null, undefined, { month: '2026-12' }).rows[3].detail, 'Faltam 13 parcelas', 'no invoice known: nothing said about a month');
});

check('accumulatedBlock: an old backend (no invoice, no cardDebt) keeps the old debt line', () => {
  const debt = S.accumulatedBlock(acc(), money, [], null, undefined, { month: '2026-12' }).rows[3];
  assert.equal(debt.amount, '-R$ 3250,00');
  assert.equal(debt.detail, 'Faltam 13 parcelas');
});

check('accumulatedBlock: one installment is singular; none leaves only the value', () => {
  const one = S.accumulatedBlock(acc({ debt: { cents: 5_000, installmentInvoices: 1, lastMonth: '2026-12' } }), money, []).rows[3];
  assert.equal(one.detail, 'Falta 1 parcela');
  const none = S.accumulatedBlock(acc({ debt: { cents: 5_000, installmentInvoices: 0, lastMonth: null } }), money, []).rows[3];
  assert.equal(none.detail, null);
  assert.equal(none.amount, '-R$ 50,00');
});

check('accumulatedBlock: a zero debt is not drawn as "-R$ 0,00"', () => {
  const row = S.accumulatedBlock(acc({ debt: { cents: 0, installmentInvoices: 0, lastMonth: null } }), money, []).rows[3];
  assert.equal(row.amount, 'R$ 0,00');
  assert.equal(row.negative, false);
});

check('accumulatedBlock: a debt the server could not read has no number, never zero', () => {
  const row = S.accumulatedBlock(acc({ debt: null }), money, []).rows[3];
  assert.equal(row.amount, null);
  assert.equal(row.negative, false);
  assert.equal(row.detail, 'Não deu para calcular');
});

check('accumulatedBlock: estimated values carry the mark', () => {
  const rows = S.accumulatedBlock(acc({ investments: { cents: 1_100_000, estimated: true } }), money, []).rows;
  assert.equal(rows[1].amount, '≈ R$ 11000,00');
  assert.equal(rows[2].amount, '≈ R$ 1200,00');
});

check('accumulatedBlock: the portfolio warning shows only on the Investimentos row', () => {
  const rows = S.accumulatedBlock(acc(), money, [divergent]).rows;
  assert.equal(rows[1].warning, 'Carteira diferente do banco');
  for (const i of [0, 2, 3]) assert.equal(rows[i].warning, null);
});

check('accumulatedBlock: a portfolio that matches, or could not be read, raises no warning', () => {
  assert.equal(S.accumulatedBlock(acc(), money, [aligned]).rows[1].warning, null);
  assert.equal(S.accumulatedBlock(acc(), money, [{ ...divergent, blocked: 'expired' }]).rows[1].warning, null);
  assert.equal(S.accumulatedBlock(acc(), money, []).rows[1].warning, null);
});

// ---- renda do mês ----------------------------------------------------------------------------------------

check('incomeBlock: received of expected, with the three entries', () => {
  const v = S.incomeBlock({ receivedCents: 300_000, expectedCents: 520_000 }, money);
  assert.equal(v.received, 'R$ 3000,00');
  assert.equal(v.expected, 'de R$ 5200,00 previstos');
  assert.deepEqual(v.links.map((l: { label: string; to: string }) => [l.label, l.to]), [
    ['Vínculos', '/app/income'],
    ['Simulador', '/app/income/simulator'],
    ['Calendário', '/app/income/calendar'],
  ]);
});

check('incomeBlock: without an expectation, only what was received', () => {
  const v = S.incomeBlock({ receivedCents: 300_000, expectedCents: null }, money);
  assert.equal(v.received, 'R$ 3000,00');
  assert.equal(v.expected, null);
});

check('incomeBlock: nothing about the budget base income (that is the Gastos screen)', () => {
  assert.ok(!JSON.stringify(S.incomeBlock({ receivedCents: 1, expectedCents: 2 }, money)).toLowerCase().includes('renda-base'));
});

// ---- economia confirmada ---------------------------------------------------------------------------------

const item = (n: number, over: Record<string, unknown> = {}) => ({
  key: `k${n}`,
  label: `Assinatura ${n}`,
  realizedCents: 1_000 * n,
  confirmedMonths: 2,
  decidedMonth: '2026-10',
  ...over,
});

check('confirmedBlock: total and the items, "Cancelado em outubro, 2 meses sem cobrança"', () => {
  const v = S.confirmedBlock({ realizedCents: 3_000, count: 2, items: [item(1), item(2)] }, money);
  assert.equal(v.total, 'R$ 30,00');
  assert.equal(v.items.length, 2);
  assert.equal(v.items[0].title, 'Assinatura 1');
  assert.equal(v.items[0].detail, 'Cancelado em outubro, 2 meses sem cobrança');
  assert.equal(v.items[0].amount, 'R$ 10,00');
  assert.equal(v.more, null);
  assert.equal(v.to, '/app/spending');
});

check('confirmedBlock: one month is singular, and a missing month leaves only "Cancelado"', () => {
  const v = S.confirmedBlock({ realizedCents: 1, count: 2, items: [item(1, { confirmedMonths: 1 }), item(2, { decidedMonth: null, confirmedMonths: 0 })] }, money);
  assert.equal(v.items[0].detail, 'Cancelado em outubro, 1 mês sem cobrança');
  assert.equal(v.items[1].detail, 'Cancelado');
});

check('confirmedBlock: at most three items, then "e mais N"', () => {
  const v = S.confirmedBlock({ realizedCents: 10_000, count: 5, items: [item(1), item(2), item(3), item(4)] }, money);
  assert.equal(S.CONFIRMED_ITEMS_SHOWN, 3);
  assert.equal(v.items.length, 3);
  assert.equal(v.more, 'e mais 2');
});

check('confirmedBlock: a read that failed has no number, never zero', () => {
  const v = S.confirmedBlock(null, money);
  assert.equal(v.unavailable, true);
  assert.equal(v.total, null);
  assert.deepEqual(v.items, []);
});

// P47 #07: a block that cannot calculate is not drawn (it only said "Não foi possível calcular")
check('hasConfirmed: drawn when there is one; hidden when there is none or when it cannot be calculated', () => {
  assert.equal(S.hasConfirmed({ realizedCents: 100, count: 1, items: [item(1)] }), true);
  assert.equal(S.hasConfirmed(null), false);
  assert.equal(S.hasConfirmed({ realizedCents: 0, count: 0, items: [] }), false);
});
