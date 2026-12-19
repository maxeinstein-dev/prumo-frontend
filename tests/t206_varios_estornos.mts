import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 02: vários estornos por compra. src/utils/refundLink.ts dá o selo da linha do Extrato ("estornada" quando
// não falta nada, "estorno parcial" quando falta; nada sem estorno ligado), sem segundo número; o segundo estorno abre
// com o que falta (o número do servidor); e a exclusão de uma compra com estorno pergunta o que fazer com eles (o 409
// TRANSACTION_PURCHASE_HAS_REFUNDS diz quantos são). REFUND_LINK_MODULE aponta para uma cópia alterada do módulo
// (sabotagem). Todos os valores são inventados.
console.log('\n[vários estornos] selo na linha, segundo estorno e exclusão que pergunta (P48 ticket 02)');

const modPath = process.env.REFUND_LINK_MODULE || frontSrc('utils/refundLink.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let R: any = null;
try {
  R = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/refundLink.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = (...names: string[]) =>
  assert.ok(R && names.every((name) => typeof R[name] === 'function'), `utils/refundLink.ts não exporta ${names.join(', ')}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const purchase = (over: Record<string, any> = {}): any => ({
  id: 'compra-exemplo', type: 'EXPENSE', description: 'Loja Inventada', amount: 200, categoryName: 'CLOTHING', category: 'Vestuário',
  accountId: 'cartao-exemplo', date: new Date(2026, 11, 5), paid: true, refundedAmount: 0, refundableAmount: 200, ...over,
});
const pt = (key: string, vars?: Record<string, string | number>) => (vars ? `${key}:${JSON.stringify(vars)}` : key);

check('refundSeal: 50,00 de 200,00 é "estorno parcial"', () => {
  need('refundSeal');
  assert.equal(R.refundSeal(purchase({ refundedAmount: 50, refundableAmount: 150 })), 'partial');
});

check('refundSeal: 200,00 de 200,00 é "estornada"', () => {
  need('refundSeal');
  assert.equal(R.refundSeal(purchase({ refundedAmount: 200, refundableAmount: 0 })), 'full');
});

check('refundSeal: sem estorno ligado, nenhum selo', () => {
  need('refundSeal');
  assert.equal(R.refundSeal(purchase()), null, 'zero estornado');
  assert.equal(R.refundSeal(purchase({ refundedAmount: undefined, refundableAmount: undefined })), null, 'servidor antigo');
  assert.equal(R.refundSeal(purchase({ type: 'INCOME', refundedAmount: 50 })), null, 'só despesa leva selo');
});

check('refundSeal: servidor sem refundableAmount compara com o valor da compra, em centavos', () => {
  need('refundSeal');
  assert.equal(R.refundSeal(purchase({ refundedAmount: 200, refundableAmount: undefined })), 'full');
  assert.equal(R.refundSeal(purchase({ refundedAmount: 199.97, refundableAmount: undefined })), 'partial');
});

check('refundSealText: o texto do selo, sem número', () => {
  need('refundSealText');
  assert.equal(R.refundSealText('full'), 'estornada');
  assert.equal(R.refundSealText('partial'), 'estorno parcial');
  assert.equal(R.refundSealText(null), '');
  assert.ok(!/\d/.test(R.refundSealText('partial')), 'o selo não traz número (regra do P47)');
});

check('o segundo estorno abre com o que falta: 150,00 de uma compra de 200,00 com 50,00 estornados', () => {
  need('refundPrefill');
  const prefill = R.refundPrefill(purchase({ refundedAmount: 50, refundableAmount: 150 }), new Date(2026, 11, 19), pt);
  assert.equal(prefill?.amount, 150);
  assert.equal(prefill?.refundOf, 'compra-exemplo');
  assert.equal(R.refundPrefill(purchase({ refundedAmount: 200, refundableAmount: 0 }), new Date(2026, 11, 19), pt), null, 'nada a estornar: sem formulário');
});

check('hasLinkedRefunds: compra com estorno ligado pede a escolha ao excluir', () => {
  need('hasLinkedRefunds');
  assert.equal(R.hasLinkedRefunds(purchase({ refundedAmount: 50 })), true);
  assert.equal(R.hasLinkedRefunds(purchase()), false);
  assert.equal(R.hasLinkedRefunds(purchase({ refundedAmount: undefined })), false, 'servidor antigo: exclusão de sempre');
});

check('refundsCountOfDeleteRefusal: o 409 do servidor diz quantos estornos há', () => {
  need('refundsCountOfDeleteRefusal');
  assert.equal(R.refundsCountOfDeleteRefusal({ code: 'TRANSACTION_PURCHASE_HAS_REFUNDS', params: { count: 2 } }), 2);
  assert.equal(R.refundsCountOfDeleteRefusal({ code: 'TRANSACTION_PURCHASE_HAS_REFUNDS', params: {} }), 1, 'sem número: ao menos um');
  assert.equal(R.refundsCountOfDeleteRefusal({ code: 'OUTRO_CODIGO', params: { count: 2 } }), null);
  assert.equal(R.refundsCountOfDeleteRefusal(new Error('sem rede')), null);
});

check('refundsDeleteMessage: um ou vários estornos', () => {
  need('refundsDeleteMessage');
  assert.equal(R.refundsDeleteMessage(1, pt), 'statementRefundsDeleteOne');
  assert.equal(R.refundsDeleteMessage(3, pt), 'statementRefundsDeleteMany:{"count":3}');
});

check('deleteTransactionPath: a escolha vai na query; sem escolha, o caminho de sempre', () => {
  need('deleteTransactionPath');
  assert.equal(R.deleteTransactionPath('compra-exemplo'), '/transactions/compra-exemplo');
  assert.equal(R.deleteTransactionPath('compra-exemplo', 'keep'), '/transactions/compra-exemplo?refunds=keep');
  assert.equal(R.deleteTransactionPath('compra-exemplo', 'delete'), '/transactions/compra-exemplo?refunds=delete');
});
