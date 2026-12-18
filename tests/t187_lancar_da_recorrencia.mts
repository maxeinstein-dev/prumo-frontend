import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P48 ticket 07: "Lançar a partir deste" numa recorrência do Fluxo. src/utils/launchFromFlow.ts lê o `launch` que o
// GET /dashboard/cash-flow manda só na próxima ocorrência de cada recorrência e monta o que o formulário de sempre
// (TransactionModal, pelo prefill) abre preenchido, com o `occurrenceOf` que o POST /transactions leva. A data é a
// prevista quando é hoje ou já passou, senão hoje. Servidor antigo (evento sem `launch`): nada de botão.
// LAUNCH_MODULE aponta para uma cópia alterada do módulo (sabotagem). Todos os valores são inventados.
console.log('\n[lançar a partir da recorrência] o Fluxo abre o formulário preenchido (P48 ticket 07)');

const modPath = process.env.LAUNCH_MODULE || frontSrc('utils/launchFromFlow.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let L: any = null;
try {
  L = await import(pathToFileURL(modPath).href);
} catch (e) {
  console.log(`       utils/launchFromFlow.ts não carregou: ${(e as Error).message.split('\n')[0]}`);
}
const need = () => assert.ok(L && typeof L.launchOf === 'function' && typeof L.launchPrefill === 'function', 'utils/launchFromFlow.ts não exporta launchOf e launchPrefill');

const TODAY = '2026-12-18';
const LAUNCH = {
  kind: 'recurrence', recurringId: 'rec-luz-exemplo', dueDate: '2026-12-22', type: 'EXPENSE',
  categoryName: 'UTILITIES', accountId: 'acc-exemplo', description: 'Conta de luz', amount: 180,
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ev = (over: Record<string, any> = {}): any => ({
  date: '2026-12-22', description: 'Conta de luz', amount: -180, source: 'recurrence', certainty: 'confirmed', overdue: false,
  originalDate: '2026-12-22', sourceId: 'rec-luz-exemplo', accountId: 'acc-exemplo', invoiceMonth: null, launch: { ...LAUNCH }, ...over,
});
const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

check('launchOf: o evento da próxima ocorrência devolve o launch', () => {
  need();
  assert.deepEqual(L.launchOf(ev()), LAUNCH);
});

check('launchOf: evento sem launch (servidor antigo, fatura, ocorrência seguinte) não tem botão', () => {
  need();
  assert.equal(L.launchOf(ev({ launch: undefined })), null);
  assert.equal(L.launchOf(ev({ source: 'invoice', launch: undefined })), null);
  assert.equal(L.launchOf(ev({ launch: null })), null);
});

check('launchOf: launch fora do formato não vira botão (tipo desconhecido, sem id, sem data, valor inválido)', () => {
  need();
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, kind: 'payroll' } })), null, 'outro kind (ticket 08) não é deste botão');
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, recurringId: '' } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, dueDate: '22/12/2026' } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, type: 'TRANSFER' } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, amount: Number.NaN } })), null);
  assert.equal(L.launchOf(ev({ launch: { ...LAUNCH, amount: -180 } })), null);
});

check('launchPrefill: tipo, conta, categoria, descrição e valor previstos, e o occurrenceOf com a data prevista', () => {
  need();
  const p = L.launchPrefill(LAUNCH, TODAY);
  assert.equal(p.type, 'EXPENSE');
  assert.equal(p.accountId, 'acc-exemplo');
  assert.equal(p.category, 'UTILITIES');
  assert.equal(p.description, 'Conta de luz');
  assert.equal(p.amount, 180);
  assert.deepEqual(p.occurrenceOf, { recurringId: 'rec-luz-exemplo', dueDate: '2026-12-22' });
});

check('launchPrefill: vencimento depois de hoje abre com a data de hoje (o occurrenceOf guarda a prevista)', () => {
  need();
  const p = L.launchPrefill(LAUNCH, TODAY);
  assert.ok(p.date instanceof Date);
  assert.equal(dayKey(p.date), TODAY);
  assert.equal(p.occurrenceOf.dueDate, '2026-12-22');
});

check('launchPrefill: vencimento hoje ou já passado abre com a data prevista', () => {
  need();
  assert.equal(dayKey(L.launchPrefill({ ...LAUNCH, dueDate: TODAY }, TODAY).date), TODAY);
  assert.equal(dayKey(L.launchPrefill({ ...LAUNCH, dueDate: '2026-12-15' }, TODAY).date), '2026-12-15');
});

check('launchPrefill: receita (salário alimentado pelo vínculo) abre como receita com o valor calculado', () => {
  need();
  const p = L.launchPrefill({ ...LAUNCH, type: 'INCOME', categoryName: 'SALARY', description: 'Salário', amount: 4321.09 }, TODAY);
  assert.equal(p.type, 'INCOME');
  assert.equal(p.amount, 4321.09);
});

check('os dois códigos novos do servidor têm texto em pt e en e estão na cópia do catálogo', () => {
  const codes = (JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf8')) as Array<{ code: string; status: number }>);
  const pt = JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8'));
  const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8'));
  const texts = readFileSync(frontSrc('utils/errorTexts.ts'), 'utf8');
  for (const code of ['RECURRING_OCCURRENCE_MOVED', 'RECURRING_OCCURRENCE_HELD']) {
    assert.ok(codes.some((c) => c.code === code && c.status === 409), `${code} não está em tests/backend-error-codes.json`);
    assert.ok(texts.includes(`err_${code}:`), `err_${code} não está em utils/errorTexts.ts`);
    assert.ok(typeof pt[`err_${code}`] === 'string' && pt[`err_${code}`], `err_${code} sem texto em pt-BR.json`);
    assert.ok(typeof en[`err_${code}`] === 'string' && en[`err_${code}`], `err_${code} sem texto em en-US.json`);
  }
});
