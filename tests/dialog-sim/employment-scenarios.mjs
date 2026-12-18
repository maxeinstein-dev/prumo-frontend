// P40 L1: the REAL job form (EmploymentFormDialog) under jsdom.
// (1) Nobody is marked "this is me": the owner is "Você", the form saves, and the body leaves personId out (the server makes
//     the person). (2) A new job creates the salary recurrence and sends the gross salary. (3) A free recurrence that looks like
//     the salary is offered first: link to it, or create another anyway. (4) The recurrence list asks only for income ones.
// Registered by scenarios.mjs, names EMP*. Invented data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lendDom } from './dom-lend.mjs';

export function registerEmploymentScenarios({ B, w, fake, scenario, flush, click }) {
  if (!B.EmploymentFormDialog) return;
  const ptBR = JSON.parse(fs.readFileSync(new URL('../../src/i18n/pt-BR.json', import.meta.url), 'utf8'));
  const ACCOUNTS = [
    { id: 'acc-main', householdId: 'h1', name: 'Conta Principal', type: 'CHECKING', isActive: true, availableBalance: 5000, totalBalance: 5000 },
    { id: 'acc-card', householdId: 'h1', name: 'Cartao Teste', type: 'CREDIT', closingDay: 25, isActive: true, availableBalance: 1000, totalBalance: 1000 },
  ];
  let current = null;
  let restoreDom = null;

  async function mount({ people = [], recurrences = [], similar = false } = {}) {
    document.body.innerHTML = '<div id="root"></div>';
    w.localStorage.clear();
    restoreDom = lendDom(w);
    globalThis.__translations = ptBR;
    globalThis.__accountsPayload = { accounts: ACCOUNTS, totals: [] };
    globalThis.__recurringPayload = recurrences;
    globalThis.__toasts = [];
    globalThis.__currentUser = { uid: 'u1' };
    globalThis.__defaultHousehold = 'h1';
    fake.calls = [];
    fake.confirm = async (url, payload) => {
      // The server's rule of "looks like the salary" (the real one is tested in the backend): 409 with the candidate
      if (similar && url === '/payroll/employments' && payload.createSalaryRecurrence && !payload.ignoreSimilarRecurrence) {
        // As the interceptor builds it (P49 ticket 16): the candidate travels in params (details stays, for an old app).
        throw B.ApiErrorLogic.toApiError(409, { success: false, error: {
          code: 'SIMILAR_SALARY_RECURRENCE', message: 'A similar salary recurrence already exists',
          details: { id: ['rec-old'], description: ['Salário Empresa Exemplo'], amount: ['2400'] },
          params: { id: 'rec-old', description: 'Salário Empresa Exemplo', amount: 2400 },
        } });
      }
      return { data: { id: 'emp-new' } };
    };
    fake.people = async (method, url) => {
      if (method === 'GET' && url === '/people') return { status: 200, body: { success: true, data: people } };
      if (method === 'GET' && url === '/payroll/employments') return { status: 200, body: { success: true, data: [] } };
      return { status: 200, body: { success: true, data: {} } };
    };
    const qc = new B.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    const root = B.createRoot(document.getElementById('root'));
    const element = B.createElement(B.EmploymentFormDialog, { open: true, onClose() {}, householdId: 'h1', employment: null });
    await B.act(async () => { root.render(B.createElement(B.QueryClientProvider, { client: qc }, element)); });
    await flush(40);
    current = { root };
  }
  async function unmount() {
    if (!current) return;
    const { root } = current;
    current = null;
    await B.act(async () => { root.unmount(); });
    await flush(20);
    document.body.innerHTML = '';
    delete globalThis.__translations;
    delete globalThis.__recurringPayload;
    restoreDom?.();
    restoreDom = null;
  }
  const as = (name, fn) => scenario(name, async () => { try { await fn(); } finally { await unmount(); } });

  async function setText(id, value) {
    const el = document.getElementById(id);
    assert.ok(el, `${id} missing`);
    const proto = el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype;
    await B.act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
    await flush(2);
  }
  async function typeMoney(id, digits) {
    const el = document.getElementById(id);
    assert.ok(el, `${id} missing`);
    await B.act(async () => { el.blur(); el.focus(); });
    for (const key of digits) {
      await B.act(async () => {
        el.setRangeText(key, el.selectionStart, el.selectionEnd, 'end');
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
      });
    }
    await flush(2);
  }
  async function fillAndSave({ employer = 'Empresa Exemplo' } = {}) {
    await setText('income-employer', employer);
    await setText('income-admission', '2025-01-10');
    await typeMoney('income-gross', '300000');
    await setText('income-account', 'acc-main');
    const form = document.querySelector('form');
    await B.act(async () => { form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); });
    await flush(30);
  }
  const posts = () => fake.calls.filter((c) => c.kind === 'confirm' && c.url === '/payroll/employments');

  as('EMP1 nobody marked "this is me": the owner is "Você", the form saves and the body has no personId, the recurrence is created and the gross goes along', async () => {
    await mount({ people: [{ id: 'p-bia', householdId: 'h1', name: 'Bia', aliases: [], userId: null, isMe: false, isActive: true }] });
    const owner = document.getElementById('income-person');
    assert.equal(owner.value, '', 'the default owner is "you"');
    assert.equal(owner.options[0].textContent, 'Você');
    assert.ok(![...owner.options].some((o) => /Cadastre/.test(o.textContent)));
    assert.equal(document.getElementById('income-recurrence').value, '__new_salary_recurrence__', 'a new job creates the salary recurrence by default');
    await fillAndSave();
    assert.equal(posts().length, 1, `calls: ${JSON.stringify(fake.calls.map((c) => c.url))}`);
    const body = posts()[0].payload.body ?? posts()[0].payload;
    assert.equal('personId' in body, false);
    assert.equal(body.createSalaryRecurrence, true);
    assert.equal(body.recurringTransactionId, null);
    assert.equal(body.grossSalary, 3000);
    assert.equal(body.accountId, 'acc-main');
    assert.equal(body.householdId, 'h1');
  });

  as('EMP2 no person at all: the old "Cadastre uma pessoa antes" block is gone and the form can be saved', async () => {
    await mount({ people: [] });
    assert.ok(!/Cadastre a pessoa na área Pessoas/.test(document.body.textContent));
    await fillAndSave();
    assert.equal(posts().length, 1);
  });

  as('EMP3 the person marked "this is me" is the "Você" option, not listed twice', async () => {
    await mount({ people: [{ id: 'p-me', householdId: 'h1', name: 'Ana Teste', aliases: [], userId: 'u1', isMe: true, isActive: true }, { id: 'p-bia', householdId: 'h1', name: 'Bia', aliases: [], userId: null, isMe: false, isActive: true }] });
    const owner = document.getElementById('income-person');
    assert.deepEqual([...owner.options].map((o) => o.textContent), ['Você', 'Bia']);
  });

  as('EMP4 the server answers 409 with a similar recurrence: the offer shows it; "link" sends its id and no creation', async () => {
    await mount({ similar: true });
    await fillAndSave();
    assert.equal(posts().length, 1, 'the one attempt the server refused');
    assert.ok(document.querySelector('[data-testid=income-similar-offer]'), 'the offer is on screen');
    assert.match(document.body.textContent, /Salário Empresa Exemplo/);
    assert.ok(!(fake.calls.some((c) => c.url === '/payroll/simulate/net')), 'the form no longer calculates a net to compare');
    await click(document.querySelector('[data-testid=income-similar-link]'));
    await flush(30);
    assert.equal(posts().length, 2);
    const body = posts()[1].payload.body ?? posts()[1].payload;
    assert.equal(body.recurringTransactionId, 'rec-old');
    assert.equal('createSalaryRecurrence' in body, false);
    assert.equal(body.grossSalary, 3000);
  });

  as('EMP5 "create another anyway" sends ignoreSimilarRecurrence with the creation; without a similar one it saves straight away', async () => {
    await mount({ similar: true });
    await fillAndSave();
    await click(document.querySelector('[data-testid=income-similar-create]'));
    await flush(30);
    assert.equal(posts().length, 2);
    const body = posts()[1].payload.body ?? posts()[1].payload;
    assert.equal(body.createSalaryRecurrence, true);
    assert.equal(body.ignoreSimilarRecurrence, true);
    await unmount();
    await mount({ similar: false });
    await fillAndSave();
    assert.equal(posts().length, 1, 'nothing similar: it saves straight away');
    assert.ok(!document.querySelector('[data-testid=income-similar-offer]'));
  });

  as('EMP6 the recurrence list the form reads asks for income recurrences only (type=INCOME), and only income ones are selectable', async () => {
    await mount({ recurrences: [{ id: 'rec-in', description: 'Bico', amount: 100, isActive: true }] });
    const list = fake.calls.find((c) => c.kind === 'recurring-list');
    assert.ok(list, 'the form did not read the recurrences');
    assert.equal(list.params.type, 'INCOME');
    assert.deepEqual([...document.getElementById('income-recurrence').options].map((o) => o.textContent), ['Criar a recorrência do salário', 'Nenhuma', 'Bico']);
  });
}
