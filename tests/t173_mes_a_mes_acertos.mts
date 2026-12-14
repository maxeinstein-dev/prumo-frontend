import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Mês a mês com os acertos com pessoas (decisão de 14/12/2026): o backend manda o acerto recebido como linha
// "settlement" de "receber" e o pago como linha "settlement" de "pagar". A tela mostra cada um numa linha com rótulo
// próprio (senão o total fecha e as linhas não). Valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const F: any = await import(pathToFileURL(frontSrc('utils/monthForecast.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const HT: any = await import(pathToFileURL(frontSrc('utils/homeTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PT = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const EN = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[Mês a mês] acertos com pessoas como dinheiro que moveu');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const line = (kind: string, amount: number, over: Record<string, any> = {}): any => ({ kind, description: '', date: null, amount, certainty: 'confirmed', sourceId: null, invoiceMonth: null, inTotal: true, ...over });
const block = (lines: Array<{ amount: number }>) => ({ total: lines.reduce((s, l) => s + l.amount, 0), lines });

check('monthForecastView: the settlement received is a row of "receber" and the one paid a row of "pagar", each with its own id', () => {
  const v = F.monthForecastView({
    month: '2026-12',
    receive: block([line('posted', 5000), line('settlement', 300.25)]),
    pay: block([line('posted', 1200.5), line('settlement', 80)]),
    save: { total: 0, lines: [] },
    leftover: 4019.75,
    afterSaving: 4019.75,
    posted: { income: 5000, expense: 1200.5 },
    paidByOthers: { total: 0, lines: [] },
    unassignedInvoices: [],
  });
  assert.deepEqual(v.receiveRows.map((r: { id: string; cents: number }) => [r.id, r.cents]), [['settlementReceived', 30025], ['posted', 500000]]);
  assert.deepEqual(v.payRows.map((r: { id: string; cents: number }) => [r.id, r.cents]), [['settlementPaid', 8000], ['posted', 120050]]);
  // the rows add up to the total of each block
  assert.equal(v.receiveRows.reduce((s: number, r: { cents: number }) => s + r.cents, 0), v.receiveCents);
  assert.equal(v.payRows.reduce((s: number, r: { cents: number }) => s + r.cents, 0), v.payCents);
});

check('texts: the labels of the two rows exist in the texts file, in pt-BR.json and in en-US.json, translated', () => {
  for (const key of ['homeForecastRowSettlementReceived', 'homeForecastRowSettlementPaid']) {
    assert.equal(typeof HT.HOME_TEXTS_PT[key], 'string', `texts file lacks ${key}`);
    assert.equal(PT[key], HT.HOME_TEXTS_PT[key], `${key} differs between the texts file and pt-BR.json`);
    assert.equal(typeof EN[key], 'string', `en-US.json lacks ${key}`);
    assert.notEqual(EN[key], PT[key], `${key} is not translated`);
  }
});

check('screen: the card maps both new row ids to their labels', () => {
  const card = read('components/home/MonthForecastCard.tsx');
  assert.match(card, /settlementReceived: 'homeForecastRowSettlementReceived'/);
  assert.match(card, /settlementPaid: 'homeForecastRowSettlementPaid'/);
});

check('demo: the current month of the demonstration has a received and a paid settlement, and the rows add up', () => {
  const now = new Date('2026-12-14T15:00:00Z');
  const res = A.handleDemoRequest({ method: 'get', url: '/dashboard/month-forecast', params: { householdId: A.DEMO_HOUSEHOLD_ID, from: '2026-12', months: 1 } }, now);
  const m = res.body.data.months[0];
  assert.ok(m.receive.lines.some((l: { kind: string }) => l.kind === 'settlement'));
  assert.ok(m.pay.lines.some((l: { kind: string }) => l.kind === 'settlement'));
  const v = F.monthForecastView(m);
  assert.ok(v.receiveRows.some((r: { id: string }) => r.id === 'settlementReceived'));
  assert.ok(v.payRows.some((r: { id: string }) => r.id === 'settlementPaid'));
  assert.equal(v.receiveRows.reduce((s: number, r: { cents: number }) => s + r.cents, 0), v.receiveCents);
  assert.equal(v.payRows.reduce((s: number, r: { cents: number }) => s + r.cents, 0), v.payCents);
});
