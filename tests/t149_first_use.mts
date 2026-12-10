import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P41 L2: primeiro uso. Uma conta sem dados mostrava "R$ 0,00", "Nenhuma conta neste mês" e "Sem meta: o teto do orçamento
// Investimentos vira a meta do mês" (sem existir orçamento); Gastos e Economias vazios não tinham como começar. Agora o Início
// traz "Comece por aqui" enquanto faltar conta, cartão, renda ou o primeiro gasto, e some sozinho. Valores inventados.

console.log('\n[primeiro uso] P41 L2: Comece por aqui, Economias vazia, frase da meta');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/firstUse.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);
const PT = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const EN = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));

const none = { accounts: 0, cards: 0, income: 0, expenses: 0, cardDismissed: false };

check('firstUseSteps: conta sem dados tem os quatro passos pendentes, nesta ordem', () => {
  const steps = F.firstUseSteps(none);
  assert.deepEqual(steps.map((s: { id: string; done: boolean }) => [s.id, s.done]), [['account', false], ['card', false], ['income', false], ['expense', false]]);
  assert.equal(F.showFirstUse(steps), true);
});

check('firstUseSteps: com conta, cartão, renda e um gasto o bloco não aparece', () => {
  const steps = F.firstUseSteps({ accounts: 1, cards: 1, income: 1, expenses: 1, cardDismissed: false });
  assert.equal(steps.every((s: { done: boolean }) => s.done), true);
  assert.equal(F.showFirstUse(steps), false);
});

check('firstUseSteps: faltando só um passo, o bloco continua', () => {
  for (const missing of ['accounts', 'cards', 'income', 'expenses']) {
    const input = { accounts: 1, cards: 1, income: 1, expenses: 1, cardDismissed: false, [missing]: 0 };
    assert.equal(F.showFirstUse(F.firstUseSteps(input)), true, `sem ${missing} o bloco sumiu`);
  }
});

check('firstUseSteps: "Não uso cartão" vale como cartão feito', () => {
  const steps = F.firstUseSteps({ accounts: 1, cards: 0, income: 1, expenses: 1, cardDismissed: true });
  assert.equal(F.showFirstUse(steps), false);
});

check('firstUseSteps: cada passo leva ao cadastro certo (?new=1)', () => {
  const to = Object.fromEntries(F.firstUseSteps(none).map((s: { id: string; to: string }) => [s.id, s.to]));
  assert.deepEqual(to, {
    account: '/app/accounts?new=1',
    card: '/app/credit-cards?new=1',
    income: '/app/income?new=1',
    expense: '/app/transactions?new=1',
  });
});

check('wantsNew: só "new=1" na URL abre o cadastro', () => {
  assert.equal(F.wantsNew('?new=1'), true);
  assert.equal(F.wantsNew('?card=abc&new=1'), true);
  assert.equal(F.wantsNew('?new=0'), false);
  assert.equal(F.wantsNew(''), false);
  assert.equal(F.wantsNew('?month=2026-12'), false);
});

check('a escolha "Não uso cartão" fica guardada por casa', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(F.readCardDismissed(storage, 'casa-a'), false);
  F.writeCardDismissed(storage, 'casa-a');
  assert.equal(F.readCardDismissed(storage, 'casa-a'), true);
  assert.equal(F.readCardDismissed(storage, 'casa-b'), false, 'a escolha de uma casa valeu para outra');
  assert.equal(F.readCardDismissed({ getItem: () => { throw new Error('bloqueado'); }, setItem: () => undefined }, 'casa-a'), false, 'armazenamento bloqueado derrubou a tela');
});

check('as telas que o bloco abre leem "?new=1" (Contas, Cartões, Renda, Lançamentos, Metas)', () => {
  for (const page of ['Accounts', 'CreditCards', 'Income', 'Transactions', 'SavingsGoals']) {
    const source = readFileSync(frontSrc(`pages/${page}.tsx`), 'utf8');
    assert.match(source, /consumeNewFlag\(/, `${page} não abre o cadastro pelo link`);
  }
});

check('savingsIsEmpty: Economias sem meta, metas, investimentos nem guardado é vazia; qualquer um deles a desfaz', () => {
  const empty = {
    savings: { savedCents: 0, goalCents: null, accumulatedCents: 0, estimated: false },
    accumulated: { totalCents: 0, goals: { cents: 0, count: 0 }, investments: { cents: 0, estimated: false }, otherAssets: { cents: 0, estimated: false }, debt: null },
  };
  assert.equal(F.savingsIsEmpty(empty), true);
  assert.equal(F.savingsIsEmpty({ ...empty, savings: { ...empty.savings, goalCents: 42000 } }), false);
  assert.equal(F.savingsIsEmpty({ ...empty, accumulated: { ...empty.accumulated, goals: { cents: 0, count: 1 } } }), false);
  assert.equal(F.savingsIsEmpty({ ...empty, accumulated: { ...empty.accumulated, investments: { cents: 100, estimated: false } } }), false);
  assert.equal(F.savingsIsEmpty({ ...empty, accumulated: { ...empty.accumulated, otherAssets: { cents: 100, estimated: false } } }), false);
});

const keys = [
  'firstUseTitle', 'firstUseIntro', 'firstUseProgress', 'firstUseDone',
  'firstUseAccount', 'firstUseCard', 'firstUseIncome', 'firstUseExpense',
  'firstUseDoAccount', 'firstUseDoCard', 'firstUseDoIncome', 'firstUseDoExpense', 'firstUseNoCard',
  'savingsEmptyTitle', 'savingsEmptyText', 'savingsEmptyGoal', 'savingsEmptyInvest',
];

check('os textos do primeiro uso existem em português e em inglês (o inglês não repete o português)', () => {
  for (const key of keys) {
    assert.ok(typeof PT[key] === 'string' && PT[key], `falta ${key} em pt-BR.json`);
    assert.ok(typeof EN[key] === 'string' && EN[key], `falta ${key} em en-US.json`);
    assert.notEqual(EN[key], PT[key], `${key} está em português no en-US.json`);
  }
});

check('a frase da meta sem orçamento não promete que o teto "vira a meta" (português, inglês e reserva)', () => {
  const v = H.savingsView({ savedCents: 0, goalCents: null, accumulatedCents: 0, estimated: false }, (c: number) => String(c));
  assert.doesNotMatch(v.line, /vira a meta/);
  assert.doesNotMatch(PT.homeSavingsNoGoal, /vira a meta/);
  assert.doesNotMatch(EN.homeSavingsNoGoal, /becomes the month/);
  assert.match(v.line, /^Sem meta/);
});

// ---- o /demo (dados inventados) não mostra "Comece por aqui" -------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const demoGet = (url: string, params: Record<string, unknown>) => {
  const r = D.handleDemoRequest({ method: 'get', url, params }, new Date('2026-12-08T15:00:00Z'), 'pt-BR');
  assert.equal(r.status, 200, `${url} respondeu ${r.status}`);
  return r.body.data;
};

check('demo: a casa de exemplo tem conta, cartão, renda (recorrência de receita) e gasto, então o bloco não aparece', () => {
  const q = { householdId: D.DEMO_HOUSEHOLD_ID };
  const accounts = demoGet('/accounts', q).accounts;
  assert.ok(accounts.some((a: { type: string }) => a.type !== 'CREDIT'), 'o demo não tem conta');
  assert.ok(accounts.some((a: { type: string }) => a.type === 'CREDIT'), 'o demo não tem cartão');
  const income = demoGet('/recurring-transactions', { ...q, isActive: true, type: 'INCOME' });
  assert.ok(income.length > 0, 'o demo não tem recorrência de receita');
  assert.equal(income.every((r: { categoryName: string }) => ['SALARY', 'FREELANCE'].includes(r.categoryName)), true, 'o filtro type=INCOME deixou passar despesa');
  assert.ok(demoGet('/transactions', { ...q, type: 'EXPENSE', limit: 1 }).length === 1, 'o demo não tem gasto');
});
