import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 04: compra à vista no cartão vira parcelada. Na edição, o campo de parcelas só se abre para uma compra comum,
// paga, à vista, de cartão; a prévia mostra as linhas que o SERVIDOR calculou (a tela não divide nada) e o corpo vai para
// PUT /transactions/:id/installment-plan. INSTALLMENT_PLAN_MODULE aponta para uma cópia alterada (sabotagem). Valores inventados.
console.log('\n[à vista vira parcelada] quem pode, prévia do servidor e corpo da rota (P48 ticket 04)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function load(envName: string, file: string): Promise<any> {
  try {
    return await import(pathToFileURL(process.env[envName] || frontSrc(file)).href);
  } catch (e) {
    console.log(`       ${file} não carregou: ${(e as Error).message.split('\n')[0]}`);
    return null;
  }
}
const P = await load('INSTALLMENT_PLAN_MODULE', 'utils/installmentPlan.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const need = (...names: string[]) => assert.ok(P && names.every((name) => typeof P[name] === 'function'), `utils/installmentPlan.ts não exporta ${names.join(', ')}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const purchase = (over: Record<string, any> = {}): any => ({
  id: 'compra-1', type: 'EXPENSE', description: 'Loja Inventada', amount: 300, categoryName: 'CLOTHING', accountId: 'cartao-exemplo',
  date: new Date(2026, 11, 7), paid: true, ...over,
});

check('compra à vista, paga, de cartão: o campo de parcelas se abre na edição', () => {
  need('canReplanInstallments');
  assert.equal(P.canReplanInstallments(purchase(), 'CREDIT'), true);
});

check('fora do cartão, receita, estorno, parcela, recorrência, paga por outra pessoa, pendente e pagamento de fatura: não', () => {
  need('canReplanInstallments');
  assert.equal(P.canReplanInstallments(purchase(), 'CHECKING'), false, 'conta corrente');
  assert.equal(P.canReplanInstallments(purchase(), undefined), false, 'conta desconhecida');
  assert.equal(P.canReplanInstallments(purchase({ type: 'INCOME' }), 'CREDIT'), false, 'receita');
  assert.equal(P.canReplanInstallments(purchase({ isRefund: true }), 'CREDIT'), false, 'estorno');
  assert.equal(P.canReplanInstallments(purchase({ installmentId: 'inst:x', installmentNumber: 1, totalInstallments: 3 }), 'CREDIT'), false, 'já parcelada (ticket 05)');
  assert.equal(P.canReplanInstallments(purchase({ recurringTransactionId: 'rec-1' }), 'CREDIT'), false, 'ocorrência de recorrência');
  assert.equal(P.canReplanInstallments(purchase({ paidByPersonId: 'p-1' }), 'CREDIT'), false, 'paga por outra pessoa');
  assert.equal(P.canReplanInstallments(purchase({ paid: false }), 'CREDIT'), false, 'pendente');
  assert.equal(P.canReplanInstallments(purchase({ attachmentUrl: 'invoice_pay:c:2026-11' }), 'CREDIT'), false, 'pagamento de fatura');
  assert.equal(P.canReplanInstallments(purchase({ id: undefined }), 'CREDIT'), false, 'ainda não gravada');
});

check('corpo e caminho da rota: o número de parcelas e se é só prévia', () => {
  need('installmentPlanPath', 'installmentPlanBody');
  assert.equal(P.installmentPlanPath('compra-1'), '/transactions/compra-1/installment-plan');
  assert.deepEqual(P.installmentPlanBody(3, true), { installments: 3, preview: true });
  assert.deepEqual(P.installmentPlanBody(3, false), { installments: 3 });
});

check('só pede a prévia com 2 a 120 parcelas inteiras', () => {
  need('wantsInstallmentPlan');
  assert.equal(P.wantsInstallmentPlan(1), false);
  assert.equal(P.wantsInstallmentPlan(2), true);
  assert.equal(P.wantsInstallmentPlan(120), true);
  assert.equal(P.wantsInstallmentPlan(121), false);
  assert.equal(P.wantsInstallmentPlan(2.5), false);
  assert.equal(P.wantsInstallmentPlan(Number.NaN), false);
});

check('a prévia diz parcela, valor, data e fatura de cada linha, com os números do servidor', () => {
  need('installmentPlanLines');
  const plan = {
    installments: 3, total: 100,
    rows: [
      { number: 1, amount: 33.34, date: '2026-12-07', invoiceMonth: '2027-01', invoiceState: 'open' },
      { number: 2, amount: 33.33, date: '2027-01-07', invoiceMonth: '2027-02', invoiceState: 'open' },
      { number: 3, amount: 33.33, date: '2027-02-07', invoiceMonth: '2027-03', invoiceState: 'open' },
    ],
    paidInvoices: [],
  };
  const money = (n: number) => `R$ ${n.toFixed(2)}`;
  const text = (key: string, vars?: Record<string, string | number>) => `${key}|${JSON.stringify(vars)}`;
  const lines = P.installmentPlanLines(plan, money, text);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.map((l: string) => JSON.parse(l.split('|')[1])), [
    { number: 1, count: 3, amount: 'R$ 33.34', date: '07/12', month: 'janeiro' },
    { number: 2, count: 3, amount: 'R$ 33.33', date: '07/01', month: 'fevereiro' },
    { number: 3, count: 3, amount: 'R$ 33.33', date: '07/02', month: 'março' },
  ]);
  assert.ok(lines.every((l: string) => l.startsWith('statementPlanLine|')));
});

const D = await load('DEMO_API_MODULE', 'demo/demoApi.ts');
check('a demonstração responde à prévia de uma compra do cartão e recusa gravar, como toda escrita do demo', () => {
  assert.ok(D && typeof D.handleDemoRequest === 'function', 'demo/demoApi.ts não carregou');
  const now = new Date(2026, 11, 18, 12);
  const list = D.handleDemoRequest({ method: 'get', url: '/transactions', params: { householdId: 'demo', limit: 100 } }, now).body.data;
  const accounts = D.handleDemoRequest({ method: 'get', url: '/accounts', params: {} }, now).body.data.accounts;
  const cardIds = new Set(accounts.filter((a: { type: string }) => a.type === 'CREDIT').map((a: { id: string }) => a.id));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const purchase = list.find((t: any) => t.type === 'EXPENSE' && cardIds.has(t.accountId) && !t.installmentId && t.paid !== false && !t.recurringTransactionId);
  assert.ok(purchase, 'o demo não tem compra à vista no cartão');
  const url = `/transactions/${purchase.id}/installment-plan`;
  const preview = D.handleDemoRequest({ method: 'put', url, data: JSON.stringify({ installments: 3, preview: true }) }, now);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.data.rows.length, 3);
  const sum = preview.body.data.rows.reduce((s: number, r: { amount: number }) => s + Math.round(r.amount * 100), 0);
  assert.equal(sum, Math.round(purchase.amount * 100), 'a soma das parcelas é o valor da compra');
  assert.equal(new Set(preview.body.data.rows.map((r: { invoiceMonth: string }) => r.invoiceMonth)).size, 3, 'uma parcela por fatura');
  const save = D.handleDemoRequest({ method: 'put', url, data: JSON.stringify({ installments: 3 }) }, now);
  assert.equal(save.status, 403);
});
