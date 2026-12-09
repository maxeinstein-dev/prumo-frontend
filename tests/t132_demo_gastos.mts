import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// A tela Gastos no modo demonstração (/demo). Em 09/12/2026 ela abria com três avisos de erro nos dois idiomas ("Não
// foi possível revisar o mês", "Renda-base dos tetos: não deu para ler", "Não foi possível carregar os tetos"): as
// rotas /budgets/summary, /budgets/income-base e /review estavam fora do demo. E o comparativo mostrava as chaves
// cruas ("2026-12: 81% a menos que 2026-11"): o demo mandava "2026-12" onde o servidor manda o mês abreviado ("dez").

console.log('\n[demonstração] tela Gastos');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/spendingScreen.ts')).href);
const NOW = new Date('2026-12-08T15:00:00Z');
const MONTH = '2026-12';
const H = { householdId: A.DEMO_HOUSEHOLD_ID, month: MONTH };
const body = (url: string, locale: 'pt-BR' | 'en-US' = 'pt-BR', params: Record<string, unknown> = H) => {
  const r = A.handleDemoRequest({ method: 'get', url, params }, NOW, locale);
  assert.equal(r.status, 200, `${url} (${locale}) respondeu ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.data;
};
const money = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;

check('o demo responde às rotas que a tela Gastos lê, nos dois idiomas', () => {
  for (const route of ['/budgets/summary', '/budgets/income-base', '/review', '/dashboard/home', '/dashboard/overview']) {
    assert.ok(!(route in A.OUTSIDE_DEMO), `${route} ainda está em OUTSIDE_DEMO`);
    for (const locale of ['pt-BR', 'en-US'] as const) assert.ok(body(route, locale), `${route} sem dados`);
  }
});

check('a renda-base do mês é lida pela tela (não é "não deu para ler" nem "sem renda-base")', () => {
  const view = body('/budgets/income-base');
  assert.equal(view.month, MONTH);
  const amount = S.incomeBaseAmount(view);
  assert.ok(typeof amount === 'number' && amount > 0, `renda-base ${amount}`);
  assert.equal(S.incomeBaseOrigin(view), 'automática');
});

check('os tetos são os mesmos que o Início acompanha, e um deles é parte da renda-base', () => {
  const summary = body('/budgets/summary');
  const home = body('/dashboard/home');
  const base = S.incomeBaseAmount(body('/budgets/income-base'));
  const byName = new Map(summary.budgets.map((b: { categoryName: string }) => [b.categoryName, b]));
  for (const c of home.watch.categories) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row: any = byName.get(c.categoryName);
    assert.ok(row, `${c.categoryName} está no Início e não tem teto`);
    assert.equal(Math.round(row.monthlyLimit * 100), c.limitCents, `${c.categoryName}: teto diferente do Início`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const share = summary.budgets.find((b: any) => b.limitForm === 'share');
  assert.ok(share, 'nenhum teto em % da renda-base');
  assert.equal(Math.round(share.monthlyLimit * 100), Math.round(base * share.incomeSharePercent));
  const rows = S.categoryRows(summary.budgets, home, (n: string) => n, money, base);
  assert.equal(rows.length, summary.budgets.length);
  assert.ok(rows.every((r: { kind: string }) => r.kind === 'limited'), 'teto sem valor calculável');
});

check('a revisão do mês tem o que cortar, com as assinaturas do demo', () => {
  const review = body('/review');
  assert.equal(review.month, MONTH);
  const summary = body('/budgets/summary');
  const sections = S.spendingSections(review.suggestions, S.ceilingCategories(summary.budgets));
  assert.ok(sections.cut.length > 0, 'nada em "Onde cortar"');
  // As assinaturas custam o mesmo todo mês: não estão "acima do normal" (a média não conta mês antes do histórico).
  const above = sections.noCeiling.map((s: { categoryName: string }) => s.categoryName);
  assert.ok(!above.includes('SUBSCRIPTIONS') && !above.includes('HEALTHCARE'), `acima do normal sem motivo: ${above}`);
  assert.equal(review.totals.yearlyCents, review.suggestions.reduce((s: number, x: { yearlyCents: number | null }) => s + (x.yearlyCents ?? 0), 0));
  const en = body('/review', 'en-US');
  assert.ok(en.suggestions.some((s: { label: string }) => s.label === 'Video streaming'), 'rótulo sem tradução no inglês');
});

check('o comparativo mostra o mês pelo nome, no idioma em vigor', () => {
  const pt = S.comparisonView(body('/dashboard/overview').monthlyComparison, money);
  assert.ok(pt.change, 'sem frase de comparação');
  assert.doesNotMatch(pt.change, /\d{4}-\d{2}/, `chave crua: ${pt.change}`);
  assert.match(pt.change, /^dez: .* nov$/, pt.change);
  assert.deepEqual(pt.rows.map((r: { month: string }) => r.month), ['out', 'nov', 'dez']);
  const en = S.comparisonView(body('/dashboard/overview', 'en-US').monthlyComparison, money);
  assert.match(en.change, /^Dec: .* Nov$/, en.change);
});
