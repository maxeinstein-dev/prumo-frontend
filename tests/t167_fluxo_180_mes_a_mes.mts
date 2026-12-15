import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P45 L5 (specs/planos/P45-previsao-futura-de-salario.md): o Fluxo oferece o período de 180 dias (o backend já aceita) e
// ganha a lista "Mês a mês" (receber, pagar e sobra de 6 meses), da mesma rota do "Previsto no mês" do Início.
// Valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(frontSrc('utils/cashFlow.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/monthForecast.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CT: any = await import(pathToFileURL(frontSrc('utils/cashFlowTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PT = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const EN = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[P45 L5] Fluxo com 180 dias e lista Mês a mês');

check('the period 180 days is offered and kept; anything the route does not accept is the default', () => {
  assert.ok((C.CASH_FLOW_PERIODS as number[]).includes(180));
  assert.equal(C.normalizePeriod(180), 180);
  assert.equal(C.normalizePeriod(120), C.DEFAULT_CASH_FLOW_DAYS);
  assert.equal(C.normalizePeriod(365), C.DEFAULT_CASH_FLOW_DAYS);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const month = (key: string, receive: number, pay: number): any => ({
  month: key,
  receive: { total: receive, lines: [{ kind: 'salary', description: 'Salário', date: `${key}-05`, amount: receive, certainty: 'expected', sourceId: null, invoiceMonth: null, inTotal: true }] },
  pay: { total: pay, lines: [{ kind: 'recurrence', description: 'Aluguel', date: `${key}-10`, amount: pay, certainty: 'confirmed', sourceId: null, invoiceMonth: null, inTotal: true }] },
  save: { total: 0, lines: [] },
  leftover: receive - pay,
  afterSaving: receive - pay,
  posted: { income: 0, expense: 0 },
  paidByOthers: { total: 0, lines: [] },
  unassignedInvoices: [],
});
const KEYS = ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07'];

check('monthByMonth: one view per month of the answer, in order, at most 6, with the sobra of each', () => {
  const data = { currency: 'BRL', from: '2026-12', months: KEYS.map((k, i) => month(k, 3000, 1000 + i * 100)) };
  const list = F.monthByMonth(data);
  assert.equal(F.MONTH_BY_MONTH_COUNT, 6);
  assert.equal(list.length, 6);
  assert.deepEqual(list.map((v: { month: string }) => v.month), KEYS.slice(0, 6));
  assert.equal(list[0].leftoverCents, 200000);
  assert.equal(list[2].leftoverCents, 180000);
  assert.equal(list[0].receiveRows[0].id, 'salary');
  assert.equal(list[0].payRows[0].id, 'recurrence');
});

check('monthByMonth: no answer, or an answer with no months, is an empty list, never a crash', () => {
  assert.deepEqual(F.monthByMonth(undefined), []);
  assert.deepEqual(F.monthByMonth(null), []);
  assert.deepEqual(F.monthByMonth({ currency: null, from: '2026-12' }), []);
  assert.deepEqual(F.monthByMonth({ currency: null, from: '2026-12', months: [] }), []);
});

check('texts: the new keys exist in the texts file, in pt-BR.json and in en-US.json (English is not the Portuguese)', () => {
  const keys = ['cashFlowMonthsTitle', 'cashFlowMonthsHint', 'cashFlowMonthsLoadError'];
  for (const key of keys) {
    assert.ok(key in CT.CASH_FLOW_TEXTS_PT, `CASH_FLOW_TEXTS_PT lacks ${key}`);
    assert.equal(typeof PT[key], 'string', `pt-BR.json lacks ${key}`);
    assert.equal(typeof EN[key], 'string', `en-US.json lacks ${key}`);
    assert.equal(PT[key], CT.CASH_FLOW_TEXTS_PT[key], `${key} differs between the texts file and pt-BR.json`);
    assert.notEqual(EN[key], PT[key], `${key} is not translated`);
  }
  assert.equal(CT.CASH_FLOW_TEXTS_PT.cashFlowMonthsTitle, 'Mês a mês');
});

check('screens: the Fluxo (one screen at every width) draws the month by month (all accounts only), from the month route with 6 months', () => {
  const list = read('components/cashflow/CashFlowMonthByMonth.tsx');
  assert.match(list, /useMonthForecast\(/);
  assert.match(list, /MONTH_BY_MONTH_COUNT/);
  assert.ok(list.includes('data-testid="cash-flow-months"'));
  // P47 #21: one Fluxo screen for every width (the page draws MobileCashFlow)
  assert.match(read('pages/CashFlow.tsx'), /<MobileCashFlow\b/);
  assert.match(read('components/cashflow/MobileCashFlow.tsx'), /<CashFlowMonthByMonth /);
  for (const file of ['components/cashflow/MobileCashFlow.tsx']) {
    assert.match(read(file), /!accountId && <CashFlowMonthByMonth /, `${file}: the route is for the whole household, so a single account hides the list`);
  }
});

check('demo: the demonstration cash flow answers 180 days (it used to stop at 90)', () => {
  const now = new Date('2026-12-14T15:00:00Z');
  const res = A.handleDemoRequest({ method: 'get', url: '/dashboard/cash-flow', params: { householdId: A.DEMO_HOUSEHOLD_ID, days: 180 } }, now);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.period.days, 180);
  assert.ok(res.body.data.days.some((d: { date: string }) => d.date > '2027-03-20'), 'events past 90 days');
});
