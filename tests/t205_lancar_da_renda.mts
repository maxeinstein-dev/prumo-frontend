import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 08: "Lançar a partir deste" em férias, 13º e saque-aniversário do FGTS no Fluxo. O GET
// /dashboard/cash-flow manda `launch` de kind 'payroll' nesses eventos (nunca no benefício por dia útil);
// src/utils/launchFromFlow.ts monta o formulário como receita, na conta do salário, com o valor previsto e data de hoje,
// e o `payrollEvent` que o POST /transactions leva. Quando a data cai em outro mês que o do evento, o mês de referência
// vem preenchido com o mês do evento. LAUNCH_MODULE aponta para uma cópia alterada do módulo (sabotagem). Valores inventados.
console.log('\n[lançar a partir da renda] férias, 13º e saque do FGTS abrem o formulário preenchido (P48 ticket 08)');

const modPath = process.env.LAUNCH_MODULE || frontSrc('utils/launchFromFlow.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let L: any = null;
try {
  L = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/launchFromFlow.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = (...names: string[]) => {
  for (const n of ['launchOf', 'launchPrefill', ...names]) assert.ok(L && typeof L[n] === 'function', `utils/launchFromFlow.ts não exporta ${n}`);
};

const TODAY = '2026-12-18';
const VACATION = {
  kind: 'payroll', employmentId: 'emp-exemplo', eventKey: 'vacation:vac-exemplo', dueDate: '2026-12-31', type: 'INCOME',
  categoryName: 'SALARY', accountId: 'acc-salario', description: 'Férias', amount: 2900,
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ev = (over: Record<string, any> = {}): any => ({
  date: '2026-12-31', description: 'Férias', amount: 2900, source: 'payroll', certainty: 'estimated', overdue: false,
  originalDate: '2026-12-31', sourceId: 'emp-exemplo', accountId: 'acc-salario', invoiceMonth: null, launch: { ...VACATION }, ...over,
});
const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

check('launchOf: férias, 13º e saque do FGTS com launch de renda viram botão', () => {
  need();
  assert.deepEqual(L.launchOf(ev()), VACATION);
  assert.ok(L.launchOf(ev({ description: '13º salário (2ª parcela)', launch: { ...VACATION, eventKey: 'thirteenth:2026:2' } })));
  assert.ok(L.launchOf(ev({ description: 'Saque-aniversário FGTS', launch: { ...VACATION, eventKey: 'fgts_birthday:2027' } })));
});

check('launchOf: benefício (sem launch) e launch de renda fora do formato não têm botão', () => {
  need();
  assert.equal(L.launchOf(ev({ description: 'Vale-refeição', launch: undefined })), null);
  assert.equal(L.launchOf(ev({ launch: { ...VACATION, employmentId: '' } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...VACATION, eventKey: '' } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...VACATION, type: 'EXPENSE' } })), null, 'renda é sempre receita');
  assert.equal(L.launchOf(ev({ launch: { ...VACATION, amount: 0 } })), null);
});

check('launchPrefill: receita na conta do salário, categoria da recorrência, descrição e valor previstos, data de hoje e o payrollEvent', () => {
  need();
  const p = L.launchPrefill(VACATION, TODAY);
  assert.equal(p.type, 'INCOME');
  assert.equal(p.accountId, 'acc-salario');
  assert.equal(p.category, 'SALARY');
  assert.equal(p.description, 'Férias');
  assert.equal(p.amount, 2900);
  assert.equal(dayKey(p.date), TODAY);
  assert.deepEqual(p.payrollEvent, { employmentId: 'emp-exemplo', key: 'vacation:vac-exemplo' });
  assert.equal(p.occurrenceOf, undefined, 'renda não é ocorrência de recorrência');
  assert.equal(p.competenceMonth, '2026-12', 'o mês do evento, para o mês de referência');
});

check('launchPrefill da recorrência continua sem payrollEvent (ticket 07 intacto)', () => {
  need();
  const p = L.launchPrefill({ kind: 'recurrence', recurringId: 'rec-x', dueDate: '2026-12-22', type: 'EXPENSE', categoryName: 'UTILITIES', accountId: 'acc-x', description: 'Conta', amount: 50 }, TODAY);
  assert.equal(p.payrollEvent, undefined);
  assert.deepEqual(p.occurrenceOf, { recurringId: 'rec-x', dueDate: '2026-12-22' });
});

check('launchReference: data em outro mês que o do evento liga o mês de referência no mês do evento; no mesmo mês, não', () => {
  need('launchReference');
  assert.deepEqual(L.launchReference('2027-01', new Date(2026, 11, 30)), { enabled: true, month: '2027-01' });
  assert.deepEqual(L.launchReference('2026-12', new Date(2026, 11, 18)), { enabled: false, month: '2026-12' });
  assert.equal(L.launchReference(undefined, new Date(2026, 11, 18)), null, 'sem evento (recorrência): o formulário segue a regra de sempre');
});

check('payrollEventLabel: o nome do evento pela chave, para a linha "Cobre"', () => {
  need('payrollEventLabel');
  assert.equal(L.payrollEventLabel('vacation:vac-exemplo'), 'Férias');
  assert.equal(L.payrollEventLabel('thirteenth:2026:1'), '13º salário (1ª parcela)');
  assert.equal(L.payrollEventLabel('thirteenth:2026:2'), '13º salário (2ª parcela)');
  assert.equal(L.payrollEventLabel('fgts_birthday:2027'), 'Saque-aniversário FGTS');
  assert.equal(L.payrollEventLabel('outra:coisa'), null);
});

check('os dois códigos novos do servidor têm texto em pt e en e estão na cópia do catálogo', () => {
  const codes = (JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf8')) as Array<{ code: string; status: number }>);
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  const texts = readFileSync(frontSrc('utils/errorTexts.ts'), 'utf8');
  for (const [code, status] of [['PAYROLL_EVENT_COVERED', 409], ['PAYROLL_EVENT_UNKNOWN', 400]] as const) {
    assert.ok(codes.some((c) => c.code === code && c.status === status), `${code} não está em tests/backend-error-codes.json`);
    assert.ok(texts.includes(`err_${code}:`), `err_${code} não está em utils/errorTexts.ts`);
    assert.ok(typeof pt[`err_${code}`] === 'string' && pt[`err_${code}`], `err_${code} sem texto em pt-BR.json`);
    assert.ok(typeof en[`err_${code}`] === 'string' && en[`err_${code}`], `err_${code} sem texto em en-US.json`);
  }
});
