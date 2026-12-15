import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P47 #05: o Extrato com uma linha por lançamento. src/utils/extratoMobile.ts decide o que vai na segunda linha de cada
// lançamento, quando o dia mostra o total e quantos filtros estão ligados com "Filtros" fechado. EXTRATO_MOBILE_MODULE
// aponta para uma cópia mutada. Dados inventados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const E: any = await import(pathToFileURL(process.env.EXTRATO_MOBILE_MODULE || frontSrc('utils/extratoMobile.ts')).href);

console.log('\n[P47] Extrato com uma linha por lançamento');

check('P47-5a a categoria igual ao nome não se repete; a conta de dinheiro some', () => {
  assert.deepEqual(E.extratoRowMeta({ name: 'Farmácia', category: 'Farmácia', onCard: false }), { text: '', card: false });
  assert.deepEqual(E.extratoRowMeta({ name: 'Supermercado', category: 'supermercado', onCard: false }), { text: '', card: false });
});

check('P47-5b a categoria diferente do nome fica; o cartão vira um ícone, sem o nome da conta', () => {
  assert.deepEqual(E.extratoRowMeta({ name: 'Loja online', category: 'Compras Online', onCard: true }), { text: 'Compras Online', card: true });
  assert.deepEqual(E.extratoRowMeta({ name: 'Internet', category: 'Contas', onCard: false }), { text: 'Contas', card: false });
});

check('P47-5c quem pagou (outra pessoa) continua na linha', () => {
  assert.deepEqual(E.extratoRowMeta({ name: 'Mercado', category: 'Mercado', onCard: false, payer: 'Pago por Pessoa Teste' }), { text: 'Pago por Pessoa Teste', card: false });
});

check('P47-5d o total do dia só aparece com dois lançamentos ou mais', () => {
  assert.equal(E.showDayTotal(1), false);
  assert.equal(E.showDayTotal(2), true);
});

check('P47-5e com "Filtros" fechado, a contagem diz quantos filtros estão ligados', () => {
  assert.equal(E.activeFilterCount({ shortFilter: 'todos', accountId: 'all' }), 0);
  assert.equal(E.activeFilterCount({ shortFilter: 'despesas', accountId: 'all' }), 1);
  assert.equal(E.activeFilterCount({ shortFilter: 'cartao', accountId: 'conta-1' }), 2);
});

// ---- P47 #24: o período do Extrato, igual nas duas larguras -----------------------------------------------------------

check('P47-24a "Próximos" pede só datas depois de hoje, de qualquer mês (a aba antiga do computador)', () => {
  const today = new Date(2026, 11, 15, 10, 30);
  const p = E.extratoPeriod({ upcoming: true, range: { startDate: null, endDate: null }, monthKey: '2026-12', today });
  assert.equal(p.startDate.getTime(), new Date(2026, 11, 16).getTime());
  assert.equal(p.endDate, undefined);
});

check('P47-24b sem intervalo, o período é o mês do cabeçalho; um intervalo escolhido em "Filtros" vence o mês', () => {
  const today = new Date(2026, 11, 15);
  const month = E.extratoPeriod({ upcoming: false, range: { startDate: null, endDate: null }, monthKey: '2026-11', today });
  assert.equal(month.startDate.getTime(), new Date(2026, 10, 1).getTime());
  assert.equal(month.endDate.getTime(), new Date(2026, 10, 30, 23, 59, 59, 999).getTime());
  const start = new Date(2026, 9, 3);
  const end = new Date(2026, 9, 9);
  const range = E.extratoPeriod({ upcoming: false, range: { startDate: start, endDate: end }, monthKey: '2026-11', today });
  assert.equal(range.startDate, start);
  assert.equal(range.endDate, end);
});

check('P47-24c "Próximos" ligado conta como um filtro com "Filtros" fechado', () => {
  assert.equal(E.activeFilterCount({ shortFilter: 'todos', accountId: 'all', upcoming: true }), 1);
  assert.equal(E.activeFilterCount({ shortFilter: 'despesas', accountId: 'all', upcoming: true }), 2);
});

check('P47-24g "Limpar filtros" desliga também "Próximos" e a conta; trocar o mês do cabeçalho desliga "Próximos"', () => {
  const page = readFileSync(frontSrc('pages/Transactions.tsx'), 'utf8');
  const clear = page.slice(page.indexOf('onClearFilters: () => {'), page.indexOf('hasActiveFilters:'));
  assert.match(clear, /setActiveTab\('transactions'\)/, '"Limpar filtros" deixa "Próximos" ligado');
  assert.match(clear, /setAccountFilter\('all'\)/, '"Limpar filtros" deixa a conta escolhida');
  const has = page.slice(page.indexOf('hasActiveFilters:'), page.indexOf('\n', page.indexOf('hasActiveFilters:')));
  assert.match(has, /activeTab === 'scheduled'/);
  assert.match(has, /accountFilter !== 'all'/);
  assert.match(page, /useEffect\(\(\) => \{\s*setActiveTab\('transactions'\);\s*\}, \[monthKey\]\);/, 'trocar o mês não desliga "Próximos"');
});
