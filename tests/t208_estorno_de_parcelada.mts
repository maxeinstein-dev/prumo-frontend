import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, checkAsync, frontSrc } from './harness.mts';

// P48 ticket 03: estorno de compra parcelada. "Estornar" numa parcela trata a compra inteira: o formulário abre com o que
// o servidor diz que ainda falta estornar da série (refundableAmount) e com a descrição sem o "2/3"; o detalhe mostra
// "Estornado R$ X de R$ Y" com o total da compra (purchaseTotal); excluir a série leva a escolha sobre os estornos
// (?refunds=delete|keep). REFUND_LINK_MODULE e INSTALLMENT_SCREENS_MODULE apontam para cópias alteradas (sabotagem).
// Todos os valores são inventados.
console.log('\n[estorno de parcelada] formulário da compra inteira, total da série e exclusão da série (P48 ticket 03)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function load(envName: string, file: string): Promise<any> {
  try {
    return await import(pathToFileURL(process.env[envName] || frontSrc(file)).href);
  } catch (e) {
    console.log(`       ${file} não carregou: ${(e as Error).message.split('\n')[0]}`);
    return null;
  }
}
const R = await load('REFUND_LINK_MODULE', 'utils/refundLink.ts');
const S = await load('INSTALLMENT_SCREENS_MODULE', 'utils/installmentScreens.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const need = (mod: any, file: string, ...names: string[]) =>
  assert.ok(mod && names.every((name) => typeof mod[name] === 'function'), `${file} não exporta ${names.join(', ')}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const parcel = (over: Record<string, any> = {}): any => ({
  id: 'parcela-2', type: 'EXPENSE', description: 'Loja Inventada', amount: 100, categoryName: 'CLOTHING', category: 'Vestuário',
  accountId: 'cartao-exemplo', date: new Date(2027, 0, 7), paid: true, installmentId: 'inst:exemplo', installmentNumber: 2,
  totalInstallments: 3, refundedAmount: 0, refundableAmount: 300, purchaseTotal: 300, ...over,
});
const pt = (key: string, vars?: Record<string, string | number>) => (key === 'statementRefundDescription' ? `Estorno: ${vars?.description}` : key);

check('"Estornar" na parcela 2/3 de 100,00 abre com 300,00 (o que o servidor diz que falta da compra inteira)', () => {
  need(R, 'utils/refundLink.ts', 'refundPrefill');
  const prefill = R.refundPrefill(parcel(), new Date(2027, 0, 10), pt);
  assert.equal(prefill?.amount, 300);
  assert.equal(prefill?.refundOf, 'parcela-2', 'o vínculo aponta para a parcela tocada');
  assert.equal(prefill?.accountId, 'cartao-exemplo');
  assert.equal(prefill?.category, 'CLOTHING');
});

check('a descrição do estorno sai sem o "2/3", venha ele entre parênteses, solto ou com zeros', () => {
  need(R, 'utils/refundLink.ts', 'refundPrefill');
  for (const description of ['Loja Inventada', 'Loja Inventada (2/3)', 'Loja Inventada 2/3', 'Loja Inventada 02/03', 'Loja Inventada - 2/3']) {
    assert.equal(R.refundPrefill(parcel({ description }), new Date(2027, 0, 10), pt)?.description, 'Estorno: Loja Inventada', description);
  }
});

check('uma compra à vista com número na descrição mantém a descrição', () => {
  need(R, 'utils/refundLink.ts', 'refundPrefill');
  const single = parcel({ description: 'Kit 2/3 Inventado', installmentId: undefined, installmentNumber: undefined, totalInstallments: undefined, refundableAmount: 100, purchaseTotal: 100 });
  assert.equal(R.refundPrefill(single, new Date(2027, 0, 10), pt)?.description, 'Estorno: Kit 2/3 Inventado');
});

check('refundFieldsOf lê o purchaseTotal do servidor; refundTotalOf cai no valor da linha com servidor antigo', () => {
  need(R, 'utils/refundLink.ts', 'refundFieldsOf', 'refundTotalOf');
  assert.equal(R.refundFieldsOf({ refundedAmount: 50, refundableAmount: 250, purchaseTotal: 300 }).purchaseTotal, 300);
  assert.equal('purchaseTotal' in R.refundFieldsOf({ refundedAmount: 50 }), false);
  assert.equal(R.refundTotalOf(parcel()), 300);
  assert.equal(R.refundTotalOf(parcel({ purchaseTotal: undefined })), 100);
});

check('isWholePurchase: só a parcela de uma série é "compra inteira"', () => {
  need(R, 'utils/refundLink.ts', 'isWholePurchase');
  assert.equal(R.isWholePurchase(parcel()), true);
  assert.equal(R.isWholePurchase(parcel({ installmentNumber: undefined, totalInstallments: undefined })), false);
  assert.equal(R.isWholePurchase(parcel({ totalInstallments: 1 })), false);
});

check('installmentSeriesPath leva a escolha sobre os estornos na query', () => {
  need(S, 'utils/installmentScreens.ts', 'installmentSeriesPath');
  assert.equal(S.installmentSeriesPath('inst:x', { householdId: 'h1', refunds: 'keep' }), '/transactions/installments/inst%3Ax?householdId=h1&refunds=keep');
  assert.equal(S.installmentSeriesPath('inst:x', { fromNumber: 2, refunds: 'delete' }), '/transactions/installments/inst%3Ax?fromNumber=2&refunds=delete');
  assert.equal(S.installmentSeriesPath('inst:x', {}), '/transactions/installments/inst%3Ax', 'sem escolha, o caminho de sempre');
});

await checkAsync('deleteInstallmentScope repassa a escolha sobre os estornos para a parcela e para a série', async () => {
  need(S, 'utils/installmentScreens.ts', 'deleteInstallmentScope');
  const calls: unknown[] = [];
  const deleteOne = async (id: string, opts?: unknown) => { calls.push(['one', id, opts]); };
  const deleteSeries = async (installmentId: string, fromNumber?: number, refunds?: string) => { calls.push(['series', installmentId, fromNumber, refunds]); return { deletedIds: [] }; };
  const current = { id: 'parcela-2', installmentId: 'inst:x', installmentNumber: 2 };
  await S.deleteInstallmentScope({ current, scope: 'one', deleteOne, deleteSeries, refunds: 'keep' });
  await S.deleteInstallmentScope({ current, scope: 'following', deleteOne, deleteSeries, refunds: 'delete' });
  await S.deleteInstallmentScope({ current, scope: 'all', deleteOne, deleteSeries });
  assert.deepEqual(calls, [
    ['one', 'parcela-2', { refunds: 'keep' }],
    ['series', 'inst:x', 2, 'delete'],
    ['series', 'inst:x', undefined, undefined],
  ]);
});
