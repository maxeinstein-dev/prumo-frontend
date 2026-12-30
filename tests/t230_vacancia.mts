import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Graham e Gordon 07: the vacancy of a FII of properties, with its quarter, how it is measured and why there is none,
// and as an indicator of the questions of the rating. Invented values only.
console.log('\n[carteira] vacância dos FIIs de imóveis');

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = async (f: string): Promise<any> => import(pathToFileURL(frontSrc(f)).href);
const A = await load('utils/analysis.ts');
const P = await load('utils/portfolio.ts');
const L = await load('utils/locale.ts');
/* eslint-enable @typescript-eslint/no-explicit-any */
const inEnglish = (fn: () => void) => { L.setActiveLocale('en-US'); try { fn(); } finally { L.setActiveLocale('pt-BR'); } };
const v = (o: object = {}) => A.vacancyView?.({ vacancy: { pct: 10.1223, ref: '2026-09-30', missing: null, emptyCount: 3, emptyPoints: 7.1188, ...o } });

check('vacância: o número com o trimestre, os imóveis quase vazios e o critério', () => {
  const r = v();
  assert.equal(r.result, '10,1% da área vaga · informe trimestral de set/2026');
  assert.equal(r.empty, '7,1 desses pontos vêm de 3 imóveis quase vazios.');
  assert.match(r.criterion, /prontos para renda.*CVM/);
  assert.equal(v({ emptyCount: 1 }).empty, '7,1 desses pontos vêm de 1 imóvel quase vazio.');
  assert.equal(v({ emptyCount: 0, emptyPoints: 0 }).empty, null);
});

check('vacância zero: diz que o informe não separa "tudo ocupado" de "campo em zero"', () => {
  const zero = v({ pct: 0, emptyCount: 0, emptyPoints: 0 });
  assert.equal(zero.result, '0,0% da área vaga · informe trimestral de set/2026');
  assert.match(zero.zero, /zero/);
  assert.equal(v().zero, null);
});

check('sem número: o motivo, nunca um valor; servidor antigo ou outro tipo não mostra a linha', () => {
  const why = (missing: string, ref: string | null = '2026-09-30') => v({ pct: null, ref, missing, emptyCount: 0, emptyPoints: 0 }).result;
  assert.match(why('partial_list'), /^Sem dado: .*só parte dos imóveis.*set\/2026/);
  assert.match(why('incoherent'), /^Sem dado: .*não batem.*set\/2026/);
  assert.match(why('not_filled'), /^Sem dado: .*não preencheu.*set\/2026/);
  assert.match(why('old_report', '2026-03-31'), /^Sem dado: .*antigo.*mar\/2026/);
  assert.match(why('no_data', null), /^Sem dado: .*pronto para renda/);
  assert.equal(A.vacancyView({ vacancy: null }), null);
  assert.equal(A.vacancyView({}), null);
});

check('pergunta ligada à vacância: opção dos FIIs, resposta com o trimestre e motivo da falta', () => {
  assert.ok(P.ruleIndicatorsFor('REAL_ESTATE_FUND').some((o: { value: string }) => o.value === 'VACANCY'));
  assert.ok(!P.ruleIndicatorsFor('STOCK').some((o: { value: string }) => o.value === 'VACANCY'));
  const rule = { indicator: 'VACANCY', op: '<=', limit: 10 };
  assert.equal(P.ruleText(rule), 'Vacância (%) ≤ 10');
  const note = (auto: object, origin: string | null = 'AUTO') => P.answerNote({ id: 'q', text: 't', yes: null, rule, origin, auto: { yes: false, value: 10.12, ref: '2026-09-30', missing: null, ...auto } });
  assert.equal(note({}), 'não · informe trimestral de set/2026: 10,1% da área vaga');
  assert.match(note({ yes: null, value: null, missing: 'incoherent' }, 'MANUAL'), /^você respondeu · .*não batem/);
});

check('vacância em inglês, e nenhum texto recomenda o ativo', () => {
  const all = () => {
    const r = v({ pct: 0 });
    const gone = ['partial_list', 'incoherent', 'old_report', 'no_data'].map((missing) => v({ pct: null, missing }).result);
    return [r.result, r.empty, r.criterion, r.zero, ...gone, P.ruleIndicatorsFor('REAL_ESTATE_FUND').find((o: { value: string }) => o.value === 'VACANCY').label];
  };
  const pt = all();
  assert.doesNotMatch(pt.join(' '), /barat|\bcar[oa]s?\b|\bcompr|\bvend/i);
  inEnglish(() => {
    const en = all();
    assert.doesNotMatch(en.join(' '), /cheap|expensive|\bbuy\b|\bsell\b/i);
    en.forEach((s: string, i: number) => assert.notEqual(s, pt[i]));
    assert.equal(en[0], '0.0% of the area is vacant · quarterly report of Sep/2026');
  });
});
