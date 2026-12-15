import assert from 'node:assert/strict';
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
