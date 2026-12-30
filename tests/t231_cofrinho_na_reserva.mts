import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Cofrinho do banco ligado a uma meta e meses cobertos pela reserva (specs/tickets/cofrinho-na-reserva, 07 a 09). Só
// valores inventados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = async (rel: string): Promise<any> => import(pathToFileURL(frontSrc(rel)).href);
const S = await load('utils/openFinanceSavings.ts');
const G = await load('utils/goalPositions.ts');
const C = await load('utils/captureSavings.ts');
const H = await load('utils/homeMobile.ts');
const X = await load('utils/extratoMobile.ts');
const en = JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf-8')) as Record<string, string>;

console.log('\n[cofrinho na reserva] utils/openFinanceSavings.ts, goalPositions.ts, captureSavings.ts');

const SERVER = { id: 's1', name: 'Cofrinho Verde', aliases: [], inPrumo: false, approxCents: 20000, asOf: '2030-02-20', ratePercent: 102.5, goalId: 'g1', goalSince: '2030-02-20', estimatedCents: 25050, estimatedAt: '2030-03-14T18:00:00.000Z' };
const body = (rows: unknown[]) => S.buildSavingsBody(rows).savings[0];

check('o cadastro leva e traz a meta e a taxa; sem taxa vai nulo', () => {
  const [row] = S.draftFromSavings([SERVER]);
  assert.equal(row.goalId, 'g1');
  assert.equal(row.rate, '102,5');
  assert.equal(body([row]).savingsGoalId, 'g1');
  assert.equal(body([row]).ratePercent, 102.5);
  assert.equal(body([{ ...row, rate: '', goalId: '' }]).ratePercent, null);
  assert.equal(body([{ ...row, goalId: '' }]).savingsGoalId, null);
  assert.equal(S.isSavingsChanged([row], [SERVER]), false);
  assert.equal(S.isSavingsChanged([{ ...row, goalId: '' }], [SERVER]), true);
});

check('cofrinho cuja meta foi excluída: salvar outra coisa não o devolve à conta; escolher "Nenhuma" sim', () => {
  const [row] = S.draftFromSavings([{ ...SERVER, goalId: null }]);
  assert.equal(row.goalId, S.GOAL_GONE);
  assert.ok(!('savingsGoalId' in body([row])), 'a chave não vai');
  assert.equal(body([{ ...row, goalId: '' }]).savingsGoalId, null);
});

check('escolher a meta tira o cofrinho do saldo da conta', () => {
  assert.deepEqual(S.withGoal({ name: 'A', aliases: '', inPrumo: true, balance: '', asOf: '', rate: '', goalId: '' }, 'g1').inPrumo, false);
});

check('cofrinho de meta precisa de saldo com data; taxa precisa ser um número maior que zero', () => {
  const row = { name: 'Cofrinho Verde', aliases: '', inPrumo: false, balance: '', asOf: '', rate: '', goalId: 'g1' };
  assert.match(S.savingsError([row]), /saldo/i);
  const ok = { ...row, balance: '200,00', asOf: '2030-02-20' };
  assert.equal(S.savingsError([ok]), null);
  for (const rate of ['abc', '0', '-5', '1001']) assert.match(S.savingsError([{ ...ok, rate }]), /CDI/, rate);
});

check('meses cobertos: a frase do cartão e a conta', () => {
  const goal = { coverage: { months: 2.5, targetMonths: 6, monthlySpending: 80, averageMonths: 2 } };
  assert.deepEqual(G.coverageHeadline(goal), ['goalsCoverage', { months: '2,5', target: '6' }]);
  assert.deepEqual(G.coverageHow(goal, (n: number) => `R$ ${n}`), ['goalsCoverageHow', { monthly: 'R$ 80', count: 2 }]);
  assert.equal(G.coverageHow({ coverage: { ...goal.coverage, averageMonths: 1 } }, String)[0], 'goalsCoverageHowOne');
  assert.equal(G.coverageHeadline({ coverage: null }), null);
  assert.equal(G.coverageHeadline({}), null);
});

check('o rascunho do cofrinho é reconhecido; o aviso antigo sem cofrinho cadastrado não', () => {
  const parsed = { kind: 'SAVINGS_MOVE', type: 'EXPENSE', amountCents: 5000, savingsId: 's1', savingsName: 'Cofrinho Verde' };
  assert.deepEqual(C.savingsMoveOf(parsed), { putAway: true, labelKey: 'appSavPutAway' });
  assert.deepEqual(C.savingsMoveOf({ ...parsed, type: 'INCOME' }), { putAway: false, labelKey: 'appSavTakenBack' });
  assert.equal(C.savingsMoveOf({ ...parsed, savingsId: undefined }), null);
  assert.equal(C.savingsMoveOf({ ...parsed, kind: 'PIX_OUT' }), null);
  assert.equal(C.savingsMoveOf(null), null);
  assert.equal(C.confirmSavingsPath('cap-1'), '/captures/cap-1/confirm-savings');
});

check('textos novos também em inglês', () => {
  for (const key of ['goalsCoverage', 'goalsCoverageHow', 'goalsCoverageHowOne', 'appSavPutAway', 'appSavTakenBack', 'invSavGoal', 'invSavRate']) assert.ok(en[key], key);
});

check('Início: o dinheiro guardado no cofrinho espera confirmação, mas não soma nas saídas', () => {
  const money = (cents: number) => `R$ ${cents / 100}`;
  const move = { type: 'EXPENSE', amount: 70, parsed: { kind: 'SAVINGS_MOVE', type: 'EXPENSE', savingsId: 's1' } };
  assert.equal(H.capturesLine(1, [move], money), '1 captura a confirmar');
  assert.equal(H.capturesLine(2, [move, { type: 'EXPENSE', amount: 10 }], money), '2 capturas a confirmar · R$ 10 em saídas');
});

check('extrato: o lançamento do cofrinho mostra só a descrição e abre para ver, não para editar', () => {
  const T = { type: 'TRANSFER', description: 'Guardado em Cofrinho Verde' };
  assert.equal(C.oneSidedTitle({ ...T, fromAccountId: 'a' }), 'Guardado em Cofrinho Verde');
  assert.equal(C.oneSidedTitle({ ...T, toAccountId: 'a' }), 'Guardado em Cofrinho Verde');
  assert.equal(C.oneSidedTitle({ ...T, fromAccountId: 'a', toAccountId: 'b' }), null);
  assert.equal(C.oneSidedTitle(T), null, 'sem nenhum lado, fica como era');
  assert.equal(C.oneSidedTitle({ type: 'EXPENSE', description: 'x', fromAccountId: 'a' }), null);
  for (const page of ['pages/Transactions.tsx', 'pages/Accounts.tsx']) {
    const src = readFileSync(frontSrc(page), 'utf-8');
    assert.match(src, /const oneSided = oneSidedTitle\(transaction\);\s+if \(oneSided\) return oneSided;/, `${page}: título`);
    assert.match(src, /const handleEdit\w* = \(transaction: Transaction\)[^{]*\{[^}]*oneSidedTitle\(transaction\)[^}]*setViewingTransaction\(transaction\)/, `${page}: abre para ver`);
  }
});

check('extrato: o lançamento do cofrinho só pode ser visto ou excluído, no celular e no computador', () => {
  const facts = { paid: true, readOnly: false, canConfirm: false, canSplit: false };
  assert.deepEqual(X.rowActions({ ...facts, oneSided: true }), ['view', 'delete']);
  assert.deepEqual(X.rowActions(facts), ['view', 'markAsPending', 'edit', 'delete']);
  assert.match(readFileSync(frontSrc('pages/Transactions.tsx'), 'utf-8'), /oneSided: !!oneSidedTitle\(/);
  assert.match(readFileSync(frontSrc('components/TransactionActionsMenu.tsx'), 'utf-8'), /!readOnly && !oneSided && /);
});

check('excluir o lançamento do cofrinho atualiza a caixa de capturas: o rascunho volta para ela', () => {
  const hook = readFileSync(frontSrc('hooks/api/useTransactions.ts'), 'utf-8').split('export function useDeleteTransaction()')[1].split('export function')[0];
  for (const key of ['captures', 'savings-goals']) assert.ok(hook.includes(`queryKey: ['${key}']`), key);
});

check('descartar o rascunho do cofrinho sempre passa pela pergunta, na caixa do extrato e na de capturas', () => {
  for (const page of ['pages/Captures.tsx', 'components/transactions/MobileCaptureBox.tsx']) {
    const src = readFileSync(frontSrc(page), 'utf-8');
    assert.match(src, /const handleDismiss = async \(item: CaptureItem\) => \{\s+if \(!householdId\) return;\s+if \(savingsMoveOf\(item\.parsed\)\) \{\s+setDismissingSavings\(item\);\s+return;/, page);
    assert.match(src, /<SavingsDismissDialog item=\{dismissingSavings\}/, page);
  }
});
