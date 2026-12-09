import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Demonstração (/demo) com Metas, Investimentos e Pessoas. Os números fecham com o que as outras abas já mostram:
// a carteira soma o que Economias diz em "Investimentos", a meta guarda parte da reserva, e o extrato de cada pessoa
// termina no saldo dela.

console.log('\n[demonstração] metas, investimentos e pessoas');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const NOW = new Date('2026-12-08T15:00:00Z');
const H = { householdId: A.DEMO_HOUSEHOLD_ID };
const body = (url: string, params: Record<string, unknown> = H) => {
  const r = A.handleDemoRequest({ method: 'get', url, params }, NOW);
  assert.equal(r.status, 200, `${url} respondeu ${r.status}`);
  return r.body;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

// A taxa de CDI e Selic é um percentual do índice ("110% do CDI", "100% da Selic"). O Tesouro Selic do demo tinha 0,1 e
// a Carteira mostrava "0,1% da Selic" ("0.1% of Selic" em inglês).
check('renda fixa do demo: a taxa de CDI e Selic é um percentual do índice que faz sentido (de 80% a 150%)', () => {
  const p = body('/investments/portfolio').data;
  const positions = p.groups.flatMap((g: { classes: Array<{ positions: Array<{ indexer: string | null; rate: number | null; name: string }> }> }) =>
    g.classes.flatMap((c) => c.positions));
  const indexed = positions.filter((x: { indexer: string | null }) => x.indexer === 'CDI' || x.indexer === 'SELIC');
  assert.ok(indexed.length >= 2, 'o demo tem CDB no CDI e Tesouro Selic');
  for (const x of indexed) assert.ok(x.rate !== null && x.rate >= 80 && x.rate <= 150, `${x.name}: ${x.rate}% do ${x.indexer}`);
});

check('há uma conta de investimento ativa, e ela não entra no saldo do fluxo de caixa', () => {
  const accounts = body('/accounts').data.accounts;
  const broker = accounts.filter((a: { type: string; isActive: boolean }) => a.type === 'INVESTMENT' && a.isActive);
  assert.equal(broker.length, 1);
  const flow = body('/dashboard/cash-flow', { ...H, days: 30 }).data;
  const cash = accounts.filter((a: { type: string }) => ['CHECKING', 'SAVINGS', 'CASH'].includes(a.type)).reduce((s: number, a: { balance: number }) => s + a.balance, 0);
  assert.equal(flow.startingBalance, round2(cash));
});

check('a carteira soma o que Economias mostra em Investimentos, e as posições são da conta de investimento', () => {
  const broker = body('/accounts').data.accounts.find((a: { type: string }) => a.type === 'INVESTMENT');
  const p = body('/investments/portfolio').data;
  const positions = p.groups.flatMap((g: { classes: Array<{ positions: unknown[] }> }) => g.classes.flatMap((c) => c.positions));
  assert.ok(positions.length >= 3, 'poucas posições');
  assert.equal(p.summary.positionsCount, positions.length);
  const value = positions.reduce((s: number, x: { valueCents: number }) => s + x.valueCents, 0);
  assert.equal(p.summary.valueCents, value);
  assert.equal(body('/dashboard/savings', { ...H, month: '2026-12' }).data.accumulated.investments.cents, value);
  assert.equal(Math.round(broker.balance * 100), value, 'saldo da conta = valor da carteira');
  for (const x of positions as Array<{ accountId: string; accountName: string }>) {
    assert.equal(x.accountId, broker.id);
    assert.equal(x.accountName, broker.name);
  }
  const share = p.groups.reduce((s: number, g: { sharePct: number }) => s + g.sharePct, 0);
  assert.ok(Math.abs(share - 100) <= 0.2, `participação dos grupos soma ${share}`);
  assert.equal(p.owners.length, 1);
});

check('posições da conta e detalhe de cada posição batem com a carteira', () => {
  const broker = body('/accounts').data.accounts.find((a: { type: string }) => a.type === 'INVESTMENT');
  const p = body('/investments/portfolio').data;
  const fromPortfolio = p.groups.flatMap((g: { classes: Array<{ positions: Array<{ id: string; valueCents: number }> }> }) => g.classes.flatMap((c) => c.positions));
  const list = body(`/investments/accounts/${broker.id}/positions`, { includeClosed: true }).data;
  assert.equal(list.positions.length, fromPortfolio.length);
  for (const pos of list.positions as Array<{ id: string; currentValue: number }>) {
    const twin = fromPortfolio.find((x: { id: string }) => x.id === pos.id);
    assert.ok(twin, `posição ${pos.id} fora da carteira`);
    assert.equal(Math.round(pos.currentValue * 100), twin.valueCents);
    const detail = body(`/investments/positions/${pos.id}`).data;
    assert.equal(detail.id, pos.id);
    assert.ok(detail.movements.length > 0, 'posição sem movimentos');
  }
  assert.equal(round2(list.summary.positionsValue), round2(list.positions.reduce((s: number, x: { currentValue: number }) => s + x.currentValue, 0)));
});

check('evolução de 12 meses termina no valor de hoje; rentabilidade contra o CDI existe', () => {
  const p = body('/investments/portfolio').data;
  const ev = body('/investments/portfolio/evolution', { ...H, period: '12m' }).data;
  assert.equal(ev.points.length, 12);
  assert.equal(ev.points[ev.points.length - 1].valueCents, p.summary.valueCents);
  const bench = body('/investments/portfolio/benchmarks').data;
  assert.ok(typeof bench.total.last12m.pctOfCdi === 'number');
});

check('a meta guarda parte da reserva: o painel de saldo livre bate com a conta e com a meta', () => {
  const goals = body('/savings-goals').data;
  const accounts = body('/accounts').data.accounts;
  const goal = goals.find((g: { accountId?: string }) => g.accountId);
  assert.ok(goal, 'nenhuma meta ligada a conta');
  const account = accounts.find((a: { id: string }) => a.id === goal.accountId);
  assert.ok(account, 'a conta da meta não existe');
  const summary = body('/savings-goals/summary').data;
  const row = summary.accounts.find((a: { accountId: string }) => a.accountId === goal.accountId);
  assert.equal(row.balance, account.balance);
  assert.equal(row.allocated, goal.currentAmount);
  assert.equal(row.free, round2(account.balance - goal.currentAmount));
  const saved = body('/dashboard/savings', { ...H, month: '2026-12' }).data.accumulated.goals;
  assert.equal(saved.count, goals.length);
  assert.equal(saved.cents, Math.round(goals.reduce((s: number, g: { currentAmount: number }) => s + g.currentAmount, 0) * 100));
});

check('pessoas: "você" está na lista, fora dos saldos; cada saldo fecha com os quatro números', () => {
  const people = body('/people').data;
  assert.equal(people.filter((p: { isMe?: boolean }) => p.isMe).length, 1);
  const balances = body('/people/balances').data;
  assert.ok(balances.length >= 2);
  for (const b of balances) {
    assert.ok(!b.person.isMe, 'você não entra nos saldos');
    assert.equal(b.balance, round2(b.owedToMe - b.iOwe - b.received + b.paid), b.person.name);
    assert.ok(people.some((p: { id: string }) => p.id === b.person.id), 'pessoa do saldo fora da lista');
  }
});

check('o extrato de cada pessoa termina no saldo dela e cita transações que existem', () => {
  const tx = body('/transactions', { ...H, limit: 500 }).data;
  for (const b of body('/people/balances').data) {
    const ledger = body(`/people/${b.person.id}/ledger`, { ...H, limit: 25 });
    assert.ok(ledger.data.length > 0, `${b.person.name} sem extrato`);
    assert.ok(ledger.pagination && 'hasMore' in ledger.pagination);
    const newest = ledger.data[0];
    assert.equal(newest.balanceAfter, b.balance, `extrato de ${b.person.name} não fecha`);
    for (const e of ledger.data) {
      if (e.transactionId) assert.ok(tx.some((t: { id: string }) => t.id === e.transactionId), `transação ${e.transactionId} não existe`);
    }
  }
});

check('as rotas novas saíram da lista de fora da demonstração', () => {
  for (const route of ['/savings-goals/summary', '/investments/portfolio', '/investments/portfolio/evolution', '/investments/portfolio/benchmarks', '/investments/accounts/:p/positions', '/investments/positions/:p', '/people/balances', '/people/:p/ledger']) {
    assert.ok(!(route in A.OUTSIDE_DEMO), `${route} ainda em OUTSIDE_DEMO`);
    assert.ok(A.DEMO_ROUTES.some((r: { pattern: string }) => r.pattern === route), `${route} fora de DEMO_ROUTES`);
  }
});

check('os proventos listados no detalhe somam os proventos de 12 meses, e nenhum é anterior à compra', () => {
  const broker = body('/accounts').data.accounts.find((a: { type: string }) => a.type === 'INVESTMENT');
  for (const pos of body(`/investments/accounts/${broker.id}/positions`).data.positions) {
    const detail = body(`/investments/positions/${pos.id}`).data;
    const income = detail.movements.filter((m: { type: string }) => m.type === 'INCOME');
    assert.equal(round2(income.reduce((s: number, m: { amount: number }) => s + m.amount, 0)), detail.incomeLast12Months, pos.name);
    const bought = detail.movements.find((m: { type: string }) => m.type === 'BUY').date;
    assert.ok(income.every((m: { date: string }) => m.date > bought && m.date <= '2026-12-08'), `${pos.name}: provento fora do período`);
  }
});
