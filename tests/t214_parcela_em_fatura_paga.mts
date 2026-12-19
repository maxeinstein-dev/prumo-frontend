import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 06: refazer as parcelas quando uma fatura JÁ PAGA muda de valor. A prévia do servidor traz `paidInvoices`
// (mês, antes, depois, diferença); a tela avisa com esses números e só grava com `acknowledgePaidInvoices: true` depois da
// segunda confirmação. Fatura só fechada avisa sem confirmação; aberta não avisa. INSTALLMENT_PLAN_MODULE aponta para uma
// cópia alterada (sabotagem). Valores inventados.
console.log('\n[parcela em fatura paga] aviso com os números do servidor e confirmação (P48 ticket 06)');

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

const money = (n: number) => `R$ ${n.toFixed(2)}`;
const text = (key: string, vars?: Record<string, string | number>) => `${key}|${JSON.stringify(vars ?? {})}`;
const row = (number: number, invoiceMonth: string, invoiceState: string) => ({ number, amount: 100, date: `${invoiceMonth}-07`, invoiceMonth, invoiceState });
const plan = (rows: unknown[], paidInvoices: unknown[] = []) => ({ installments: rows.length, total: 300, rows, paidInvoices });

check('o corpo só leva acknowledgePaidInvoices quando o usuário confirmou', () => {
  need('installmentPlanBody');
  assert.deepEqual(P.installmentPlanBody(3, true), { installments: 3, preview: true });
  assert.deepEqual(P.installmentPlanBody(3, false), { installments: 3 });
  assert.deepEqual(P.installmentPlanBody(3, false, false), { installments: 3 });
  assert.deepEqual(P.installmentPlanBody(3, false, true), { installments: 3, acknowledgePaidInvoices: true });
});

check('fatura paga pede a segunda confirmação; fechada ou aberta, não', () => {
  need('needsPaidInvoiceConfirmation');
  assert.equal(P.needsPaidInvoiceConfirmation(plan([row(1, '2026-11', 'paid')], [{ month: '2026-11', before: 300, after: 100, difference: -200 }])), true);
  assert.equal(P.needsPaidInvoiceConfirmation(plan([row(1, '2026-12', 'closed'), row(2, '2027-01', 'open')])), false);
  assert.equal(P.needsPaidInvoiceConfirmation(undefined), false);
  assert.equal(P.needsPaidInvoiceConfirmation({ installments: 2, total: 200, rows: [] }), false, 'servidor sem a lista');
});

check('o aviso da fatura paga diz mês, antes, depois e o crédito ou o que falta pagar, com os números do servidor', () => {
  need('paidInvoiceNotices');
  const credit = P.paidInvoiceNotices(plan([row(1, '2027-01', 'paid')], [{ month: '2027-01', before: 300, after: 100, difference: -200 }]), money, text);
  assert.deepEqual(credit, ['statementPlanPaidCredit|' + JSON.stringify({ month: 'janeiro', before: 'R$ 300.00', after: 'R$ 100.00', difference: 'R$ 200.00' })]);
  const owed = P.paidInvoiceNotices(plan([row(1, '2026-11', 'paid')], [{ month: '2026-11', before: 200, after: 250, difference: 50 }]), money, text);
  assert.deepEqual(owed, ['statementPlanPaidOwed|' + JSON.stringify({ month: 'novembro', before: 'R$ 200.00', after: 'R$ 250.00', difference: 'R$ 50.00' })]);
  assert.deepEqual(P.paidInvoiceNotices(plan([row(1, '2027-01', 'open')]), money, text), []);
});

check('fatura só fechada avisa uma vez por fatura; aberta e paga não entram nesse aviso', () => {
  need('closedInvoiceNotices');
  const rows = [row(1, '2026-11', 'paid'), row(2, '2026-12', 'closed'), row(3, '2027-01', 'open')];
  assert.deepEqual(P.closedInvoiceNotices(plan(rows, [{ month: '2026-11', before: 300, after: 100, difference: -200 }]), text), ['statementPlanClosed|{"month":"dezembro"}']);
  assert.deepEqual(P.closedInvoiceNotices(plan([row(1, '2027-01', 'open'), row(2, '2027-02', 'open')]), text), []);
});

const D = await load('DEMO_API_MODULE', 'demo/demoApi.ts');
check('a demonstração: compra à vista do cartão numa fatura paga traz a fatura na prévia, com antes e depois', () => {
  assert.ok(D && typeof D.handleDemoRequest === 'function', 'demo/demoApi.ts não carregou');
  const now = new Date(2026, 11, 18, 12);
  const list = D.handleDemoRequest({ method: 'get', url: '/transactions', params: { householdId: 'demo', limit: 500 } }, now).body.data;
  const card = D.handleDemoRequest({ method: 'get', url: '/accounts', params: { householdId: 'demo' } }, now).body.data;
  const cards = new Set((Array.isArray(card) ? card : card.accounts).filter((a: { type: string }) => a.type === 'CREDIT').map((a: { id: string }) => a.id));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const candidates = list.filter((t: any) => cards.has(t.accountId) && t.type === 'EXPENSE' && !t.installmentId && t.paid !== false && !t.isRefund);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let found: any = null;
  for (const t of candidates) {
    const answer = D.handleDemoRequest({ method: 'put', url: `/transactions/${t.id}/installment-plan`, data: JSON.stringify({ installments: 3, preview: true }) }, now);
    if (answer.status === 200 && answer.body.data.paidInvoices.length > 0) {
      found = { t, plan: answer.body.data };
      break;
    }
  }
  assert.ok(found, 'nenhuma compra à vista do demo cai numa fatura paga');
  const first = found.plan.paidInvoices[0];
  assert.equal(found.plan.rows[0].invoiceState, 'paid');
  assert.equal(first.month, found.plan.rows[0].invoiceMonth);
  assert.equal(Math.round((first.after - first.before) * 100), Math.round((found.plan.rows[0].amount - found.t.amount) * 100), 'a diferença é a parcela 1 menos a compra');
  assert.equal(Math.round(first.difference * 100), Math.round((first.after - first.before) * 100));
});
