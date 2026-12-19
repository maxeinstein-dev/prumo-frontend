import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 01: "Estornar" uma compra pelo Extrato. src/utils/refundLink.ts lê o que o servidor manda na compra
// (`refundableAmount`, o que ainda pode ser estornado, calculado lá) e monta o formulário de sempre (TransactionModal,
// pelo prefill) como receita "É estorno", com a conta, a categoria e o valor da compra, data de hoje e descrição
// "Estorno: <compra>". `rowActions` só oferece "Estornar" quando há o que estornar. Servidor antigo (sem o campo): nada
// de ação. REFUND_LINK_MODULE aponta para uma cópia alterada do módulo (sabotagem). Todos os valores são inventados.
console.log('\n[estornar pela compra] a ação na linha e o formulário preenchido (P48 ticket 01)');

const modPath = process.env.REFUND_LINK_MODULE || frontSrc('utils/refundLink.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let R: any = null;
try {
  R = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/refundLink.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let X: any = null;
try {
  X = await import(pathToFileURL(frontSrc('utils/extratoMobile.ts')).href);
} catch (e) {
  console.log(`       utils/extratoMobile.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = () =>
  assert.ok(
    R && ['canRefund', 'refundPrefill', 'refundFieldsOf', 'refundDescription'].every((name) => typeof R[name] === 'function'),
    'utils/refundLink.ts não exporta canRefund, refundPrefill, refundFieldsOf e refundDescription',
  );

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const purchase = (over: Record<string, any> = {}): any => ({
  id: 'compra-exemplo', type: 'EXPENSE', description: 'Loja Inventada', amount: 120, categoryName: 'CLOTHING', category: 'Vestuário',
  accountId: 'cartao-exemplo', date: new Date(2026, 11, 5), paid: true, refundedAmount: 0, refundableAmount: 120, ...over,
});
const facts = (canRefund: boolean, over: Record<string, unknown> = {}) => ({ paid: true, readOnly: false, canConfirm: false, canSplit: true, canRefund, ...over });

check('canRefund: despesa paga com o que estornar oferece a ação', () => {
  need();
  assert.equal(R.canRefund(purchase()), true);
  assert.equal(R.canRefund(purchase({ refundedAmount: 40, refundableAmount: 80 })), true, 'estorno parcial: ainda há o que estornar');
});

check('canRefund: receita, transferência, pagamento de fatura e paga por outra pessoa não oferecem', () => {
  need();
  assert.equal(R.canRefund(purchase({ type: 'INCOME' })), false, 'receita');
  assert.equal(R.canRefund(purchase({ type: 'TRANSFER' })), false, 'transferência');
  assert.equal(R.canRefund(purchase({ attachmentUrl: 'invoice_pay:cartao-exemplo:2026-11' })), false, 'pagamento de fatura');
  assert.equal(R.canRefund(purchase({ paidByPersonId: 'pessoa-exemplo' })), false, 'despesa paga por outra pessoa');
});

check('canRefund: compra já estornada por inteiro, pendente ou de servidor antigo não oferece', () => {
  need();
  assert.equal(R.canRefund(purchase({ refundedAmount: 120, refundableAmount: 0 })), false, 'estornada por inteiro');
  assert.equal(R.canRefund(purchase({ paid: false })), false, 'pendente: nada foi pago ainda');
  const old = purchase();
  delete old.refundableAmount;
  delete old.refundedAmount;
  assert.equal(R.canRefund(old), false, 'servidor antigo (sem refundableAmount): sem a ação');
});

check('rowActions: "Estornar" entra depois de "Dividir" só quando a compra pode ser estornada, e nunca só leitura', () => {
  assert.ok(X && typeof X.rowActions === 'function', 'utils/extratoMobile.ts não exporta rowActions');
  assert.deepEqual(X.rowActions(facts(true)), ['view', 'markAsPending', 'edit', 'split', 'refund', 'delete']);
  assert.ok(!X.rowActions(facts(false)).includes('refund'));
  assert.deepEqual(X.rowActions(facts(true, { readOnly: true })), ['view']);
});

check('refundPrefill: receita "É estorno" com conta, categoria e o que falta estornar, data de hoje e "Estorno: <compra>"', () => {
  need();
  const today = new Date(2026, 11, 18);
  const prefill = R.refundPrefill(purchase({ refundedAmount: 40, refundableAmount: 80 }), today);
  assert.equal(prefill.type, 'INCOME');
  assert.equal(prefill.isRefund, true);
  assert.equal(prefill.refundOf, 'compra-exemplo');
  assert.equal(prefill.accountId, 'cartao-exemplo');
  assert.equal(prefill.category, 'CLOTHING', 'a categoria da compra, pelo nome que o formulário usa');
  assert.equal(prefill.amount, 80, 'o que ainda falta estornar');
  assert.equal(prefill.description, 'Estorno: Loja Inventada');
  assert.equal(prefill.date.getTime(), today.getTime());
  assert.equal(prefill.paid, true);
  assert.equal(R.refundPrefill(purchase({ refundableAmount: 0 }), today), null, 'nada a estornar: sem formulário');
});

check('refundDescription: a frase vem do texto da tela (pt e en), sem repetir o prefixo', () => {
  need();
  assert.equal(R.refundDescription('Loja Inventada'), 'Estorno: Loja Inventada');
  const en = (key: string, vars?: Record<string, string>) => (key === 'statementRefundDescription' ? `Refund: ${vars?.description}` : key);
  assert.equal(R.refundDescription('Loja Inventada', en), 'Refund: Loja Inventada');
  assert.equal(R.refundDescription(''), 'Estorno', 'compra sem descrição');
});

check('refundFieldsOf: lê do servidor o vínculo e os valores do estorno; servidor antigo fica sem os valores', () => {
  need();
  assert.deepEqual(R.refundFieldsOf({ isRefund: true, refundOfTransactionId: 'compra-exemplo' }), { isRefund: true, refundOfTransactionId: 'compra-exemplo' });
  assert.deepEqual(R.refundFieldsOf({ refundedAmount: 40, refundableAmount: 80 }), { isRefund: false, refundOfTransactionId: null, refundedAmount: 40, refundableAmount: 80 });
  assert.deepEqual(R.refundFieldsOf({}), { isRefund: false, refundOfTransactionId: null });
});
