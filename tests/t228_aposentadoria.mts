import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Aposentadoria por renda (specs/tickets/aposentadoria-aporte-necessario): the form, the sentence of the card, why the
// number changed and the preview of an extra amount. The math mirrors the server's savings-goals.retirement.ts with the same
// cases. Every value is invented.
console.log('\n[metas] aposentadoria por renda');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R: any = await import(pathToFileURL(frontSrc('utils/retirement.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/savingsGoalsPlan.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = await import(pathToFileURL(frontSrc('utils/savingsGoalsTexts.ts')).href);
const ptBR = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
const enUS = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
const money = (n: number) => `R$ ${n.toFixed(2)}`;
const say = ([key, vars]: [string, Record<string, string | number>]) => G.goalsText(ptBR, key, vars);
const view = (over: Record<string, unknown> = {}) => ({
  monthlyIncome: 1000, incomeMonth: '2030-01', incomeToday: 1000, realRatePct: 5, targetAge: 60, monthsLeft: 240, status: 'contribute',
  requiredMonthly: 591.42, previous: null, pace: null, priorityGoal: null, ...over,
});

check('a conta da prévia dá os mesmos centavos do servidor', () => {
  assert.equal(R.retirementTargetCents(100_000, 5), 24_000_000);
  const at = (balanceCents: number, months = 240) => R.retirementNumbers({ incomeCents: 100_000, realRatePct: 5, months, balanceCents });
  assert.deepEqual(at(0), { requiredCents: 59_142, status: 'contribute' });
  assert.equal(at(1_000_000).requiredCents, 52_603);
  assert.equal(R.retirementNumbers({ incomeCents: 100_000, realRatePct: 12, months: 1, balanceCents: 9_900_000 }).requiredCents, 6_061);
  assert.deepEqual(at(24_000_000), { requiredCents: 0, status: 'reached' });
  assert.deepEqual(at(10_000_000), { requiredCents: 0, status: 'on_track' });
  assert.deepEqual(at(0, 0), { requiredCents: null, status: 'past_due' });
});

check('dinheiro extra: o novo aporte e quanto baixa; vazio não mostra nada; cobrindo a meta, meta alcançada', () => {
  const sim = (extraCents: number) => R.simulateExtra({ view: view(), balanceCents: 0, extraCents });
  assert.deepEqual(sim(1_000_000), { status: 'contribute', requiredCents: 52_603, lessCents: 6_539 });
  assert.equal(sim(0), null);
  assert.equal(sim(24_000_000).status, 'reached');
  assert.equal(sim(10_000_000).status, 'on_track');
  assert.equal(R.simulateExtra({ view: view({ monthsLeft: 0, requiredMonthly: null }), balanceCents: 0, extraCents: 100 }), null);
});

check('aporte por mês: a renda na data; o aporte necessário dá a renda desejada', () => {
  const sim = (monthlyCents: number) => R.simulateMonthly({ view: view(), balanceCents: 0, monthlyCents });
  assert.ok(Math.abs(sim(59_142) - 100_000) <= 1);
  assert.equal(sim(0), null);
});

check('formulário: renda, juro de 0,1 a 20, mês à frente e idade inteira opcional', () => {
  const draft = { income: 1000, rateText: '5', month: '2050-01', ageText: '' };
  const errors = (over: Record<string, unknown>) => R.retirementErrors({ ...draft, ...over }, '2030-01');
  assert.deepEqual(errors({}), []);
  assert.deepEqual(errors({ income: null }), ['income']);
  for (const rateText of ['', '0', '21', 'x', '0,05']) assert.deepEqual(errors({ rateText }), ['rate'], rateText);
  assert.deepEqual(errors({ rateText: '4,5' }), []);
  for (const month of [null, '2030-01', '2029-12', '2050-13']) assert.deepEqual(errors({ month }), ['date'], String(month));
  for (const ageText of ['0', '121', '60,5', 'x']) assert.deepEqual(errors({ ageText }), ['age'], ageText);
  assert.deepEqual(errors({ ageText: '60' }), []);
});

check('corpo do pedido: na edição a idade apagada vai como null; na criação ela fica de fora', () => {
  const draft = { income: 1000, rateText: '4,5', month: '2050-01', ageText: '' };
  assert.deepEqual(R.retirementPayload(draft, 'create'), { monthlyIncome: 1000, realRatePct: 4.5 });
  assert.deepEqual(R.retirementPayload(draft, 'update'), { monthlyIncome: 1000, realRatePct: 4.5, targetAge: null });
  assert.equal(R.retirementPayload({ ...draft, ageText: '60' }, 'create').targetAge, 60);
});

check('os tipos novos não viram reserva comum ao editar, e a aposentadoria não leva plano de aporte', () => {
  assert.equal(P.planDraftOf({ kind: 'EMERGENCY' }).kind, 'EMERGENCY');
  assert.equal(P.planDraftOf({ kind: 'RETIREMENT' }).kind, 'RETIREMENT');
  assert.equal(P.planDraftOf({ kind: 'OUTRO' }).kind, 'RESERVE');
  const typedBefore = { kind: 'RETIREMENT', monthlyContribution: 500, contributionDay: 10, dueMonth: null, accountId: '' };
  assert.equal(P.hasPlan(typedBefore), false);
  assert.deepEqual(P.planErrors(typedBefore), []);
  assert.deepEqual(P.planPayload(typedBefore, 'update'), { kind: 'RETIREMENT', monthlyContribution: null, contributionDay: null, dueMonth: null });
  // the emergency reserve keeps a plan like any reserve
  assert.equal(P.hasPlan({ kind: 'EMERGENCY', monthlyContribution: 500 }), true);
});

check('a frase do cartão, com e sem idade, e nos outros estados', () => {
  assert.equal(say(R.headline(view(), '01/2050', money)), 'Para se aposentar aos 60 com R$ 1000.00 por mês, aporte R$ 591.42 por mês.');
  assert.equal(say(R.headline(view({ targetAge: null }), '01/2050', money)), 'Para ter R$ 1000.00 por mês em 01/2050, aporte R$ 591.42 por mês.');
  assert.match(say(R.headline(view({ status: 'on_track', requiredMonthly: 0 }), '01/2050', money)), /sem aporte novo/);
  assert.match(say(R.headline(view({ status: 'past_due', requiredMonthly: null }), '01/2050', money)), /mude a data/);
});

check('por que o número mudou: o motivo de cada caso', () => {
  const why = (direction: string, reason: string | null, change = 19, contributed = 0) =>
    say(R.changeText({ month: '2030-01', requiredMonthly: 500, change, direction, reason, contributed }, money));
  assert.equal(why('up', 'nothing_kept'), 'Subiu R$ 19.00: nada aportado desde 01/2030.');
  assert.match(why('down', 'kept', 19, 800), /^Baixou R\$ 19\.00: R\$ 800\.00 aportados desde 01\/2030\.$/);
  assert.match(why('up', 'kept_less', 19, 100), /^Subiu R\$ 19\.00.*R\$ 100\.00/);
  assert.match(why('up', 'taken_out', 19, -100), /^Subiu.*saiu/);
  assert.match(why('up', 'assets'), /^Subiu.*ativos/);
  assert.match(why('down', 'assets'), /^Baixou.*ativos/);
  assert.match(why('same', null, 0), /^Igual/);
});

check('os textos novos existem nas duas línguas, e nenhum recomenda ativo', () => {
  const keys = Object.keys(G.GOALS_TEXTS_PT).filter((k) => /^goals(Ret|Emergency|KindRetirement|KindEmergency)/.test(k));
  assert.ok(keys.length > 20, String(keys.length));
  for (const k of keys) {
    assert.equal(ptBR[k], G.GOALS_TEXTS_PT[k], k);
    assert.ok(typeof enUS[k] === 'string' && !/[áàâãéêíóôõúç]/i.test(enUS[k]), k);
    assert.deepEqual((enUS[k].match(/\{\w+\}/g) ?? []).sort(), (ptBR[k].match(/\{\w+\}/g) ?? []).sort(), k);
    assert.doesNotMatch(ptBR[k], /compr|vend|barat|recomend/i, k);
  }
});

check('a recusa da meta incompleta tem o texto do app nas duas línguas', () => {
  assert.ok(ptBR.err_GOAL_RETIREMENT_INCOMPLETE && enUS.err_GOAL_RETIREMENT_INCOMPLETE);
});
