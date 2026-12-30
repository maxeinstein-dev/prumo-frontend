import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Demonstração (/demo) com Metas, Investimentos e Pessoas. Os números fecham com o que as outras abas já mostram:
// a carteira soma o que Economias diz em "Investimentos", a meta guarda parte da reserva, e o extrato de cada pessoa
// termina no saldo dela.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/retirement.ts')).href);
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

check('a aposentadoria da demonstração fecha com a conta do app, e a reserva de emergência vem primeiro', () => {
  const goals = body('/savings-goals').data;
  assert.equal(goals[0].kind, 'EMERGENCY');
  assert.equal(goals[0].coverage.months, round2(goals[0].currentAmount / goals[0].coverage.monthlySpending));
  assert.equal(goals[0].coverage.targetMonths, round2(goals[0].targetAmount / goals[0].coverage.monthlySpending));
  const goal = goals.find((g: { kind?: string }) => g.kind === 'RETIREMENT');
  const r = goal.retirement;
  const now = R.retirementNumbers({ incomeCents: r.incomeToday * 100, realRatePct: r.realRatePct, months: r.monthsLeft, balanceCents: Math.round(goal.currentAmount * 100) });
  assert.equal(r.requiredMonthly, now.requiredCents / 100);
  assert.equal(r.status, now.status);
  assert.equal(goal.targetAmount, R.retirementTargetCents(r.incomeToday * 100, r.realRatePct) / 100);
  assert.equal(r.previous.direction, r.requiredMonthly < r.previous.requiredMonthly ? 'down' : 'up');
  assert.equal(r.priorityGoal.id, goals[0].id);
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

check('pessoas: com o mês, o que sobrou de antes, o do mês e o que vem depois somam o saldo; a compra em 3x deixa parcelas para depois', () => {
  const at = (month: string) => body('/people/balances', { ...H, month }).data;
  for (const month of ['2026-10', '2026-12', '2027-01', '2027-06']) {
    for (const b of at(month)) {
      const m = b.inMonth;
      assert.equal(m.month, month);
      assert.equal(m.balance, round2(m.owedToMe - m.iOwe - m.received + m.paid), b.person.name);
      assert.equal(round2(b.previousBalance + m.balance), b.upToMonth.balance);
      assert.equal(round2(b.previousBalance + m.balance + b.futureBalance), b.balance, `${b.person.name} em ${month}`);
    }
  }
  const future = at('2026-12').map((b: { futureBalance: number }) => b.futureBalance);
  assert.ok(future.some((v: number) => v > 0), 'ninguém tem parcela futura na demonstração');
  assert.ok(at('2027-06').every((b: { futureBalance: number }) => b.futureBalance === 0));
  assert.ok(!('inMonth' in body('/people/balances').data[0]), 'sem mês, a resposta de antes');
});

check('os meses de cada pessoa somam o saldo dela, cada um com as linhas dele, e citam transações que existem', () => {
  const tx = body('/transactions', { ...H, limit: 500 }).data;
  let quite = 0;
  for (const b of body('/people/balances').data) {
    const months = body(`/people/${b.person.id}/months`, H).data;
    assert.ok(months.length > 0, `${b.person.name} sem meses`);
    assert.deepEqual(months.map((m: { month: string }) => m.month), months.map((m: { month: string }) => m.month).sort().reverse(), 'do mais novo ao mais antigo');
    assert.equal(round2(months.reduce((s: number, m: { balance: number }) => s + m.balance, 0)), b.balance);
    for (const m of months) {
      assert.equal(round2(m.entries.reduce((s: number, e: { signed: number }) => s + e.signed, 0)), m.balance, `${b.person.name} em ${m.month}`);
      if (m.balance === 0) quite += 1;
      for (const e of m.entries) if (e.transactionId) assert.ok(tx.some((t: { id: string }) => t.id === e.transactionId), `transação ${e.transactionId} não existe`);
    }
  }
  assert.ok(quite >= 1, 'nenhum mês quite na demonstração');
  const julia = body('/people/demo-pessoa-julia/months', H).data;
  assert.ok(julia.length >= 3, 'menos de três meses');
  const paidLater = julia.flatMap((m: { month: string; entries: Array<{ kind: string; date: string }> }) => m.entries.filter((e) => e.kind === 'settlement' && e.date.slice(0, 7) > m.month));
  assert.ok(paidLater.length >= 1, 'falta o acerto pago no mês seguinte');
});

check('as rotas novas saíram da lista de fora da demonstração', () => {
  for (const route of ['/savings-goals/summary', '/investments/portfolio', '/investments/portfolio/evolution', '/investments/portfolio/benchmarks', '/investments/accounts/:p/positions', '/investments/positions/:p', '/people/balances', '/people/:p/months']) {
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

// ---- P47 #09: as telas internas na demonstração (Patrimônio, Renda, Calendário, Grupos de gasto) ---------------------

console.log('\n[demonstração] P47 #09: Patrimônio, Renda, Calendário e Grupos de gasto');

const INNER = ['/dashboard/net-worth', '/payroll/employments', '/payroll/events', '/category-groups'];

check('P47-9a as quatro rotas das telas internas respondem nos dois idiomas e saíram da lista de fora', () => {
  for (const route of INNER) {
    assert.ok(!(route in A.OUTSIDE_DEMO), `${route} ainda em OUTSIDE_DEMO`);
    assert.ok(A.DEMO_ROUTES.some((r: { pattern: string }) => r.pattern === route), `${route} fora de DEMO_ROUTES`);
    for (const locale of ['pt-BR', 'en-US']) {
      const r = A.handleDemoRequest({ method: 'get', url: route, params: { ...H, from: '2026-12-01', to: '2027-05-31', months: '12' } }, NOW, locale);
      assert.equal(r.status, 200, `${route} (${locale}) respondeu ${r.status}`);
    }
  }
});

check('P47-9b um trabalho de exemplo com salário, um benefício e um evento futuro; o salário líquido é o "Salário" do extrato', () => {
  const jobs = body('/payroll/employments').data;
  assert.equal(jobs.length, 1);
  const job = jobs[0];
  assert.ok(job.isActive && job.salaries.length >= 1, 'sem salário');
  // The job is the visitor's (the person "você" of Pessoas), not "Sem pessoa"
  assert.equal(job.personId, body('/people').data.find((p: { isMe?: boolean }) => p.isMe).id);
  assert.equal(body('/payroll/employments', { ...H, personId: 'demo-pessoa-tiago' }).data.length, 0, 'the job of another person');
  assert.ok(job.items.some((i: { kind: string; calcMode: string }) => i.kind === 'EARNING' && i.calcMode === 'PER_BUSINESS_DAY'), 'sem benefício por dia útil');
  const events = body('/payroll/events', { ...H, from: '2026-12-01', to: '2027-05-31' }).data;
  assert.equal(events.employments.length, 1);
  const e = events.employments[0];
  assert.equal(e.employmentId, job.id);
  assert.ok(e.salary.length >= 5, 'menos de um salário por mês na janela');
  // 7800 is the amount of the "Salário" template of demoData (the net that reaches the checking account)
  for (const s of e.salary) assert.equal(s.liquid ?? s.net, 7800, `salário líquido de ${s.competence} não é o do extrato`);
  assert.ok(e.benefits.length >= 5, 'sem benefício por mês');
  assert.ok([...e.salary.map((s: { paymentDate: string }) => s.paymentDate), ...e.thirteenth.map((t: { date: string }) => t.date)].some((d: string) => d > events.today), 'nenhum evento futuro');
  assert.ok(Array.isArray(e.months) && e.months.length >= 5, 'sem o valor de cada mês');
});

check('P47-9c o patrimônio do último mês soma a composição, e o período pedido é respeitado', () => {
  const nw = body('/dashboard/net-worth', { ...H, months: '6' }).data;
  assert.equal(nw.months.length, 6);
  const last = nw.months[nw.months.length - 1];
  const sum = round2(nw.composition.reduce((s: number, i: { amount: number }) => s + i.amount, 0));
  assert.equal(round2(last.total), sum, 'o total do mês não fecha com a composição');
  assert.ok(nw.composition.some((i: { kind: string }) => i.kind === 'card' ), 'sem a dívida do cartão');
});

check('P47-9d os grupos de gasto têm um grupo de moradia; os nomes mudam no inglês', () => {
  const pt = body('/category-groups').data;
  assert.ok(pt.groups.length >= 2);
  assert.ok(pt.groups.some((g: { isHousing: boolean }) => g.isHousing), 'sem grupo de moradia');
  const en = A.handleDemoRequest({ method: 'get', url: '/category-groups', params: H }, NOW, 'en-US').body.data;
  assert.notDeepEqual(en.groups.map((g: { name: string }) => g.name), pt.groups.map((g: { name: string }) => g.name), 'os nomes dos grupos não foram traduzidos');
});

check('P47-9e os painéis de aparelho e de banco mostram vazio, não erro: a demonstração responde com listas vazias', () => {
  assert.deepEqual(body('/devices').data, []);
  assert.deepEqual(body('/captures/account-rules').data, []);
  assert.deepEqual(body('/captures/card-rules').data, []);
  // P50 08: one invented bank connection, read without error (t222)
  assert.deepEqual(body('/open-finance/links').data.items.map((i: { error: unknown; lastError: unknown }) => [i.error, i.lastError]), [[null, null]]);
  assert.deepEqual(body('/open-finance/savings').data, { savings: [] });
});

check('P47-9f o detalhe do trabalho de exemplo abre: o trabalho e os eventos dele respondem, e outro id não existe', () => {
  const job = body('/payroll/employments').data[0];
  assert.equal(body(`/payroll/employments/${job.id}`).data.id, job.id);
  const events = body(`/payroll/employments/${job.id}/events`, { ...H, from: '2026-12-01', to: '2027-05-31' }).data;
  assert.equal(events.employmentId, job.id);
  assert.ok(events.salary.length >= 1);
  const missing = A.handleDemoRequest({ method: 'get', url: '/payroll/employments/outro-id', params: H }, NOW);
  assert.equal(missing.status, 404);
});
