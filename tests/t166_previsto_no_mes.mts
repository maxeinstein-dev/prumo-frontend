import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P45 L4 (specs/planos/P45-previsao-futura-de-salario.md): o Início mostra o "Previsto no mês" de qualquer mês à
// frente (até 12), no lugar da "Sobra do mês", com a resposta de GET /dashboard/month-forecast: receber (salário, vale
// em linha separada e outras receitas), pagar (recorrências, faturas que vencem no mês) e sobra. O "pago por outra
// pessoa" aparece à parte, fora do total. Valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/monthForecast.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const HT: any = await import(pathToFileURL(frontSrc('utils/homeTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PT = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const EN = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[P45 L4] Previsto no mês no Início');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const line = (kind: string, amount: number, over: Record<string, any> = {}): any => ({ kind, description: kind, date: '2027-04-10', amount, certainty: 'expected', sourceId: null, invoiceMonth: null, inTotal: true, ...over });
const block = (lines: Array<{ amount: number; inTotal: boolean }>) => ({ total: lines.filter((l) => l.inTotal).reduce((s, l) => s + l.amount, 0), lines });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function month(over: Record<string, any> = {}): any {
  const receive = [line('salary', 3000), line('benefit', 400, { description: 'Vale-refeição' })];
  const pay = [line('recurrence', 1000), line('invoice', 550, { invoiceMonth: '2027-03' })];
  return {
    month: '2027-04',
    receive: block(receive),
    pay: block(pay),
    save: { total: 0, lines: [] },
    leftover: 1850,
    afterSaving: 1850,
    posted: { income: 0, expense: 0 },
    paidByOthers: { total: 0, lines: [] },
    unassignedInvoices: [],
    ...over,
  };
}

const TODAY = '2026-12-14';

check('forecastPlan: any month ahead, up to 12 months, comes from the month route; this month keeps the 30 days; past stays posted', () => {
  assert.deepEqual(H.forecastPlan(TODAY, '2026-11'), { kind: 'past' });
  assert.deepEqual(H.forecastPlan(TODAY, '2026-12'), { kind: 'flow', days: 30 });
  assert.deepEqual(H.forecastPlan(TODAY, '2027-01'), { kind: 'month' });
  assert.deepEqual(H.forecastPlan(TODAY, '2027-04'), { kind: 'month' });
  assert.deepEqual(H.forecastPlan(TODAY, '2027-12'), { kind: 'month' }, '12 months ahead');
  assert.deepEqual(H.forecastPlan(TODAY, '2028-01'), { kind: 'beyond' }, '13 months ahead');
  assert.deepEqual(H.forecastPlan(TODAY, 'nope'), { kind: 'beyond' });
});

check('monthForecastView: receive, pay and leftover come from the totals of the route, in cents', () => {
  const v = F.monthForecastView(month());
  assert.equal(v.receiveCents, 340000);
  assert.equal(v.payCents, 155000);
  assert.equal(v.leftoverCents, 185000);
  assert.equal(v.tone, 'positive');
  const negative = F.monthForecastView(month({ pay: block([line('recurrence', 4000)]) }));
  assert.equal(negative.leftoverCents, 340000 - 400000);
  assert.equal(negative.tone, 'negative');
  assert.equal(F.monthForecastView(month({ receive: block([]), pay: block([]) })).tone, 'zero');
});

check('monthForecastView: the voucher is a row of its own, apart from the salary; rows with nothing are left out', () => {
  const v = F.monthForecastView(month());
  assert.deepEqual(v.receiveRows.map((r: { id: string }) => r.id), ['salary', 'benefit']);
  assert.equal(v.receiveRows[0].cents, 300000);
  assert.equal(v.receiveRows[1].cents, 40000);
  assert.deepEqual(v.payRows.map((r: { id: string }) => r.id), ['recurrence', 'invoice']);
  assert.equal(v.payRows[1].cents, 55000, 'the invoices that fall due in the month, summed');
});

check('monthForecastView: other income gets its own rows (13th, vacation, FGTS, other income, already posted) and two salaries sum in one row', () => {
  const v = F.monthForecastView(
    month({
      receive: block([line('salary', 1500), line('salary', 1500), line('thirteenth', 800), line('vacation', 900), line('fgts', 100), line('income', 250), line('posted', 70, { date: null })]),
    }),
  );
  assert.deepEqual(v.receiveRows.map((r: { id: string }) => r.id), ['salary', 'benefit', 'thirteenth', 'vacation', 'fgts', 'income', 'posted'].filter((id) => id !== 'benefit'));
  assert.equal(v.receiveRows[0].cents, 300000);
  assert.equal(v.receiveCents, 300000 + 80000 + 90000 + 10000 + 25000 + 7000);
});

check('monthForecastView: a benefit that is not available cash is shown outside the total, never inside it', () => {
  const v = F.monthForecastView(month({ receive: block([line('salary', 3000), line('benefit', 400, { inTotal: false })]) }));
  assert.equal(v.receiveCents, 300000);
  const outside = v.receiveRows.find((r: { outside: boolean }) => r.outside);
  assert.equal(outside.id, 'benefit');
  assert.equal(outside.cents, 40000);
  assert.equal(v.receiveRows.filter((r: { id: string; outside: boolean }) => r.id === 'benefit' && !r.outside).length, 0);
});

check('monthForecastView: what another person pays is a discreet number, outside the total', () => {
  const v = F.monthForecastView(month({ paidByOthers: block([line('recurrence', 120), line('recurrence', 80)]) }));
  assert.equal(v.paidByOthersCents, 20000);
  assert.equal(v.payCents, 155000, 'not added to the pay total');
  assert.equal(F.monthForecastView(month()).paidByOthersCents, 0);
});

check('monthForecastView: no float drift (0.1 + 0.2), and a bad answer is an empty month, never a crash', () => {
  const v = F.monthForecastView(month({ receive: block([line('salary', 0.1), line('salary', 0.2)]) }));
  assert.equal(v.receiveRows[0].cents, 30);
  const empty = F.monthForecastView(null);
  assert.equal(empty.receiveCents + empty.payCents + empty.leftoverCents + empty.paidByOthersCents, 0);
  assert.deepEqual(empty.receiveRows, []);
  assert.equal(F.monthForecastView({ month: '2027-04' }).payCents, 0);
});

check('monthForecastOf: picks the month of the answer; none for another month', () => {
  const data = { currency: 'BRL', from: '2027-04', months: [month()] };
  assert.equal(F.monthForecastOf(data, '2027-04').month, '2027-04');
  assert.equal(F.monthForecastOf(data, '2027-05'), null);
  assert.equal(F.monthForecastOf(undefined, '2027-04'), null);
});

check('texts: the new keys exist in the texts file, in pt-BR.json and in en-US.json (English is not the Portuguese)', () => {
  const keys = Object.keys(HT.HOME_TEXTS_PT).filter((k) => k.startsWith('homeForecast') && k !== 'homeForecastUnavailable');
  assert.ok(keys.length >= 12, `expected the forecast keys, found ${keys.length}`);
  for (const key of ['homeForecastTitle', 'homeForecastReceive', 'homeForecastPay', 'homeForecastLeftover', 'homeForecastPaidByOthers', 'homeForecastNote']) assert.ok(keys.includes(key), `lacks ${key}`);
  for (const key of keys) {
    assert.equal(typeof PT[key], 'string', `pt-BR.json lacks ${key}`);
    assert.equal(typeof EN[key], 'string', `en-US.json lacks ${key}`);
    assert.equal(PT[key], HT.HOME_TEXTS_PT[key], `${key} differs between the texts file and pt-BR.json`);
    assert.notEqual(EN[key], PT[key], `${key} is not translated`);
  }
  assert.equal(HT.HOME_TEXTS_PT.homeForecastTitle, 'Previsto no mês');
  assert.match(HT.homeText({}, 'homeForecastPaidByOthers', { amount: 'R$ 200,00' }), /R\$ 200,00/);
});

check('screens: the Início draws the card for a month ahead with the new route; the hook reads GET /dashboard/month-forecast', () => {
  const home = read('components/home/MobileHome.tsx');
  assert.match(home, /useMonthForecast\(/);
  assert.match(home, /MonthForecastCard/);
  assert.match(home, /plan\.kind === 'month'/);
  assert.match(read('hooks/api/useMonthForecast.ts'), /\/dashboard\/month-forecast/);
  assert.ok(read('components/home/MonthForecastCard.tsx').includes('data-testid="home-month-forecast"'));
});

check('demo: the demonstration answers the month route with fictitious data (every month ahead has a salary and a total)', () => {
  const now = new Date('2026-12-14T15:00:00Z');
  const res = A.handleDemoRequest({ method: 'get', url: '/dashboard/month-forecast', params: { householdId: A.DEMO_HOUSEHOLD_ID, from: '2027-04', months: 2 } }, now);
  assert.equal(res.status, 200);
  const months = res.body.data.months;
  assert.deepEqual(months.map((m: { month: string }) => m.month), ['2027-04', '2027-05']);
  for (const m of months) {
    assert.ok(m.receive.total > 0 && m.pay.total > 0, `${m.month} has receive and pay`);
    assert.ok(m.receive.lines.some((l: { kind: string }) => l.kind === 'salary'));
    assert.equal(Math.round((m.receive.total - m.pay.total) * 100), Math.round(m.leftover * 100));
  }
});
