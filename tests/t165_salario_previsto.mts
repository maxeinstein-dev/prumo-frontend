import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P45 L1 (specs/planos/P45-previsao-futura-de-salario.md): o vínculo mostra o "Salário previsto" mês a mês, como já
// mostra o vale por dia útil, e a lista de próximos eventos da Renda ganha o "Próximo salário". Só tela: os dados são
// os `events.salary` que a tela já busca. Valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/income.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TX: any = await import(pathToFileURL(frontSrc('utils/incomeTexts.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PT = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const EN = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[P45 L1] Salário previsto no vínculo e próximo salário na Renda');

const TODAY = '2026-12-14';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function salaryEv(over: Record<string, any> = {}): any {
  return { competence: '2026-11', paymentDate: '2026-12-05', gross: 4000, workedDays: 30, vacationDays: 0, net: 3000, estimated: true, payroll: {}, ...over };
}
const YEAR = [
  salaryEv({ competence: '2026-10', paymentDate: '2026-11-05', net: 2950 }),
  salaryEv({ competence: '2026-11', paymentDate: '2026-12-05', net: 3000 }),
  salaryEv({ competence: '2026-12', paymentDate: '2027-01-05', net: 3000 }),
  salaryEv({ competence: '2027-01', paymentDate: '2027-02-05', net: 3100 }),
];

check('salaryToShow: the payment of the current month; without one, the next payment; none ahead is null', () => {
  assert.equal(I.salaryToShow(YEAR, TODAY).paymentDate, '2026-12-05', 'paid earlier this month still counts, like the list month total');
  const noneNow = YEAR.filter((s: { paymentDate: string }) => s.paymentDate !== '2026-12-05');
  assert.equal(I.salaryToShow(noneNow, TODAY).paymentDate, '2027-01-05');
  assert.equal(I.salaryToShow([YEAR[0]], TODAY), null);
  assert.equal(I.salaryToShow([], TODAY), null);
});

check('salaryToShow and neighbourSalary: dates out of order are sorted; the neighbour goes both ways and stops at the ends', () => {
  const shuffled = [YEAR[3], YEAR[0], YEAR[2], YEAR[1]];
  assert.equal(I.salaryToShow(shuffled, TODAY).paymentDate, '2026-12-05');
  assert.equal(I.neighbourSalary(shuffled, '2026-12-05', -1).paymentDate, '2026-11-05');
  assert.equal(I.neighbourSalary(shuffled, '2026-12-05', 1).paymentDate, '2027-01-05');
  assert.equal(I.neighbourSalary(shuffled, '2026-11-05', -1), null, 'start of the window');
  assert.equal(I.neighbourSalary(shuffled, '2027-02-05', 1), null, 'end of the window');
  assert.equal(I.neighbourSalary(shuffled, '2026-12-06', 1), null, 'a date that is not a payment has no neighbour');
});

check('salaryBreakdown: net in cents, the voucher that comes with the payslip apart, and the vacation warning only with vacation days', () => {
  const plain = I.salaryBreakdown(salaryEv({ net: 3000.5 }));
  assert.equal(plain.netCents, 300050);
  assert.equal(plain.benefitCents, 0);
  assert.equal(plain.reducedByVacation, false);
  const withBenefit = I.salaryBreakdown(salaryEv({ net: 3400, liquid: 3000, benefit: 400 }));
  assert.equal(withBenefit.netCents, 340000);
  assert.equal(withBenefit.liquidCents, 300000);
  assert.equal(withBenefit.benefitCents, 40000);
  const reduced = I.salaryBreakdown(salaryEv({ vacationDays: 10, workedDays: 20 }));
  assert.equal(reduced.reducedByVacation, true);
  assert.equal(reduced.vacationDays, 10);
  assert.equal(reduced.workedDays, 20);
  assert.equal(I.salaryBreakdown(salaryEv({ net: 3000 })).liquidCents, 300000, 'an older API without liquid: the liquid is the net');
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setOf = (over: Record<string, any> = {}): any => ({ employmentId: 'emp-1', salary: [], thirteenth: [], vacations: [], birthdayWithdrawals: [], fgts: { basis: null, months: [] }, benefits: [], ...over });

check('upcomingEvents: only the NEXT salary of each employment enters the list, with its date and net', () => {
  const a = setOf({ salary: YEAR });
  const b = setOf({ employmentId: 'emp-2', salary: [salaryEv({ paymentDate: '2026-12-20', net: 1800.25 })] });
  const list = I.upcomingEvents([a, b], TODAY);
  const salaries = list.filter((e: { kind: string }) => e.kind === 'salary');
  assert.equal(salaries.length, 2);
  assert.deepEqual(salaries.map((e: { date: string }) => e.date), ['2026-12-20', '2027-01-05']);
  assert.equal(salaries[0].amountCents, 180025);
  assert.equal(salaries[0].employmentId, 'emp-2');
  assert.equal(salaries[1].amountCents, 300000);
  assert.equal(salaries[1].availableCash, true);
  assert.equal(I.upcomingEvents([setOf({ salary: [YEAR[0]] })], TODAY).length, 0, 'nothing ahead: no salary row');
});

check('upcomingEvents: a payment dated today counts, and the salary sorts by date among the other events', () => {
  const a = setOf({
    salary: [salaryEv({ paymentDate: '2026-12-14', net: 2000 }), salaryEv({ paymentDate: '2027-01-05', net: 2000 })],
    thirteenth: [{ year: 2026, installment: 2, date: '2026-12-20', net: 1000, estimated: false }],
  });
  const list = I.upcomingEvents([a], TODAY);
  assert.deepEqual(list.map((e: { kind: string }) => e.kind), ['salary', 'thirteenth']);
});

check('texts: the new keys exist in pt-BR and en-US (English is not the Portuguese text) and fill their placeholders', () => {
  const keys = ['incomeSalaryForecastLabel', 'incomeSalaryForecastPaid', 'incomeSalaryForecastTitle', 'incomeSalaryForecastNoMonth', 'incomeSalaryForecastNet', 'incomeSalaryForecastBenefit', 'incomeSalaryForecastWorked', 'incomeSalaryForecastReduced', 'incomeSalaryForecastNote', 'incomeEventSalary'];
  for (const key of keys) {
    assert.ok(key in TX.INCOME_TEXTS_PT, `INCOME_TEXTS_PT lacks ${key}`);
    assert.equal(typeof PT[key], 'string', `pt-BR.json lacks ${key}`);
    assert.equal(typeof EN[key], 'string', `en-US.json lacks ${key}`);
    assert.notEqual(EN[key], PT[key], `${key} is not translated`);
    assert.equal(PT[key], TX.INCOME_TEXTS_PT[key], `${key} differs between the texts file and pt-BR.json`);
  }
  assert.match(TX.incomeText({}, 'incomeSalaryForecastTitle', { paid: 'janeiro de 2027', ref: 'dezembro de 2026' }), /janeiro de 2027.*dezembro de 2026/);
});

check('screens: the detail draws the salary forecast with month arrows, and the Renda list names the salary row', () => {
  const sections = read('components/income/DetailSections.tsx');
  assert.match(sections, /function SalaryMonth\(/);
  assert.match(sections, /salaryToShow\(/);
  assert.match(sections, /neighbourSalary\(/);
  assert.match(sections, /<SalaryMonth ctx=\{ctx\} \/>/, 'SalarySection renders the forecast');
  assert.match(read('pages/Income.tsx'), /incomeEventSalary/);
});
