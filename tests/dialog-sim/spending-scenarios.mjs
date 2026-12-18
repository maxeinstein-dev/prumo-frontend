// P39 L1: the REAL Gastos screen under jsdom with a fake server: "Novo teto" (also on the empty screen), a ceiling below what
// the month already spent (warning and "Começar em <mês seguinte>"), and the "Reduzir" dialog on a category with no average.
// Registered by scenarios.mjs, names SP* and RD*. Every value is invented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atWidth, countMoney, serveDemo } from './demo-guard.mjs';

const HOUSE = 'house-sp-1';
const USER = 'user-sp-1';
const ptBR = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/i18n/pt-BR.json'), 'utf8'));
const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function registerSpendingScenarios({ B, w, fake, scenario, flush, all, click }) {
  let current = null;
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const monthKey = `${now.getFullYear()}-${two(now.getMonth() + 1)}`;
  const nextIndex = (now.getMonth() + 1) % 12;
  const nextMonthKey = `${nextIndex === 0 ? now.getFullYear() + 1 : now.getFullYear()}-${two(nextIndex + 1)}`;
  const nextMonthName = MONTHS_PT[nextIndex];

  const INCOME_BASE = { month: monthKey, effective: null, source: null, automatic: null, manual: null, current: null, suggestion: null, history: [] };
  const HOME = { month: monthKey, elapsedPercent: 40, savings: { savedCents: 0, goalCents: 0, accumulatedCents: 0, estimated: false }, watch: { items: [], categories: [] } };
  const REVIEW = { month: monthKey, suggestions: [], decisions: [], totals: { yearlyCents: 0, onceCents: 0, realizedCents: 0 } };
  const overview = (breakdown = []) => ({ summary: { totalIncome: 0, totalExpense: 0 }, categoryBreakdown: breakdown, monthlyComparison: [] });
  const ceilingRow = (over = {}) => ({ budgetId: 'b-old', categoryName: 'TRANSPORT', type: 'EXPENSE', monthlyLimit: 300, spending: 100, measured: 100, remaining: 200, percentage: 33, isOverBudget: false, limitForm: 'fixed', incomeSharePercent: null, month: monthKey, ...over });

  const serve = ({ budgets = [], breakdown = [], usualMeasure, routes = {} } = {}) => {
    const answers = {
      '/budgets/summary': { budgets, totalLimit: 0, totalSpending: 0, ...(usualMeasure ? { usualMeasure } : {}) },
      '/budgets/income-base': INCOME_BASE,
      '/dashboard/home': HOME,
      '/review': REVIEW,
      '/dashboard/overview': overview(breakdown),
      ...routes,
    };
    fake.people = async (method, url) => {
      const answer = answers[url];
      if (method === 'GET' && answer !== undefined) return { status: 200, body: { success: true, data: typeof answer === 'function' ? answer() : answer } };
      throw Object.assign(new Error(`not found: ${url}`), { status: 404 });
    };
  };

  function reset() {
    globalThis.__currentUser = { uid: USER };
    globalThis.__defaultHousehold = HOUSE;
    globalThis.__categoriesPayload = [];
    globalThis.__translations = undefined;
    globalThis.__toasts = [];
    w.localStorage.clear();
    fake.calls.length = 0;
    fake.createBudgetFails = false;
    fake.deleteBudgetFails = false;
  }
  const client = () => new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  async function mount(element) {
    document.body.innerHTML = '<div id="root"></div>';
    const root = B.createRoot(document.getElementById('root'));
    await B.act(async () => {
      root.render(B.createElement(B.QueryClientProvider, { client: client() },
        B.createElement(B.MemoryRouter, { initialEntries: ['/app/spending'] }, B.createElement(B.SelectedMonthProvider, null, element))));
    });
    current = { root };
    await flush(80);
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    document.body.innerHTML = '';
  }
  const as = (name, fn) => scenario(name, async () => {
    reset();
    try { await fn(); } finally { await unmount(); reset(); }
  });
  const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
  const dialogBtn = (re) => all('[role=dialog] button').find((b) => re.test((b.textContent ?? '').trim()));
  const budgetCalls = () => fake.calls.filter((c) => c.kind === 'create-budget' || c.kind === 'update-budget');
  async function choose(el, value) {
    assert.ok(el, 'select missing');
    await B.act(async () => { el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); });
    await flush(10);
  }
  async function typeMoney(el, keys) {
    assert.ok(el, 'amount field missing');
    await B.act(async () => { el.blur(); el.focus(); });
    await flush(2);
    for (const key of keys) {
      await B.act(async () => {
        el.setRangeText(key, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
      });
      await flush(2);
    }
  }
  const categorySelect = () => document.querySelector('[role=dialog] select');
  // P47 #01: the ceiling, its origin and "Editar teto" open with a tap on the category
  async function openCategory(index = 0) {
    const button = all('[data-testid="spending-category-open"]')[index];
    assert.ok(button, 'no category to open');
    await click(button);
  }
  async function editCeiling() {
    await openCategory();
    await click(byId('spending-edit-ceiling'));
  }

  async function openNewCeiling() {
    const button = byId('spending-new-ceiling');
    assert.ok(button, 'no "Novo teto" button on the Gastos screen');
    await click(button);
    assert.ok(document.querySelector('[role=dialog]'), 'the dialog did not open');
  }

  // ---- Novo teto ---------------------------------------------------------------------------------------------------
  as('SP1 an empty Gastos screen has "Novo teto"; picking the category and typing the amount creates the ceiling of the month', async () => {
    serve();
    await mount(B.createElement(B.SpendingPage));
    assert.ok(byId('spending-categories-empty'), 'the empty state is not on screen');
    await openNewCeiling();
    assert.match(document.querySelector('[role=dialog]').textContent, /Novo teto/);
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.categoryName, c.payload.month, c.payload.type, c.payload.monthlyLimit]), [
      ['create-budget', 'FOOD', `${monthKey}-01`, 'EXPENSE', 600],
    ]);
    assert.ok(!document.querySelector('[role=dialog]'), 'the dialog stayed open after saving');
    assert.ok(globalThis.__toasts.some(([kind]) => kind === 'success'), 'no notice that the ceiling was saved');
  });

  as('SP2 with ceilings on screen "Novo teto" is still there and offers only the categories without a ceiling', async () => {
    serve({ budgets: [ceilingRow()] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    const values = [...categorySelect().options].map((o) => o.value);
    assert.ok(values.includes('FOOD'), 'FOOD is not offered');
    assert.ok(!values.includes('TRANSPORT'), 'a category that already has a ceiling is offered');
    assert.ok(values.includes('GENERAL'), 'the general ceiling is not offered');
  });

  as('SP3 saving without choosing the category says so and sends nothing', async () => {
    serve();
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await typeMoney(byId('ceiling-field'), '60000');
    await click(byId('ceiling-save'));
    await flush(10);
    assert.equal(budgetCalls().length, 0);
    assert.match(byId('ceiling-error')?.textContent ?? '', /categoria/i);
  });

  // ---- teto abaixo do gasto do mês ----------------------------------------------------------------------------------
  as('SP4 a ceiling below what the month already spent warns, and offers to start next month instead', async () => {
    serve({ breakdown: [{ name: 'FOOD', income: 0, expense: 750, total: -750 }] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    const warning = byId('ceiling-below-spent');
    assert.ok(warning, 'no warning about the ceiling being below the spending');
    assert.match(warning.textContent, /R\$ 750\.00/);
    assert.match(warning.textContent, /R\$ 600\.00/);
    const next = dialogBtn(new RegExp(`Começar em ${nextMonthName}`, 'i'));
    assert.ok(next, `no "Começar em ${nextMonthName}" button`);
    await click(next);
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.categoryName, c.payload.month, c.payload.monthlyLimit]), [
      ['create-budget', 'FOOD', `${nextMonthKey}-01`, 600],
    ]);
  });

  as('SP5 the warning does not block: "Salvar neste mês" saves it in the month shown', async () => {
    serve({ breakdown: [{ name: 'FOOD', income: 0, expense: 750, total: -750 }] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.payload.month, c.payload.monthlyLimit]), [[`${monthKey}-01`, 600]]);
  });

  as('SP6 a ceiling above the spending has no warning and no "Começar em" button', async () => {
    serve({ breakdown: [{ name: 'FOOD', income: 0, expense: 750, total: -750 }] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '90000');
    assert.equal(byId('ceiling-below-spent'), null);
    assert.equal(dialogBtn(/Começar em/i), undefined);
  });

  as('SP7 editing a ceiling below its own spending warns too, and starting next month leaves this month as it is', async () => {
    serve({ budgets: [ceilingRow({ categoryName: 'FOOD', budgetId: 'b-food', monthlyLimit: 900, spending: 750, measured: 750 })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    assert.ok(document.querySelector('[role=dialog]'));
    await typeMoney(byId('ceiling-field'), '60000');
    assert.ok(byId('ceiling-below-spent'), 'no warning on an edit');
    await click(dialogBtn(new RegExp(`Começar em ${nextMonthName}`, 'i')));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.month, c.payload.monthlyLimit]), [['create-budget', `${nextMonthKey}-01`, 600]]);
  });


  // ---- a medida do teto novo (P39 L1): a dos outros orçamentos ---------------------------------------------------------
  as('SP8 "Novo teto" is measured like the other budgets of the month (own share), WHOLE when the server says nothing', async () => {
    serve({ usualMeasure: 'OWN_SHARE' });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.payload.categoryName, c.payload.measure]), [['FOOD', 'OWN_SHARE']]);
    fake.calls.length = 0;
    await unmount();
    serve();
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => c.payload.measure), ['WHOLE']);
  });

  as('SP9 the warning of a ceiling measured by own share compares with the own share, not with the whole spending', async () => {
    serve({ usualMeasure: 'OWN_SHARE', breakdown: [{ name: 'FOOD', income: 0, expense: 750, ownExpense: 400, total: -750 }] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    assert.equal(byId('ceiling-below-spent'), null, '600 is above the own share (400): no warning');
    await typeMoney(byId('ceiling-field'), '30000');
    const warning = byId('ceiling-below-spent');
    assert.ok(warning, 'no warning below the own share');
    assert.match(warning.textContent, /R\$ 400\.00/);
  });

  as('SP10 editing a ceiling that comes from an earlier month keeps its measure in the new one', async () => {
    serve({ usualMeasure: 'WHOLE', budgets: [ceilingRow({ categoryName: 'FOOD', budgetId: 'b-food', monthlyLimit: 900, month: '2020-01', measure: 'OWN_SHARE' })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await typeMoney(byId('ceiling-field'), '80000');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.measure]), [['create-budget', 'OWN_SHARE']]);
  });

  // ---- P32 L5: o que só a tela Orçamentos fazia, agora em Gastos ---------------------------------------------------------
  const openMore = async () => {
    const toggle = byId('ceiling-more');
    assert.ok(toggle, 'no "Mais opções" in the ceiling dialog');
    await click(toggle);
  };
  const thisMonthIndex = now.getMonth();
  const monthAfter = (n) => { const d = new Date(now.getFullYear(), thisMonthIndex + n, 1); return `${d.getFullYear()}-${two(d.getMonth() + 1)}`; };

  as('SP11 "Mais opções" starts closed; open, it shows the measure (the usual one by default) and the last month', async () => {
    serve({ usualMeasure: 'OWN_SHARE' });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    assert.equal(byId('ceiling-more').getAttribute('aria-expanded'), 'false');
    assert.equal(byId('ceiling-measure-OWN_SHARE'), null, 'the measure is visible before opening');
    assert.equal(byId('ceiling-end'), null, 'the end month is visible before opening');
    await openMore();
    assert.equal(byId('ceiling-more').getAttribute('aria-expanded'), 'true');
    assert.equal(byId('ceiling-measure-OWN_SHARE').checked, true, 'the usual measure is not the default');
    assert.equal(byId('ceiling-measure-WHOLE').checked, false);
    assert.equal(byId('ceiling-end').value, '', 'a new ceiling has no end');
  });

  as('SP12 a ceiling created from Gastos with the own-share measure and a last month saves both', async () => {
    serve();
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await openMore();
    await click(byId('ceiling-measure-OWN_SHARE'));
    await choose(byId('ceiling-end'), monthAfter(3));
    await click(byId('ceiling-save'));
    await flush(30);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.categoryName, c.payload.measure, c.payload.endMonth ?? null, c.payload.id ?? null]), [
      ['create-budget', 'FOOD', 'OWN_SHARE', null, null],
      ['update-budget', undefined, undefined, `${monthAfter(3)}-01`, 'budget-new'],
    ]);
    assert.ok(!document.querySelector('[role=dialog]'), 'the dialog stayed open');
  });

  as('SP13 a last month before the month the ceiling starts is refused and nothing is sent', async () => {
    serve({ breakdown: [{ name: 'FOOD', income: 0, expense: 750, total: -750 }] });
    await mount(B.createElement(B.SpendingPage));
    await openNewCeiling();
    await choose(categorySelect(), 'FOOD');
    await typeMoney(byId('ceiling-field'), '60000');
    await openMore();
    await choose(byId('ceiling-end'), monthKey);
    await click(byId('ceiling-start-next'));
    await flush(20);
    assert.equal(budgetCalls().length, 0);
    assert.match(byId('ceiling-error')?.textContent ?? '', /último mês/i);
  });

  as('SP14 editing a ceiling lets the measure change and the end be set and taken away', async () => {
    serve({ budgets: [ceilingRow({ categoryName: 'FOOD', budgetId: 'b-food', monthlyLimit: 900, endMonth: monthAfter(2), measure: 'WHOLE' })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await openMore();
    assert.equal(byId('ceiling-measure-WHOLE').checked, true);
    assert.equal(byId('ceiling-end').value, monthAfter(2), 'the saved end is not shown');
    await click(byId('ceiling-measure-OWN_SHARE'));
    await choose(byId('ceiling-end'), '');
    await click(byId('ceiling-save'));
    await flush(20);
    assert.deepEqual(budgetCalls().map((c) => [c.kind, c.payload.id, c.payload.measure, c.payload.endMonth]), [['update-budget', 'b-food', 'OWN_SHARE', null]]);
  });

  as('SP15 apagar teto: a ceiling that starts in the month is deleted, after a confirmation', async () => {
    serve({ budgets: [ceilingRow({ budgetId: 'b-del' })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await click(byId('ceiling-delete'));
    assert.equal(fake.calls.filter((c) => c.kind === 'delete-budget').length, 0, 'deleted without asking');
    await click(byId('ceiling-delete-confirm'));
    await flush(20);
    assert.deepEqual(fake.calls.filter((c) => c.kind === 'delete-budget' || c.kind === 'update-budget').map((c) => [c.kind, c.payload.id]), [['delete-budget', 'b-del']]);
    assert.ok(!document.querySelector('[role=dialog]'), 'the dialog stayed open');
    assert.ok(globalThis.__toasts.some(([kind]) => kind === 'success'), 'no notice that the ceiling was deleted');
  });

  as('SP16 "Voltar" in the confirmation deletes nothing', async () => {
    serve({ budgets: [ceilingRow({ budgetId: 'b-del' })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await click(byId('ceiling-delete'));
    await click(byId('ceiling-delete-back'));
    await flush(10);
    assert.equal(fake.calls.filter((c) => c.kind === 'delete-budget').length, 0);
    assert.ok(byId('ceiling-save'), 'the form did not come back');
  });

  as('SP17 apagar a ceiling that comes from an earlier month ends it in the month before this one (the past keeps it)', async () => {
    serve({ budgets: [ceilingRow({ budgetId: 'b-old', month: '2020-01' })] });
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await click(byId('ceiling-delete'));
    await click(byId('ceiling-delete-confirm'));
    await flush(20);
    const before = monthAfter(-1);
    assert.deepEqual(fake.calls.filter((c) => c.kind === 'delete-budget' || c.kind === 'update-budget').map((c) => [c.kind, c.payload.id, c.payload.endMonth ?? null]), [['update-budget', 'b-old', `${before}-01`]]);
  });

  as('SP18 a failed delete says so and keeps the dialog open', async () => {
    serve({ budgets: [ceilingRow({ budgetId: 'b-del' })] });
    fake.deleteBudgetFails = true;
    await mount(B.createElement(B.SpendingPage));
    await editCeiling();
    await click(byId('ceiling-delete'));
    await click(byId('ceiling-delete-confirm'));
    await flush(20);
    assert.ok(document.querySelector('[role=dialog]'), 'the dialog closed on an error');
    assert.ok(byId('ceiling-error'), 'no error shown');
    fake.deleteBudgetFails = false;
  });

  as('SP19 the Ctrl+K "Novo orçamento" handler registered by Gastos opens "Novo teto"', async () => {
    serve();
    await mount(B.createElement(B.SpendingPage));
    const handler = globalThis.__handlers?.newBudget;
    assert.equal(typeof handler, 'function', 'Gastos did not register the newBudget handler');
    await B.act(async () => { handler(); });
    await flush(20);
    assert.match(document.querySelector('[role=dialog]')?.textContent ?? '', /Novo teto/);
  });


  // ---- P47 #01: one line per category ---------------------------------------------------------------------------
  const text = () => document.querySelector('[data-testid="spending-screen"]').textContent;

  as('P47-1a a category is one line: name, bar and "resta"; the ceiling and "Editar teto" only after a tap', async () => {
    serve({ budgets: [ceilingRow()] });
    await mount(B.createElement(B.SpendingPage));
    const row = byId('spending-category');
    assert.match(row.textContent, /resta R\$ 200\.00/);
    assert.doesNotMatch(text(), /R\$ 300\.00/, 'the ceiling is on screen before the tap');
    assert.equal(byId('spending-edit-ceiling'), null, '"Editar teto" before the tap');
    await openCategory();
    assert.match(byId('spending-category-detail').textContent, /Gasto R\$ 100\.00 de R\$ 300\.00/);
    assert.ok(byId('spending-edit-ceiling'), 'no "Editar teto" after the tap');
  });

  as('P47-1b a category past its ceiling says "passa R$ X" on its line', async () => {
    serve({ budgets: [ceilingRow({ spending: 350, measured: 350, remaining: -50, percentage: 117, isOverBudget: true })] });
    await mount(B.createElement(B.SpendingPage));
    assert.match(byId('spending-category').textContent, /passa R\$ 50\.00/);
  });

  as('P47-1c the income base left the top of Gastos (it stays in the category by share and in Ajustes)', async () => {
    serve({ budgets: [ceilingRow()] });
    await mount(B.createElement(B.SpendingPage));
    assert.equal(byId('spending-base-line'), null);
    assert.equal(byId('spending-base-edit'), null);
  });

  as('P47-1d "Onde cortar" starts closed with the total and the count; the list and its actions open with taps', async () => {
    const cut = (key, monthly) => ({ kind: 'FIXED', key, label: `Assinatura ${key}`, monthlyCents: monthly, yearlyCents: monthly * 12, period: 'year', accountName: 'Cartão Teste', categoryName: 'ENTERTAINMENT' });
    serve({ routes: { '/review': { ...REVIEW, suggestions: [cut('a', 3990), cut('b', 2190)], totals: { yearlyCents: 74160, onceCents: 0, realizedCents: 0 } } } });
    await mount(B.createElement(B.SpendingPage));
    const open = byId('spending-cut-open');
    assert.ok(open, 'no closed "Onde cortar"');
    assert.match(open.textContent, /R\$ 741\.60/);
    assert.match(open.textContent, /2 sugestões/);
    assert.equal(byId('spending-cut-item'), null, 'the list is open before the tap');
    await click(open);
    assert.equal(all('[data-testid="spending-cut-item"]').length, 2);
    assert.ok(!all('button').some((b) => /Dispensar/.test(b.textContent ?? '')), 'actions before tapping the suggestion');
    await click(all('[data-testid="spending-cut-item-open"]')[0]);
    assert.ok(all('button').some((b) => /Dispensar/.test(b.textContent ?? '')), 'no actions after tapping the suggestion');
  });

  as('P47-1e "Gastos dos últimos meses" is one line, without a row per month', async () => {
    const months = [{ month: '2026-10', income: 0, expense: 4780.65 }, { month: '2026-11', income: 0, expense: 5029.65 }, { month: '2026-12', income: 0, expense: 4095.95 }];
    serve({ routes: { '/dashboard/overview': { ...overview(), monthlyComparison: months } } });
    await mount(B.createElement(B.SpendingPage));
    assert.equal(all('[data-testid="spending-month"]').length, 0);
    assert.ok(byId('spending-change'), 'no comparison line');
  });

  // P47 #25: the same ceiling at both widths (one screen for every width)
  for (const wide of [false, true]) {
    as(`P47-1f guard: Gastos on the answers of the demo shows at most 12 values of money${wide ? ' (computer)' : ''}`, async () => {
      await atWidth(w, wide, async () => {
        serveDemo(fake, B);
        await mount(B.createElement(B.SpendingPage));
        await flush(40);
        assert.ok(byId('spending-category'), 'the demo did not draw the categories');
        const count = countMoney(text());
        assert.ok(count <= 12, `Gastos shows ${count} values of money (goal: at most 12)`);
        await unmount();
      });
    });
  }

  // ---- Reduzir sem média ----------------------------------------------------------------------------------------------
  const zeroPreview = { categoryName: 'SHOPPING', percent: 10, baselineCents: 0, baselineMonths: [], limitCents: 0, startMonth: monthKey, currentLimitCents: null, higherThanCurrent: false, laterBudgetMonth: null, noBaseline: true, budgetId: null };
  async function mountReduce(preview) {
    fake.people = async (method, url) => {
      if (method === 'GET' && url === '/review/reductions') return { status: 200, body: { success: true, data: preview } };
      throw Object.assign(new Error(`not found: ${url}`), { status: 404 });
    };
    const tx = (key, vars) => B.reviewText(null, key, vars);
    await mount(B.createElement(B.ReduceCategoryDialog, {
      target: { suggestion: { kind: 'INCREASE', key: 'SHOPPING@x', categoryName: 'SHOPPING' }, title: 'Compras' },
      householdId: HOUSE, month: monthKey, tx, money: (cents) => `R$ ${(cents / 100).toFixed(2)}`, onClose: () => {}, onDone: () => {},
    }));
  }

  as('RD1 "Reduzir" on a category with no average explains why, instead of "Não foi possível salvar"', async () => {
    await mountReduce(zeroPreview);
    const text = document.querySelector('[role=dialog]').textContent;
    assert.doesNotMatch(text, /Não foi possível/, 'the dialog still says it could not save');
    assert.match(text, /não há média/i, "no explanation about the missing average");
    const confirm = dialogBtn(/Criar o orçamento|Trocar o teto|Subir o teto/);
    assert.ok(confirm, 'no confirm button');
    assert.equal(confirm.disabled, true, 'the button saves a ceiling with no starting point');
  });

  as('RD2 "Reduzir" on a category with an average still shows the ceiling it would create', async () => {
    await mountReduce({ ...zeroPreview, categoryName: 'FOOD', baselineCents: 20000, baselineMonths: ['2026-08', '2026-09', '2026-10'], limitCents: 18000, noBaseline: false });
    const text = document.querySelector('[role=dialog]').textContent;
    assert.match(text, /R\$ 180\.00/);
    assert.equal(dialogBtn(/Criar o orçamento/).disabled, false);
  });

  // ---- P49 ticket 13: the refusals of the server say the reason in the app's words ------------------------------------
  const refusal = (status, code, message, params) =>
    B.ApiErrorLogic.toApiError(status, { success: false, error: { code, message, ...(params ? { params } : {}) } });

  for (const wide of [false, true]) {
    as(`P49-13a "Novo teto" refused with BUDGET_EXISTS shows the app's text, not the server's sentence${wide ? ' (computer)' : ''}`, async () => {
      await atWidth(w, wide, async () => {
        assert.ok(ptBR.err_BUDGET_EXISTS, 'no Portuguese text for BUDGET_EXISTS');
        serve();
        fake.createBudgetFails = refusal(400, 'BUDGET_EXISTS', 'Budget already exists for this category and month');
        await mount(B.createElement(B.SpendingPage));
        await openNewCeiling();
        await choose(categorySelect(), 'FOOD');
        await typeMoney(byId('ceiling-field'), '60000');
        await click(byId('ceiling-save'));
        await flush(20);
        assert.equal(budgetCalls().length, 1, 'the ceiling did not reach the server');
        assert.ok(document.querySelector('[role=dialog]'), 'the dialog closed on a refusal');
        const shown = byId('ceiling-error')?.textContent ?? '';
        assert.equal(shown, ptBR.err_BUDGET_EXISTS);
        assert.doesNotMatch(shown, /Budget already|código/);
        await unmount();
      });
    });
  }

  as('P49-13b "Reduzir" refused because a later ceiling would take over says so, instead of "Não foi possível salvar"', async () => {
    assert.ok(ptBR.err_REVIEW_LATER_BUDGET, 'no Portuguese text for REVIEW_LATER_BUDGET');
    const preview = { ...zeroPreview, categoryName: 'FOOD', baselineCents: 20000, baselineMonths: ['2026-08', '2026-09', '2026-10'], limitCents: 18000, noBaseline: false };
    await mountReduce(preview);
    // POST /review/reductions reaches the fake's `confirm` (the stub of utils/api)
    const before = fake.confirm;
    fake.confirm = async (url) => {
      assert.equal(url, '/review/reductions');
      throw refusal(400, 'REVIEW_LATER_BUDGET', 'A budget of this category already starts in 2027-02 and would take over from then on: change that one instead', { month: '2027-02' });
    };
    try {
      await click(dialogBtn(/Criar o orçamento/));
      await flush(30);
    } finally { fake.confirm = before; }
    assert.ok(fake.calls.some((c) => c.kind === 'confirm' && c.url === '/review/reductions'), 'the reduction did not reach the server');
    const text = document.querySelector('[role=dialog]').textContent;
    assert.ok(text.includes(ptBR.err_REVIEW_LATER_BUDGET), text);
    assert.doesNotMatch(text, /Não foi possível salvar|already starts/);
  });
}
