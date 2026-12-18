import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P49 ticket 16 (erros por código): as recusas da Renda (trabalho, verbas do holerite, férias, 13º, FGTS, simulador e a
// recorrência do salário) chegam com código próprio, e a tela escolhe o texto pelo código, com qualquer frase do servidor.
// Saíram a tabela de regex de incomeErrorKey (utils/income.ts), o /out of reach/ de simulationErrorKey
// (utils/incomeSimulator.ts) e a leitura de serverDetails da janela do trabalho: a recorrência parecida vem em `params`.
// Uma regex, um código: cada padrão de antes dá o mesmo texto incomeErr* de antes. Valores inventados.
console.log('\n[erros por código] renda e folha (P49 ticket 16)');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/income.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/incomeSimulator.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const inPt = <R,>(fn: () => R): R => { L.setActiveLocale('pt-BR'); return fn(); };
const inEn = <R,>(fn: () => R): R => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const refusal = (status: number, code: string, params?: Record<string, unknown>, message = 'Qualquer frase do servidor') =>
  A.toApiError(status, { success: false, error: { code, message, ...(params ? { params } : {}) } });
const ptTx = (key: string) => ptBR[key] ?? key;
const enTx = (key: string) => enUS[key] ?? key;
const incomeText = (err: unknown, tx: (k: string) => string): string => I.incomeErrorText(err, tx);
const simText = (err: unknown, tx: (k: string) => string): string => S.simulationErrorText(err, tx);

// O texto que cada padrão da regex dava antes (chave incomeErr* de hoje), agora pelo código.
const PT_BEFORE: Array<[code: string, status: number, text: string, params?: Record<string, unknown>]> = [
  ['PAYROLL_ACCOUNT_IS_CARD', 400, 'A conta não pode ser de cartão de crédito.'],
  ['PAYROLL_RECURRENCE_NOT_INCOME', 400, 'A recorrência vinculada precisa ser de receita.'],
  ['PAYROLL_RECURRENCE_IN_USE', 409, 'Esta recorrência já alimenta outro trabalho ou benefício.'],
  ['PAYROLL_DATE_TAKEN', 409, 'Já existe um registro com essa data. Escolha outro dia.'],
  ['PAYROLL_END_BEFORE_ADMISSION', 400, 'A saída não pode vir antes da admissão.'],
  ['PAYROLL_THIRTEENTH_ORDER', 400, 'A 1ª parcela do 13º não pode vir depois da 2ª.'],
  ['PAYROLL_VACATION_CHOOSE_ONE', 400, 'Informe a data de início das férias ou só o mês, não os dois.'],
  ['PAYROLL_VACATION_OVER_30_DAYS', 400, 'Dias de férias mais dias vendidos não podem passar de 30.', { max: 30 }],
  ['PAYROLL_PAY_DAY_REQUIRED', 400, 'Informe o dia do pagamento da verba.'],
  ['PAYROLL_PER_DAY_MUST_BE_EARNING', 400, 'Verba paga por dia útil é sempre um provento.'],
  ['PAYROLL_PER_DAY_OUTSIDE_BASES', 400, 'Verba paga por dia útil fica fora das bases de INSS, IRRF e FGTS.'],
  ['PAYROLL_CALC_ONLY_PER_DAY', 400, 'Margem, dia de pagamento, conta e recorrência só valem para verba paga por dia útil.', { fields: 'marginDays, payDay' }],
  ['PAYROLL_RECURRENCE_NOT_CASH', 400, 'Um benefício que não é dinheiro disponível não pode alimentar uma recorrência.'],
  ['PAYROLL_FGTS_BIRTHDAY_MONTH', 400, 'Escolha o mês do aniversário.'],
  ['PAYROLL_FGTS_TERMINATION_EXTRAS', 400, 'A modalidade rescisão não tem mês de aniversário nem valor esperado.'],
  ['PAYROLL_CITY_NEEDS_UF', 400, 'Para usar a cidade, informe a UF.'],
];

// Recusas que a regex não pegava (caíam na frase genérica ou na de conflito) e agora têm texto próprio.
const NEW_TEXTS = ['PAYROLL_UF_INVALID', 'PAYROLL_RECURRENCE_CREATE_OR_LINK', 'PAYROLL_RECURRENCE_NEEDS_ACCOUNT',
  'PAYROLL_RECURRENCE_NEEDS_GROSS', 'PAYROLL_SALARY_RECURRENCE_EXISTS', 'PAYROLL_REMOVED_MEANWHILE',
  'PAYROLL_EVENTS_RANGE_INVALID', 'PAYROLL_FORECAST_ONLY_CLT'];
const STATUS_409 = new Set(['PAYROLL_SALARY_RECURRENCE_EXISTS', 'PAYROLL_REMOVED_MEANWHILE']);

check('uma regex, um código: cada código dá o texto incomeErr* de antes, com qualquer frase do servidor', () => {
  for (const [code, status, text, params] of PT_BEFORE) {
    assert.equal(inPt(() => incomeText(refusal(status, code, params), ptTx)), text, code);
    // a frase de antes, que a regex lia, não decide mais nada
    assert.equal(inPt(() => incomeText(refusal(status, code, params, 'texto em inglês que nenhuma regex conhece'), ptTx)), text, code);
  }
});

check('em inglês, o mesmo código dá o texto em inglês da tela', () => {
  for (const [code, status, , params] of PT_BEFORE) {
    const en = inEn(() => incomeText(refusal(status, code, params), enTx));
    assert.ok(en && !/[áàâãéêíóôõúç{}]/.test(en), `${code}: ${en}`);
  }
  assert.equal(inEn(() => incomeText(refusal(400, 'PAYROLL_VACATION_OVER_30_DAYS', { max: 30 }), enTx)), 'Vacation days plus sold days cannot go over 30.');
  assert.equal(inEn(() => incomeText(refusal(400, 'PAYROLL_ACCOUNT_IS_CARD'), enTx)), 'The account cannot be a credit card.');
});

check('as recusas que caíam na frase genérica têm texto próprio, em português e em inglês', () => {
  for (const code of NEW_TEXTS) {
    const status = STATUS_409.has(code) ? 409 : 400;
    assert.equal(inPt(() => incomeText(refusal(status, code), ptTx)), ptBR[`err_${code}`], code);
    assert.equal(inEn(() => incomeText(refusal(status, code), enTx)), enUS[`err_${code}`], code);
  }
  // "já tem recorrência" não é mais "já existe um registro com essa data" (a regex /already has/ confundia as duas)
  assert.notEqual(inPt(() => incomeText(refusal(409, 'PAYROLL_SALARY_RECURRENCE_EXISTS'), ptTx)), 'Já existe um registro com essa data. Escolha outro dia.');
});

check('as decisões por status continuam: 404 é "não existe mais", código genérico cai na frase da Renda pelo status', () => {
  assert.equal(inPt(() => incomeText(refusal(404, 'EMPLOYMENT_NOT_FOUND'), ptTx)), ptBR.incomeErrNotFound);
  assert.equal(inPt(() => incomeText(refusal(404, 'NOT_FOUND'), ptTx)), ptBR.incomeErrNotFound);
  assert.equal(inPt(() => incomeText(refusal(409, 'CONFLICT'), ptTx)), ptBR.incomeErrConflict);
  assert.equal(inPt(() => incomeText(refusal(400, 'BAD_REQUEST'), ptTx)), ptBR.incomeErrGeneric);
  assert.equal(inPt(() => incomeText(A.toApiError(500, {}), ptTx)), ptBR.incomeErrGeneric);
  assert.equal(inPt(() => incomeText(undefined, ptTx)), ptBR.incomeErrGeneric);
  // código que o app ainda não conhece: a frase da Renda com o código, para reportar
  assert.equal(inPt(() => incomeText(refusal(400, 'PAYROLL_SOMETHING_NEW'), ptTx)), `${ptBR.incomeErrGeneric} (código PAYROLL_SOMETHING_NEW)`);
});

check('simulador: o líquido inalcançável vem pelo código, com qualquer frase; o resto segue pelo status', () => {
  const pt = 'Esse líquido não é alcançável com estas verbas e dependentes. Confira o valor e as verbas.';
  assert.equal(inPt(() => simText(refusal(400, 'PAYROLL_SIMULATION_OUT_OF_REACH'), ptTx)), pt);
  assert.equal(inPt(() => simText(refusal(400, 'PAYROLL_SIMULATION_OUT_OF_REACH', undefined, 'mensagem nova qualquer'), ptTx)), pt);
  assert.equal(inEn(() => simText(refusal(400, 'PAYROLL_SIMULATION_OUT_OF_REACH'), enTx)), 'This net cannot be reached with these items and dependents. Check the amount and the items.');
  // a frase antiga sem o código não vale mais nada
  assert.equal(inPt(() => simText(refusal(400, 'BAD_REQUEST', undefined, 'That net is out of reach'), ptTx)), ptBR.incomeSimErrInvalid);
  assert.equal(inPt(() => simText(A.toApiError(500, {}), ptTx)), ptBR.incomeSimErrGeneric);
  assert.equal(inPt(() => simText(undefined, ptTx)), ptBR.incomeSimErrGeneric);
});

check('recorrência parecida com o salário: a janela lê o candidato de params (id, descrição, valor), não de details', () => {
  const params = { id: 'rec-teste', description: 'Salário Empresa Teste', amount: 2345.67 };
  const withParams = refusal(409, 'SIMILAR_SALARY_RECURRENCE', params);
  assert.equal(typeof I.similarRecurrenceOf, 'function', 'similarRecurrenceOf em utils/income.ts');
  assert.deepEqual(I.similarRecurrenceOf(withParams), params);
  const onlyDetails = A.toApiError(409, { success: false, error: {
    code: 'SIMILAR_SALARY_RECURRENCE', message: 'A similar salary recurrence already exists',
    details: { id: ['rec-teste'], description: ['Salário Empresa Teste'], amount: ['2345.67'] },
  } });
  assert.equal(I.similarRecurrenceOf(onlyDetails), null, 'details não é mais lido');
  assert.equal(I.similarRecurrenceOf(refusal(409, 'PAYROLL_RECURRENCE_IN_USE', params)), null, 'outro código');
  assert.deepEqual(I.similarRecurrenceOf(refusal(409, 'SIMILAR_SALARY_RECURRENCE', { id: 'rec-teste' })), { id: 'rec-teste', description: '', amount: 0 });
  assert.equal(I.similarRecurrenceOf(undefined), null);
});

check('nenhuma regex sobre a frase do servidor sobra na Renda; os três arquivos saíram de SERVER_MESSAGE_READERS', () => {
  const files = ['utils/income.ts', 'utils/incomeSimulator.ts', 'components/income/EmploymentFormDialog.tsx', 'components/income/shared.tsx',
    'components/income/SimulatorPanel.tsx'];
  for (const file of files) {
    const src = readFileSync(frontSrc(file), 'utf8');
    assert.doesNotMatch(src, /serverMessage|serverDetails|out of reach|cannot be a credit card|already feeds|payDay is required/i, file);
  }
  const guard = readFileSync(new URL('./t186_erros_por_codigo.mts', import.meta.url), 'utf8');
  const readers = guard.slice(guard.indexOf('SERVER_MESSAGE_READERS'), guard.indexOf('};', guard.indexOf('SERVER_MESSAGE_READERS')));
  for (const file of ['utils/income.ts', 'utils/incomeSimulator.ts', 'components/income/EmploymentFormDialog.tsx']) {
    assert.ok(!readers.includes(`'${file}'`), `${file} ainda está em SERVER_MESSAGE_READERS`);
  }
});
