import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P40 L1: o emprego do próprio usuário. Antes, sem uma pessoa marcada "Este sou eu" o seletor de dono só tinha as outras
// pessoas (ou o aviso "Cadastre uma pessoa antes"), e o emprego salvo não virava renda esperada sem uma recorrência ligada
// à mão. Agora o dono pode ficar em "Você" (o servidor cria a pessoa), o formulário pede o salário bruto e cria a
// recorrência do salário líquido, e oferece ligar a uma recorrência parecida que já exista. Valores inventados.

console.log('\n[renda] P40 L1: dono "Você" e recorrência do salário');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/incomeForms.ts')).href);
const PT = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const EN = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));

const CTX = {
  peopleIds: new Set(['p-2']),
  moneyAccountIds: new Set(['acc-main']),
  freeIncomeRecurrenceIds: new Set(['rec-free']),
  currentRecurrenceId: null,
};
const create = (over: Record<string, unknown> = {}) => ({ ...F.emptyEmploymentForm(''), employer: 'Empresa Exemplo', admissionDate: '2025-01-10', ...over });

check('P40-a: ao cadastrar, o dono pode ficar em "Você" (sem pessoa escolhida): o servidor o resolve', () => {
  const ctx = { ...CTX, ownerOptional: true };
  assert.deepEqual(F.validateEmployment(create(), ctx), {});
  assert.equal(F.validateEmployment(create({ personId: 'p-foreign' }), ctx).personId, 'incomeErrPerson', 'uma pessoa escolhida continua tendo de ser do cadastro');
  assert.equal(F.validateEmployment(create(), CTX).personId, 'incomeErrPerson', 'sem ownerOptional (edição) o dono segue obrigatório');
});

check('P40-b: criar a recorrência do salário pede a conta que recebe e o salário bruto', () => {
  const ctx = { ...CTX, ownerOptional: true };
  const errors = F.validateEmployment(create({ recurringTransactionId: F.NEW_SALARY_RECURRENCE }), ctx);
  assert.equal(errors.accountId, 'incomeErrAccountRequired');
  assert.equal(errors.grossSalary, 'incomeErrGrossRequired');
  assert.deepEqual(F.validateEmployment(create({ recurringTransactionId: F.NEW_SALARY_RECURRENCE, accountId: 'acc-main', grossSalary: '3.000,00' }), ctx), {});
  assert.equal(F.validateEmployment(create({ recurringTransactionId: F.NEW_SALARY_RECURRENCE, accountId: 'acc-main', grossSalary: '0,00' }), ctx).grossSalary, 'incomeErrAmountPositive');
  // sem criar a recorrência o salário é opcional, mas se vier tem de ser válido
  assert.deepEqual(F.validateEmployment(create(), ctx), {});
  assert.equal(F.validateEmployment(create({ grossSalary: '0,00' }), ctx).grossSalary, 'incomeErrAmountPositive');
});

check('P40-c: o corpo do cadastro sem dono escolhido não manda personId; com a recorrência nova manda createSalaryRecurrence e o bruto', () => {
  const body = F.employmentBody(create({ recurringTransactionId: F.NEW_SALARY_RECURRENCE, accountId: 'acc-main', grossSalary: '3.000,50' }), 'create', 'hh-1');
  assert.equal('personId' in body, false);
  assert.equal(body.createSalaryRecurrence, true);
  assert.equal(body.recurringTransactionId, null, 'criar e ligar não andam juntos');
  assert.equal(body.grossSalary, 3000.5);
  assert.equal(body.accountId, 'acc-main');
  const chosen = F.employmentBody(create({ personId: 'p-2' }), 'create', 'hh-1');
  assert.equal(chosen.personId, 'p-2');
  assert.equal('createSalaryRecurrence' in chosen, false);
  assert.equal('grossSalary' in chosen, false);
});

check('P40-d: ligar a uma recorrência que já existe manda o id e não manda a criação', () => {
  const body = F.employmentBody(create({ recurringTransactionId: 'rec-free', grossSalary: '3.000,00' }), 'create', 'hh-1');
  assert.equal(body.recurringTransactionId, 'rec-free');
  assert.equal('createSalaryRecurrence' in body, false);
  assert.equal(body.grossSalary, 3000);
});

check('P40-e: na edição, criar a recorrência manda createSalaryRecurrence e não desliga nem liga outra; "Nenhuma" continua desligando', () => {
  const edit = F.employmentBody(create({ personId: 'p-2', recurringTransactionId: F.NEW_SALARY_RECURRENCE, accountId: 'acc-main' }), 'edit');
  assert.equal(edit.createSalaryRecurrence, true);
  assert.equal('recurringTransactionId' in edit, false);
  assert.equal('grossSalary' in edit, false, 'o salário se lança na tela do trabalho, não na edição');
  const unlink = F.employmentBody(create({ personId: 'p-2', recurringTransactionId: '' }), 'edit');
  assert.equal(unlink.recurringTransactionId, null);
  assert.equal('createSalaryRecurrence' in unlink, false);
});

check('P40-f: uma recorrência parecida é a de mesma descrição ou de valor próximo ao líquido; só entre as livres', () => {
  const list = [
    { id: 'a', description: 'Salário Empresa Exemplo', amount: 9999 },
    { id: 'b', description: 'Pagamento mensal', amount: 2500 },
    { id: 'c', description: 'Aluguel recebido', amount: 1200 },
    { id: 'd', description: 'Vale', amount: 800 },
  ];
  const free = new Set(['a', 'b', 'c', 'd']);
  assert.equal(F.findSimilarSalaryRecurrence(list, free, { employer: 'Empresa Exemplo', netAmount: 2480 })?.id, 'a', 'a descrição vence o valor');
  assert.equal(F.findSimilarSalaryRecurrence(list.slice(1), free, { employer: 'Empresa Exemplo', netAmount: 2480 })?.id, 'b', 'valor dentro de 5%');
  assert.equal(F.findSimilarSalaryRecurrence(list.slice(2), free, { employer: 'Empresa Exemplo', netAmount: 2480 }), null, 'nada parecido');
  assert.equal(F.findSimilarSalaryRecurrence(list, new Set(['c']), { employer: 'Empresa Exemplo', netAmount: 2480 }), null, 'uma recorrência que já alimenta outro trabalho não entra');
  assert.equal(F.findSimilarSalaryRecurrence([{ id: 'x', description: 'SALARIO EMPRESA exemplo', amount: 1 }], new Set(['x']), { employer: 'Empresa Exemplo', netAmount: 2480 })?.id, 'x', 'sem acento nem caixa');
  assert.equal(F.findSimilarSalaryRecurrence([{ id: 'y', description: 'Pagamento', amount: 1 }], new Set(['y']), { employer: 'Ab', netAmount: 0 }), null, 'sem líquido calculável, só a descrição vale');
});

check('P40-g: os textos novos existem nos dois idiomas e o inglês não repete o português', () => {
  const keys = [
    'incomeFormGross', 'incomeFormGrossHint', 'incomeFormRecurrenceCreate', 'incomeFormPersonHintMe',
    'incomeErrAccountRequired', 'incomeErrGrossRequired', 'incomeSimilarTitle', 'incomeSimilarText', 'incomeSimilarLink', 'incomeSimilarCreate',
  ];
  for (const key of keys) {
    assert.ok(typeof PT[key] === 'string' && PT[key], `pt-BR sem ${key}`);
    assert.ok(typeof EN[key] === 'string' && EN[key], `en-US sem ${key}`);
    assert.notEqual(EN[key], PT[key], `${key} em inglês é igual ao português`);
  }
});
