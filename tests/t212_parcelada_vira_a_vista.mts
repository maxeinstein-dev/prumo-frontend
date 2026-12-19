import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 05: compra parcelada vira à vista e troca do número de parcelas. O campo de parcelas também se abre na edição
// de uma parcela, com o número atual; "1" é à vista; a prévia diz o que sai e o que entra com os números do SERVIDOR
// (`current` e `rows`). INSTALLMENT_PLAN_MODULE aponta para uma cópia alterada (sabotagem). Valores inventados.
console.log('\n[parcelada vira à vista] parcela abre o campo, à vista, o que sai e o que entra (P48 ticket 05)');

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
const need = (...names: string[]) => assert.ok(P && names.every((name) => typeof P[name] === 'function'), `utils/installmentPlan.ts não exporta ${names.join(', ')}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const parcel = (over: Record<string, any> = {}): any => ({
  id: 'parcela-2', type: 'EXPENSE', description: 'Loja Inventada', amount: 100, categoryName: 'CLOTHING', accountId: 'cartao-exemplo',
  date: new Date(2027, 0, 7), paid: true, installmentId: 'inst:exemplo', installmentNumber: 2, totalInstallments: 3, ...over,
});
const money = (n: number) => `R$ ${n.toFixed(2)}`;
const text = (key: string, vars?: Record<string, string | number>) => `${key}|${JSON.stringify(vars ?? {})}`;
const row = (number: number, amount: number) => ({ number, amount, date: '2026-12-07', invoiceMonth: '2027-01', invoiceState: 'open' });

check('a parcela de uma compra do cartão abre o campo na edição, de qualquer parcela', () => {
  need('canReplanInstallments');
  assert.equal(P.canReplanInstallments(parcel(), 'CREDIT'), true, 'parcela 2/3');
  assert.equal(P.canReplanInstallments(parcel({ installmentNumber: 1 }), 'CREDIT'), true, 'parcela 1/3');
  assert.equal(P.canReplanInstallments(parcel(), 'CHECKING'), false, 'fora do cartão');
  assert.equal(P.canReplanInstallments(parcel({ paid: false }), 'CREDIT'), false, 'pendente');
});

check('o número atual da compra: o total de parcelas, ou 1 à vista', () => {
  need('currentInstallments');
  assert.equal(P.currentInstallments(parcel()), 3);
  assert.equal(P.currentInstallments(parcel({ installmentId: null, installmentNumber: null, totalInstallments: null })), 1);
});

check('só pede a prévia quando o número muda: 1 (à vista) vale para a parcelada, o número atual não', () => {
  need('wantsInstallmentPlan');
  assert.equal(P.wantsInstallmentPlan(1, 3), true, '3x para à vista');
  assert.equal(P.wantsInstallmentPlan(5, 3), true, '3x para 5x');
  assert.equal(P.wantsInstallmentPlan(3, 3), false, 'o mesmo número');
  assert.equal(P.wantsInstallmentPlan(1), false, 'à vista que continua à vista');
  assert.equal(P.wantsInstallmentPlan(0, 3), false);
  assert.equal(P.wantsInstallmentPlan(121, 3), false);
});

check('a prévia diz o que sai e o que entra, com os números do servidor', () => {
  need('installmentPlanSwap');
  const toCash = { installments: 1, rows: [row(1, 300)], current: { installments: 3, rows: [row(1, 100), row(2, 100), row(3, 100)] } };
  assert.equal(
    P.installmentPlanSwap(toCash, money, text),
    'statementPlanSwap|' + JSON.stringify({ before: 'statementPlanEqual|{"count":3,"amount":"R$ 100.00"}', after: 'statementPlanInCash|{"amount":"R$ 300.00"}' }),
  );
  const toFive = { installments: 5, rows: [1, 2, 3, 4, 5].map((n) => row(n, 60)), current: toCash.current };
  assert.match(P.installmentPlanSwap(toFive, money, text), /statementPlanEqual\|\{\\"count\\":5,\\"amount\\":\\"R\$ 60\.00\\"\}/);
  const uneven = { installments: 3, rows: [row(1, 33.34), row(2, 33.33), row(3, 33.33)], current: { installments: 1, rows: [row(1, 100)] } };
  const swap = P.installmentPlanSwap(uneven, money, text);
  assert.match(swap, /statementPlanInCash\|\{\\"amount\\":\\"R\$ 100\.00\\"\}/, 'sai: à vista');
  assert.match(swap, /statementPlanUneven\|\{\\"count\\":3,\\"first\\":\\"R\$ 33\.34\\",\\"other\\":\\"R\$ 33\.33\\"\}/, 'entra: a primeira diferente');
});

check('servidor sem `current` (anterior ao ticket 05): sem a frase do que sai', () => {
  need('installmentPlanSwap');
  assert.equal(P.installmentPlanSwap({ installments: 3, rows: [row(1, 100), row(2, 100), row(3, 100)] }, money, text), null);
});

check('a linha da prévia à vista diz "à vista", sem "1/1"', () => {
  need('installmentPlanLines');
  const lines = P.installmentPlanLines({ installments: 1, rows: [row(1, 300)] }, money, text);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith('statementPlanLineInCash|'), lines[0]);
});

const D = await load('DEMO_API_MODULE', 'demo/demoApi.ts');
check('a demonstração responde à prévia de uma parcela: à vista e outro número, com o que a compra é hoje', () => {
  assert.ok(D && typeof D.handleDemoRequest === 'function', 'demo/demoApi.ts não carregou');
  const now = new Date(2026, 11, 18, 12);
  const list = D.handleDemoRequest({ method: 'get', url: '/transactions', params: { householdId: 'demo', limit: 100 } }, now).body.data;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const installment = list.find((t: any) => t.installmentId && t.installmentNumber === 2);
  assert.ok(installment, 'o demo não tem parcela 2/3');
  const url = `/transactions/${installment.id}/installment-plan`;
  const toCash = D.handleDemoRequest({ method: 'put', url, data: JSON.stringify({ installments: 1, preview: true }) }, now);
  assert.equal(toCash.status, 200, JSON.stringify(toCash.body));
  assert.equal(toCash.body.data.rows.length, 1);
  assert.equal(toCash.body.data.current.installments, 3);
  const total = Math.round(installment.amount * 300);
  assert.equal(Math.round(toCash.body.data.rows[0].amount * 100), total, 'à vista leva o total da série');
  const five = D.handleDemoRequest({ method: 'put', url, data: JSON.stringify({ installments: 5, preview: true }) }, now);
  assert.equal(five.body.data.rows.reduce((s: number, r: { amount: number }) => s + Math.round(r.amount * 100), 0), total);
  assert.equal(D.handleDemoRequest({ method: 'put', url, data: JSON.stringify({ installments: 1 }) }, now).status, 403);
});
