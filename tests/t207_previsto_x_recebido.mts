import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 09: previsto × recebido na Renda. As rotas de eventos do vínculo mandam `received: { transactionId, date,
// amount } | null` em cada 13º, férias e saque-aniversário. A lista de próximos eventos da Renda tira o evento coberto;
// a linha do vínculo mostra "previsto R$ X · recebido R$ Y em DD/MM" (o segundo número só quando é diferente do
// primeiro, regra do P47); "Já recebi" lista as receitas sem vínculo da conta nos 45 dias em torno da data prevista.
// Lógica pura em src/utils/payrollReceived.ts. Valores inventados.
console.log('\n[previsto × recebido] Renda, linha do vínculo e "Já recebi" (P48 ticket 09)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/income.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let R: any = null;
try {
  R = await import(pathToFileURL(process.env.RECEIVED_MODULE || frontSrc('utils/payrollReceived.ts')).href);
} catch (e) {
  console.log(`       utils/payrollReceived.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = (...names: string[]) => {
  for (const n of names) assert.ok(R && typeof R[n] === 'function', `utils/payrollReceived.ts não exporta ${n}`);
};
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PT = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const EN = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

const TODAY = '2026-12-18';
const RECEIVED = { transactionId: 'tx-ferias', date: '2026-12-30', amount: 2750 };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const set = (received: any = null): any => ({
  employmentId: 'emp-exemplo',
  salary: [],
  thirteenth: [{ year: 2026, installment: 2, date: '2026-12-20', net: 1500, estimated: false, thirteenth: {}, received: null }],
  vacations: [{ id: 'vac-exemplo', paymentDate: '2027-01-04', period: {}, net: 2900, estimated: false, vacation: { warnings: [] }, received }],
  birthdayWithdrawals: [],
  fgts: { months: [] },
  benefits: [],
});

check('upcomingEvents: o evento coberto sai da lista de próximos eventos; o resto fica', () => {
  const before = I.upcomingEvents([set()], TODAY).map((e: { kind: string }) => e.kind);
  assert.deepEqual(before, ['thirteenth', 'vacation']);
  const after = I.upcomingEvents([set(RECEIVED)], TODAY).map((e: { kind: string }) => e.kind);
  assert.deepEqual(after, ['thirteenth']);
});

check('upcomingEvents: servidor antigo (sem o campo `received`) lista como antes', () => {
  const old = set();
  delete old.vacations[0].received;
  assert.equal(I.upcomingEvents([old], TODAY).length, 2);
});

check('receivedSummary: os dois valores quando diferentes, um só quando iguais, nada sem recebido', () => {
  need('receivedSummary');
  assert.deepEqual(R.receivedSummary(2900, RECEIVED), { transactionId: 'tx-ferias', date: '2026-12-30', forecastCents: 290000, receivedCents: 275000 });
  assert.deepEqual(R.receivedSummary(2750, RECEIVED), { transactionId: 'tx-ferias', date: '2026-12-30', forecastCents: 275000, receivedCents: null });
  assert.equal(R.receivedSummary(2900, null), null);
  assert.equal(R.receivedSummary(2900, undefined), null);
});

check('receivedLink: leva ao lançamento (o Extrato, receitas do dia do recebimento)', () => {
  need('receivedLink');
  assert.equal(R.receivedLink(RECEIVED), '/app/transactions?type=INCOME&startDate=2026-12-30&endDate=2026-12-30');
});

check('receivedWindow: 45 dias antes e depois da data prevista', () => {
  need('receivedWindow');
  assert.deepEqual(R.receivedWindow('2027-01-04'), { from: '2026-11-20', to: '2027-02-18' });
});

check('canMarkReceived: "Já recebi" só no evento não coberto e a até 45 dias de hoje', () => {
  need('canMarkReceived');
  assert.equal(R.canMarkReceived({ date: '2027-01-04', received: null }, TODAY), true);
  assert.equal(R.canMarkReceived({ date: '2027-01-04', received: RECEIVED }, TODAY), false);
  assert.equal(R.canMarkReceived({ date: '2027-06-30', received: null }, TODAY), false);
  assert.equal(R.canMarkReceived({ date: '2026-11-03', received: null }, TODAY), true);
});

check('receivedCandidates: receitas sem vínculo da conta na janela, da mais perto da data prevista para a mais longe', () => {
  need('receivedCandidates');
  const row = (over: Record<string, unknown>) => ({ id: 'x', type: 'INCOME', amount: 100, date: '2026-12-30', accountId: 'acc-salario', isRefund: false, payrollEventKey: null, recurringTransactionId: null, description: 'Receita', ...over });
  const rows = [
    row({ id: 'longe', date: '2026-12-01' }),
    row({ id: 'perto', date: '2026-12-30T00:00:00.000Z' }),
    row({ id: 'outra-conta', accountId: 'acc-outra' }),
    row({ id: 'despesa', type: 'EXPENSE' }),
    row({ id: 'estorno', isRefund: true }),
    row({ id: 'ja-cobre', payrollEventKey: 'thirteenth:2026:2' }),
    row({ id: 'da-recorrencia', recurringTransactionId: 'rec-salario' }),
    row({ id: 'fora-da-janela', date: '2026-11-01' }),
  ];
  assert.deepEqual(R.receivedCandidates(rows, '2027-01-04', 'acc-salario').map((r: { id: string }) => r.id), ['perto', 'longe']);
  // sem conta conhecida: todas as contas
  assert.deepEqual(R.receivedCandidates(rows, '2027-01-04', null).map((r: { id: string }) => r.id), ['perto', 'outra-conta', 'longe']);
});

check('payrollEventKey: o mesmo formato do servidor', () => {
  need('payrollEventKey');
  assert.equal(R.payrollEventKey({ kind: 'vacation', vacationId: 'vac-exemplo' }), 'vacation:vac-exemplo');
  assert.equal(R.payrollEventKey({ kind: 'thirteenth', year: 2026, installment: 2 }), 'thirteenth:2026:2');
  assert.equal(R.payrollEventKey({ kind: 'fgts_birthday', year: 2027 }), 'fgts_birthday:2027');
});

check('textos novos com inglês (pt e en iguais nas chaves)', () => {
  for (const key of ['incomeReceivedLine', 'incomeReceivedSame', 'incomeReceivedOpen', 'incomeAlreadyReceived', 'incomeAlreadyReceivedTitle', 'incomeAlreadyReceivedHint', 'incomeAlreadyReceivedEmpty', 'incomeAlreadyReceivedPick', 'appPayrollUncover', 'appPayrollUncovered', 'err_PAYROLL_EVENT_NOT_PLAIN_INCOME']) {
    assert.ok(PT[key], `pt-BR.json sem ${key}`);
    assert.ok(EN[key], `en-US.json sem ${key}`);
    assert.notEqual(PT[key], EN[key], `${key} sem tradução`);
  }
});
