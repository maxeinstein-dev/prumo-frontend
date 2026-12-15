import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Guarda do modo demonstração (/demo). O demo responde no lugar da API com src/demo/demoApi.ts. Se uma tela passar a
// ler uma rota nova, o app real funciona e o demo quebra em silêncio. Esta guarda obriga a decidir:
// - toda rota GET que o código chama (fora de src/demo) é respondida pelo demo ou está em OUTSIDE_DEMO com o motivo;
// - OUTSIDE_DEMO não guarda rota que o código não chama mais, nem rota que o demo responde;
// - cada rota do demo responde 200 no exemplo dela;
// - o formato das respostas é conferido pelo tsc: scripts/tsc-ceiling.mjs não aceita erro de tipo em src/demo, onde as
//   respostas são tipadas com as interfaces que as telas usam.

console.log('\n[demonstração] guarda de rotas e formatos');

const root = fileURLToPath(new URL('../', import.meta.url));
const srcDir = frontSrc('');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

/** "/transactions/credit-cards/${id}/invoice/${month}?x=1" -> "/transactions/credit-cards/:p/invoice/:p" */
export function normalizeRoute(raw: string): string {
  return raw.replace(/\$\{[^}]*\}/g, ':p').split('?')[0].replace(/\/+$/, '') || '/';
}

/** Every GET route the app calls through apiClient, with where it is called. */
function routesInCode(): Map<string, string> {
  const found = new Map<string, string>();
  const call = /apiClient\.get(?:<[^(]*?>)?\(\s*([`'"])((?:(?!\1)[\s\S])*)\1/g;
  for (const file of walk(srcDir)) {
    if (!/\.(ts|tsx)$/.test(file) || file.includes(`${join('src', 'demo')}`) || /\.test\.tsx?$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(call)) {
      const route = normalizeRoute(m[2]);
      if (!found.has(route)) found.set(route, file.slice(root.length).replace(/\\/g, '/'));
    }
  }
  return found;
}

check('normalizeRoute troca parâmetros por :p e tira a query', () => {
  assert.equal(normalizeRoute('/transactions/credit-cards/${accountId}/invoice/${month}'), '/transactions/credit-cards/:p/invoice/:p');
  assert.equal(normalizeRoute('/captures/count?status=PENDING'), '/captures/count');
  assert.equal(normalizeRoute('/accounts/'), '/accounts');
});

check('a varredura acha as chamadas em várias linhas (a rota na linha de baixo)', () => {
  const routes = routesInCode();
  assert.ok(routes.has('/transactions/credit-cards/:p/invoice/:p'), 'a fatura do cartão não foi achada');
  assert.ok(routes.has('/transactions/credit-cards/:p/commitment'), 'o compromisso do cartão não foi achado');
  assert.ok(routes.size > 60, `poucas rotas achadas: ${routes.size}`);
});

check('toda rota GET do app é respondida pelo demo ou está fora dele com motivo', () => {
  const demo = new Set<string>(A.DEMO_ROUTES.map((r: { pattern: string }) => r.pattern));
  const outside: Record<string, string> = A.OUTSIDE_DEMO;
  const missing = [...routesInCode().entries()].filter(([route]) => !demo.has(route) && !(route in outside));
  assert.deepEqual(
    missing.map(([route, file]) => `${route} (${file})`),
    [],
    'rota nova sem decisão: responda em src/demo/demoApi.ts (DEMO_ROUTES) ou ponha em OUTSIDE_DEMO com o motivo',
  );
});

check('OUTSIDE_DEMO não guarda rota que o código não chama mais, nem rota que o demo responde, e todo motivo é dito', () => {
  const inCode = routesInCode();
  const demo = new Set<string>(A.DEMO_ROUTES.map((r: { pattern: string }) => r.pattern));
  for (const [route, reason] of Object.entries(A.OUTSIDE_DEMO as Record<string, string>)) {
    assert.ok(inCode.has(route), `${route} está em OUTSIDE_DEMO mas o código não chama mais`);
    assert.ok(!demo.has(route), `${route} está em OUTSIDE_DEMO e também em DEMO_ROUTES`);
    assert.ok(typeof reason === 'string' && reason.length >= 10, `${route} sem motivo`);
  }
});

check('cada rota do demo responde 200 no exemplo dela', () => {
  const now = new Date('2026-12-08T15:00:00Z');
  for (const route of A.DEMO_ROUTES as Array<{ pattern: string; sample: string }>) {
    assert.equal(normalizeRoute(route.sample.replace(/\/demo-[a-z-]+|\/\d{4}-\d{2}/g, '/${x}')), route.pattern, `o exemplo de ${route.pattern} não bate com o padrão`);
    const r = A.handleDemoRequest({ method: 'get', url: route.sample, params: { householdId: A.DEMO_HOUSEHOLD_ID } }, now);
    assert.equal(r.status, 200, `${route.sample} respondeu ${r.status}`);
  }
});

check('o teto do tsc não aceita erro de tipo em src/demo (é ali que o formato das respostas é conferido)', () => {
  const ceiling = readFileSync(root + 'scripts/tsc-ceiling.mjs', 'utf8');
  assert.match(ceiling, /src[\\/]+demo/, 'scripts/tsc-ceiling.mjs não olha src/demo');
  const api = readFileSync(frontSrc('demo/demoApi.ts'), 'utf8');
  for (const type of ['DashboardOverviewData', 'CashFlowResponse', 'CreditCardInvoiceResponse', 'CardCommitmentResponse', 'HomeSummaryData', 'SavingsScreenData', 'AccountsListResponse']) {
    assert.match(api, new RegExp(`\\b${type}\\b`), `demoApi.ts não tipa a resposta com ${type}`);
  }
});

// P47 #07: the demo answers the Fechamento (it opened with "Não foi possível conferir o mês")
check('o demo responde ao Fechamento com contas, cartão e pendências inventadas', () => {
  const r = A.handleDemoRequest({ method: 'get', url: '/dashboard/month-close', params: { householdId: A.DEMO_HOUSEHOLD_ID, month: '2026-11' } }, new Date('2026-12-08T15:00:00Z'));
  assert.equal(r.status, 200);
  const data = r.body.data;
  assert.equal(data.month, '2026-11');
  assert.ok(data.accounts.length >= 1, 'no account');
  assert.ok(data.cards.length >= 1, 'no card');
  const blockers = [...data.accounts.flatMap((a: any) => a.blockers), ...data.cards.flatMap((c: any) => c.blockers), ...data.general.blockers];
  assert.ok(blockers.length >= 1, 'no pending item to show');
});
