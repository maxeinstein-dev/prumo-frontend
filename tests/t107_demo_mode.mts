import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// Modo demonstração (/demo). O app roda com dados inventados, no mesmo site do app real, sem chamar a API e sem tocar
// na sessão real guardada no navegador. Três peças puras:
// - src/demo/demoMode.ts: decide se a aba está em demo, troca o localStorage por um em memória e filtra o fetch;
// - src/demo/demoApi.ts: responde às rotas da API com os dados inventados; gravações são recusadas (403, nunca 401);
// - src/demo/demoData.ts: os dados, montados a partir da data de hoje.

console.log('\n[demonstração] sessão isolada e respostas inventadas');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(frontSrc('demo/demoMode.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const API = 'https://api.example.test';
const NOW = new Date('2026-12-08T15:00:00Z');
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Um armazenamento que imita o localStorage do navegador. */
function realStorage(seed: Record<string, string>): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
  } as Storage;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeWindow(): any {
  const calls: string[] = [];
  const win = {
    localStorage: realStorage({ prumo_token: 'TOKEN-REAL', prumo_user: '{"id":"real"}', household_id: '{"id":"casa-real"}' }),
    sessionStorage: realStorage({}),
    fetch: async (url: string) => { calls.push(String(url)); return new Response('{}', { status: 200 }); },
    location: { pathname: '/demo' },
    history: { replaceState: (_s: unknown, _t: string, url: string) => { win.location.pathname = url; } },
  };
  return { win, calls };
}

const get = (url: string, params?: Record<string, unknown>) => A.handleDemoRequest({ method: 'get', url, params }, NOW);
const body = (url: string, params?: Record<string, unknown>) => {
  const r = get(url, params);
  assert.equal(r.status, 200, `${url} respondeu ${r.status}`);
  return r.body;
};

// ---- quando a aba está em demo -------------------------------------------------------------------------------------

check('decideDemo: /demo entra; a marca da aba mantém; o app Android nunca entra; sem marca fica fora', () => {
  assert.deepEqual(M.decideDemo({ pathname: '/demo', flag: null, native: false }), { active: true, entering: true });
  assert.deepEqual(M.decideDemo({ pathname: '/app/transactions', flag: '1', native: false }), { active: true, entering: false });
  assert.deepEqual(M.decideDemo({ pathname: '/demo', flag: null, native: true }), { active: false, entering: false });
  assert.deepEqual(M.decideDemo({ pathname: '/app', flag: null, native: false }), { active: false, entering: false });
});

// ---- a sessão real fica intocada -----------------------------------------------------------------------------------

await checkAsync('installDemo: a aba lê só a sessão fictícia, e limpar tudo não apaga a sessão real', async () => {
  const { win } = fakeWindow();
  const real = win.localStorage;
  M.installDemo(win, { apiBaseUrl: API, now: NOW });
  assert.notEqual(win.localStorage, real, 'o localStorage não foi trocado');
  assert.notEqual(win.localStorage.getItem('prumo_token'), 'TOKEN-REAL');
  assert.equal(win.localStorage.getItem('prumo_auth_mode'), 'local');
  assert.ok(JSON.parse(win.localStorage.getItem('prumo_user')).id, 'sem usuário fictício');
  assert.equal(JSON.parse(win.localStorage.getItem('household_id')).id, A.DEMO_HOUSEHOLD_ID);
  win.localStorage.clear();
  win.localStorage.setItem('household_id', 'x');
  assert.equal(real.getItem('prumo_token'), 'TOKEN-REAL');
  assert.equal(real.getItem('household_id'), '{"id":"casa-real"}');
  assert.equal(win.sessionStorage.getItem(M.DEMO_FLAG), '1', 'a marca da aba não foi gravada');
  assert.equal(win.location.pathname, '/app', 'quem abre /demo cai no app');
});

await checkAsync('fetch em demo: a API nunca é chamada; /auth/config diz modo local; login e cadastro são recusados', async () => {
  const { win, calls } = fakeWindow();
  M.installDemo(win, { apiBaseUrl: API, now: NOW });
  const config = await (await win.fetch(`${API}/auth/config`)).json();
  assert.equal(config.data.authMode, 'local');
  assert.equal(config.data.registrationEnabled, false);
  for (const path of ['/auth/login', '/auth/register']) {
    const res = await win.fetch(`${API}${path}`, { method: 'POST', body: '{}' });
    assert.equal(res.status, 403, path);
  }
  const accounts = await (await win.fetch(`${API}/accounts?householdId=${A.DEMO_HOUSEHOLD_ID}`)).json();
  assert.ok(accounts.data.accounts.length > 0);
  assert.deepEqual(calls, [], 'a API real foi chamada');
  await win.fetch('https://prumo.example.test/app-update/manifest.json');
  assert.deepEqual(calls, ['https://prumo.example.test/app-update/manifest.json'], 'endereço fora da API deve seguir');
});

// ---- só leitura ----------------------------------------------------------------------------------------------------

check('gravações são recusadas com 403 e mensagem de demonstração; tema e sincronização passam sem erro', () => {
  for (const [method, url] of [['post', '/transactions'], ['patch', '/transactions/t1'], ['delete', '/accounts/a1'], ['post', '/recurring-transactions/r1/execute']]) {
    const r = A.handleDemoRequest({ method, url, data: '{}' }, NOW);
    assert.equal(r.status, 403, `${method} ${url}`);
    assert.match(r.body.error.message, /demonstração/i);
  }
  assert.equal(A.handleDemoRequest({ method: 'put', url: '/users/me/preferences', data: '{"theme":"dark"}' }, NOW).status, 200);
  assert.equal(A.handleDemoRequest({ method: 'post', url: '/auth/sync', data: '{}' }, NOW).status, 200);
});

check('nenhuma rota responde 401 (o 401 encerraria a sessão e levaria ao login)', () => {
  for (const url of ['/rota/que/nao/existe', '/notifications', '/users/me', '/auth/me']) {
    assert.notEqual(get(url).status, 401, url);
  }
  assert.equal(get('/rota/que/nao/existe').status, 404);
});

// ---- dados que fecham entre si -------------------------------------------------------------------------------------

check('usuário, casa e contas: onboarding concluído, uma casa OWNER, conta corrente, poupança e cartão', () => {
  assert.equal(body('/users/me').data.onboardingCompleted, true);
  const me = body('/auth/me').data;
  assert.equal(me.households[0].id, A.DEMO_HOUSEHOLD_ID);
  const households = body('/households').data;
  assert.equal(households.length, 1);
  assert.equal(households[0].role, 'OWNER');
  const { accounts, totals } = body('/accounts', { householdId: A.DEMO_HOUSEHOLD_ID }).data;
  const types = accounts.map((a: { type: string }) => a.type);
  for (const t of ['CHECKING', 'SAVINGS', 'CREDIT']) assert.ok(types.includes(t), `falta conta ${t}`);
  const card = accounts.find((a: { type: string }) => a.type === 'CREDIT');
  assert.ok(card.closingDay && card.dueDay && card.creditLimit > 0, 'cartão sem fechamento, vencimento ou limite');
  assert.ok(Array.isArray(totals));
});

check('extrato: filtra por período e tipo, respeita o limite e pagina com cursor', () => {
  const start = '2026-12-01';
  const end = '2026-12-31';
  const page = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, startDate: start, endDate: end, limit: 5 });
  assert.equal(page.data.length, 5);
  for (const t of page.data) assert.ok(t.date >= start && t.date <= end, `fora do mês: ${t.date}`);
  assert.equal(page.pagination.hasMore, true);
  const next = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, startDate: start, endDate: end, limit: 5, cursor: page.pagination.nextCursor });
  assert.ok(next.data.length > 0);
  assert.ok(!next.data.some((t: { id: string }) => page.data.some((p: { id: string }) => p.id === t.id)), 'a segunda página repete itens');
  const income = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, startDate: start, endDate: end, type: 'INCOME', limit: 100 });
  assert.ok(income.data.length > 0 && income.data.every((t: { type: string }) => t.type === 'INCOME'));
  const all = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, limit: 500 }).data;
  const dates = all.map((t: { date: string }) => t.date);
  assert.deepEqual([...dates].sort().reverse(), dates, 'extrato fora de ordem (mais novo primeiro)');
});

check('a data dos transações acompanha o dia de hoje (o demo nunca parece velho)', () => {
  const all = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, limit: 500 }).data;
  const today = ymd(NOW);
  assert.ok(all.some((t: { date: string }) => t.date.slice(0, 7) === today.slice(0, 7)), 'nenhuma transação no mês atual');
  assert.ok(all.every((t: { date: string; paid: boolean }) => !t.paid || t.date <= today), 'transação paga no futuro');
});

check('início: o resumo do mês bate com os transações pagos do mês', () => {
  const month = '2026-12';
  const overview = body('/dashboard/overview', { householdId: A.DEMO_HOUSEHOLD_ID, month }).data;
  const tx = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, startDate: `${month}-01`, endDate: `${month}-31`, limit: 500 }).data;
  const cardIds = body('/accounts', { householdId: A.DEMO_HOUSEHOLD_ID }).data.accounts.filter((a: { type: string }) => a.type === 'CREDIT').map((a: { id: string }) => a.id);
  const paidCash = tx.filter((t: { paid: boolean; accountId: string }) => t.paid && !cardIds.includes(t.accountId));
  const sum = (type: string) => Math.round(paidCash.filter((t: { type: string }) => t.type === type).reduce((s: number, t: { amount: number }) => s + Number(t.amount), 0) * 100) / 100;
  assert.equal(overview.cashSummary.totalIncome, sum('INCOME'));
  assert.equal(overview.cashSummary.totalExpense, sum('EXPENSE'));
  assert.equal(overview.cashSummary.balance, Math.round((sum('INCOME') - sum('EXPENSE')) * 100) / 100);
  const home = body('/dashboard/home', { householdId: A.DEMO_HOUSEHOLD_ID, month }).data;
  assert.equal(home.month, month);
  assert.ok(Array.isArray(home.watch.categories) && home.watch.categories.length > 0);
  assert.ok(typeof home.savings.savedCents === 'number');
});

check('fluxo de caixa: o saldo de cada dia é o anterior mais o líquido, e o resumo fecha com o último dia', () => {
  const flow = body('/dashboard/cash-flow', { householdId: A.DEMO_HOUSEHOLD_ID, days: 30 }).data;
  assert.equal(flow.period.days, 30);
  assert.equal(flow.period.from, ymd(NOW));
  let balance = flow.startingBalance;
  for (const day of flow.days) {
    const net = Math.round((day.inflow - day.outflow) * 100) / 100;
    assert.equal(day.net, net, day.date);
    const sumEvents = Math.round(day.events.reduce((s: number, e: { amount: number }) => s + e.amount, 0) * 100) / 100;
    assert.equal(sumEvents, net, `eventos de ${day.date} não somam o líquido`);
    balance = Math.round((balance + net) * 100) / 100;
    assert.equal(day.endBalance, balance, day.date);
  }
  assert.ok(flow.days.length > 0, 'fluxo sem nenhum evento');
  assert.equal(flow.summary.endingBalance, balance);
  assert.equal(flow.summary.eventCount, flow.days.reduce((n: number, d: { events: unknown[] }) => n + d.events.length, 0));
});

check('cartão: a fatura soma as compras, e o compromisso devolve os meses pedidos', () => {
  const card = body('/accounts', { householdId: A.DEMO_HOUSEHOLD_ID }).data.accounts.find((a: { type: string }) => a.type === 'CREDIT');
  const r = body(`/transactions/credit-cards/${card.id}/invoice/2026-12`, { householdId: A.DEMO_HOUSEHOLD_ID, limit: 25 });
  const inv = r.data;
  assert.ok(inv.invoiceTransactions.length > 0, 'fatura vazia');
  // The purchases (the card credits of t217 show in the list only, without moving the totals of other screens)
  const purchases = inv.invoiceTransactions.filter((t: { type: string }) => t.type === 'EXPENSE');
  const sum = Math.round(purchases.reduce((s: number, t: { amount: number }) => s + Number(t.amount), 0) * 100) / 100;
  assert.equal(inv.currentExpenses, sum);
  assert.equal(inv.total, Math.round((inv.previousBalance + inv.currentExpenses - inv.currentPayments) * 100) / 100);
  assert.ok(['open', 'closed', 'paid'].includes(inv.state));
  assert.ok(r.pagination && 'hasMore' in r.pagination);
  const commitment = body(`/transactions/credit-cards/${card.id}/commitment`, { householdId: A.DEMO_HOUSEHOLD_ID, months: 6 }).data;
  assert.equal(commitment.months.length, 6);
  assert.equal(commitment.accountId, card.id);
});

check('P46 #06: a caixa de capturas traz uma captura de exemplo com local inventado (nenhuma coordenada real)', () => {
  assert.equal(body('/captures/count', { status: 'PENDING', householdId: A.DEMO_HOUSEHOLD_ID }).data.count, 8); // P50 02: + a card purchase from the bank; P50 03: + one in 3x; P50 04: + notification + bank; P50 05: + a Pix of e-mail + bank; P50 07: + a refund from the bank; P50 06: + two "O banco mostra diferente"
  const list = body('/captures', { status: 'PENDING', householdId: A.DEMO_HOUSEHOLD_ID }).data;
  assert.equal(list.length, 8);
  const [capture] = list;
  assert.equal(capture.status, 'PENDING');
  assert.equal(capture.suggestion.type, 'EXPENSE');
  assert.deepEqual(capture.location, { latitude: -10.123456, longitude: -30.654321, accuracyMeters: 12, locatedAt: capture.postedAt, address: 'Rua de Exemplo, Centro' });
  // As outras abas da caixa seguem vazias
  assert.deepEqual(body('/captures', { status: 'DISMISSED', householdId: A.DEMO_HOUSEHOLD_ID }).data, []);
  assert.equal(body('/captures/count', { status: 'DISMISSED', householdId: A.DEMO_HOUSEHOLD_ID }).data.count, 0);
  // Confirmar ou descartar a captura de exemplo não grava nada: a demonstração recusa a escrita
  for (const url of [`/captures/${capture.id}/confirm`, `/captures/${capture.id}/dismiss`]) {
    const res = A.handleDemoRequest({ method: 'post', url, data: {} }, NOW);
    assert.equal(res.status, 403, url);
  }
});

check('rotas de apoio respondem sem erro: Open Finance e contagem', () => {
  assert.deepEqual(body(`/open-finance/balances?householdId=${A.DEMO_HOUSEHOLD_ID}`).data.balances, []);
  // 14/12/2026: o cartão de exemplo traz uma parcela só no banco (inventada), para mostrar o botão "Ignorar"
  const cards = body(`/open-finance/cards?householdId=${A.DEMO_HOUSEHOLD_ID}`).data.cards;
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].installments.divergences.map((d: { kind: string; total: number }) => [d.kind, d.total]), [['ONLY_BANK', 3], ['ONLY_BANK', 3]]);
  assert.deepEqual(body(`/open-finance/investments?householdId=${A.DEMO_HOUSEHOLD_ID}`).data.accounts, []);
});

await checkAsync('o adaptador do axios devolve a resposta no formato do axios e rejeita gravações com a resposta anexada', async () => {
  const ok = await A.demoAdapter({ method: 'get', url: '/households', baseURL: API, headers: {} }, NOW);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.data[0].id, A.DEMO_HOUSEHOLD_ID);
  await assert.rejects(() => A.demoAdapter({ method: 'post', url: '/transactions', baseURL: API, data: '{}', headers: {} }, NOW), (e: { response?: { status: number } }) => e.response?.status === 403);
});

// ---- ligação no app ------------------------------------------------------------------------------------------------

await checkAsync('ligação: o boot do demo é o primeiro import do main.tsx, o axios usa o adaptador e o Layout mostra a faixa', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (rel: string) => readFileSync(frontSrc(rel), 'utf8');
  const firstImport = read('main.tsx').split('\n').find((l) => l.startsWith('import '));
  assert.equal(firstImport?.trim(), "import './demo/boot'", 'o boot precisa vir antes de qualquer módulo que leia o armazenamento');
  const api = read('utils/api.ts');
  assert.match(api, /isDemoActive\(\)/, 'api.ts não consulta o modo demo');
  assert.match(api, /demoAdapter/, 'api.ts não usa o adaptador do demo');
  const layout = read('components/Layout.tsx');
  assert.equal((layout.match(/<DemoNotice \/>/g) ?? []).length, 2, 'a faixa do demo precisa estar no celular e no computador');
});

check('tema e perfil: a resposta das gravações inofensivas de /users/me é o usuário do demo (o app a guarda como usuário)', () => {
  for (const [method, url] of [['put', '/users/me/preferences'], ['patch', '/users/me']]) {
    const r = A.handleDemoRequest({ method, url, data: '{"theme":"dark"}' }, NOW);
    assert.equal(r.status, 200, `${method} ${url}`);
    assert.equal(r.body.data.onboardingCompleted, true, `${method} ${url} não devolveu o usuário`);
    assert.equal(r.body.data.id, A.handleDemoRequest({ method: 'get', url: '/users/me' }, NOW).body.data.id);
  }
});

check('fluxo: com uma entrada no período, diz quanto dá para gastar até ela (o menor saldo até lá, nunca negativo)', () => {
  const flow = body('/dashboard/cash-flow', { householdId: A.DEMO_HOUSEHOLD_ID, days: 30 }).data;
  const next = flow.summary.nextIncome;
  assert.ok(next, 'o salário do mês seguinte cai nos 30 dias');
  const spend = flow.summary.spendableUntilNextIncome;
  assert.ok(spend, 'sem o quanto dá para gastar até a próxima entrada');
  const before = flow.days.filter((d: { date: string }) => d.date < next.date).map((d: { endBalance: number }) => d.endBalance);
  assert.equal(spend.amount, Math.max(0, Math.min(flow.startingBalance, ...before)));
  assert.equal(spend.balance, 'free');
});

check('economia do mês corrente: é a previsão do mês inteiro (estimada), não só o que entrou até hoje', () => {
  const month = '2026-12';
  const home = body('/dashboard/home', { householdId: A.DEMO_HOUSEHOLD_ID, month }).data;
  const tx = body('/transactions', { householdId: A.DEMO_HOUSEHOLD_ID, startDate: `${month}-01`, endDate: `${month}-31`, limit: 500 }).data;
  const soFar = tx.reduce((s: number, t: { type: string; amount: number }) => s + (t.type === 'INCOME' ? t.amount : t.type === 'EXPENSE' ? -t.amount : 0), 0);
  assert.equal(home.savings.estimated, true, 'o mês corrente é previsão');
  assert.ok(home.savings.savedCents < Math.round(soFar * 100), `previsão ${home.savings.savedCents} não é menor que o saldo até hoje ${Math.round(soFar * 100)}`);
  assert.ok(home.savings.savedCents > 0, 'a casa de exemplo guarda dinheiro no mês');
  const previous = body('/dashboard/home', { householdId: A.DEMO_HOUSEHOLD_ID, month: '2026-11' }).data;
  assert.equal(previous.savings.estimated, false, 'mês fechado é real');
  const screen = body('/dashboard/savings', { householdId: A.DEMO_HOUSEHOLD_ID, month }).data;
  assert.equal(screen.savings.savedCents, home.savings.savedCents, 'Início e Economias mostram o mesmo número');
});
