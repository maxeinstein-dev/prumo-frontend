import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P44 L6 (specs/planos/P44-despesa-paga-por-outra-pessoa.md): "Quem pagou" no lançamento rápido, no formulário completo
// e na edição (rota de conversão com prévia), e o rótulo "Paga por X" na lista. Lógica pura em utils/payerExpense.ts e
// utils/addSheet.ts; a tela de verdade roda em tests/dialog-sim/payer-scenarios.mjs. Valores e nomes inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/payerExpense.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/addSheet.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PT_TEXTS: any = await import(pathToFileURL(frontSrc('utils/peopleTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('demo/demoData.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const API: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ERR: any = await import(pathToFileURL(frontSrc('utils/errorTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const L: any = await import(pathToFileURL(frontSrc('utils/locale.ts')).href);
const inEn = <T,>(fn: () => T): T => { L.setActiveLocale('en-US'); try { return fn(); } finally { L.setActiveLocale('pt-BR'); } };
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PTJ = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const ENJ = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[P44 L6] Quem pagou');

const ANA = { id: 'p-ana', name: 'Ana Teste', isActive: true };
const BETO = { id: 'p-beto', name: 'Beto Teste', isActive: true };
const VOCE = { id: 'p-eu', name: 'Visitante Teste', isActive: true, isMe: true };
const INATIVA = { id: 'p-off', name: 'Carla Teste', isActive: false };
const sheet = { type: 'EXPENSE', amountCents: 6000, description: 'Conta de água', category: 'UTILITIES', accountId: 'acc-1', date: new Date(2026, 11, 8, 10, 0) };
const now = new Date(2026, 11, 8, 12, 0);

check('QP-a o seletor só oferece pessoa ativa que não é "você", e só em despesa', () => {
  assert.deepEqual(P.payerChoices([VOCE, ANA, INATIVA, BETO]).map((p: { id: string }) => p.id), ['p-ana', 'p-beto']);
  assert.equal(P.payerRowVisible('EXPENSE', [VOCE, ANA]), true);
  assert.equal(P.payerRowVisible('INCOME', [VOCE, ANA]), false, 'receita não tem quem pagou');
  assert.equal(P.payerRowVisible('EXPENSE', [VOCE, INATIVA]), false, 'sem pessoa ativa a linha não aparece');
  assert.equal(P.payerRowVisible('EXPENSE', []), false);
});

check('QP-b a folha rápida com pessoa manda paidByPersonId, sem conta e paga; sem pessoa fica como era', () => {
  const comPessoa = S.toTransactionInput({ ...sheet, paidByPersonId: 'p-ana' }, now);
  assert.equal(comPessoa.paidByPersonId, 'p-ana');
  assert.equal(comPessoa.accountId, '', 'sem conta');
  assert.equal(comPessoa.paid, true);
  // data futura: ainda assim a despesa nasce paga (o dinheiro já saiu do bolso dela)
  assert.equal(S.toTransactionInput({ ...sheet, date: new Date(2026, 11, 20), paidByPersonId: 'p-ana' }, now).paid, true);
  const sem = S.toTransactionInput(sheet, now);
  assert.equal(sem.accountId, 'acc-1');
  assert.equal('paidByPersonId' in sem, false, 'o corpo antigo não ganha campo novo');
  assert.equal('paidByPersonId' in S.toTransactionInput({ ...sheet, paidByPersonId: null }, now), false);
});

check('QP-c o formulário completo abre com a pessoa escolhida e sem conta', () => {
  const prefill = S.toFullFormPrefill({ ...sheet, paidByPersonId: 'p-ana' }, now);
  assert.equal(prefill.paidByPersonId, 'p-ana');
  assert.equal(prefill.accountId, '');
  assert.equal('paidByPersonId' in S.toFullFormPrefill(sheet, now), false);
});

check('QP-d com pessoa, o botão do formulário completo só promete repetir (não parcela nem divide)', () => {
  assert.match(S.fullFormLabel('CHECKING', true), /^Repetir$/);
  assert.match(S.fullFormLabel('CREDIT', true), /^Repetir$/);
  assert.match(S.fullFormLabel('CREDIT'), /Parcelar/);
});

check('QP-e o resumo diz "pago por X, você deve X"', () => {
  assert.equal(P.payerSummaryText('Ana Teste'), 'Pago por Ana Teste, você deve Ana Teste');
});

check('QP-f a lista mostra "Paga por X" no lugar da conta; com conta, o nome da conta', () => {
  assert.equal(P.rowAccountOrPayer({ paidByPersonName: 'Ana Teste' }, undefined), 'Paga por Ana Teste');
  assert.equal(P.rowAccountOrPayer({}, 'Conta Teste'), 'Conta Teste');
  assert.equal(P.rowAccountOrPayer({}, undefined), undefined);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const money = (n: number): string => `R$ ${n.toFixed(2).replace('.', ',')}`;

check('QP-g a prévia da conversão diz a variação do saldo por conta (volta a ser / passa a ser)', () => {
  const lines = P.payerPreviewLines(
    { dryRun: true, changed: true, accounts: [{ accountId: 'a1', name: 'Conta Teste', before: 960, after: 1000 }], share: { personId: 'p-ana', direction: 'I_OWE_THEM', amount: 40 } },
    money,
  );
  assert.deepEqual(lines, ['O saldo de Conta Teste volta a ser R$ 1000,00.']);
  const back = P.payerPreviewLines({ dryRun: true, changed: true, accounts: [{ accountId: 'a1', name: 'Conta Teste', before: 1000, after: 960 }], share: null }, money);
  assert.deepEqual(back, ['O saldo de Conta Teste passa a ser R$ 960,00.']);
  assert.deepEqual(P.payerPreviewLines({ dryRun: true, changed: true, accounts: [], share: null }, money), ['Nenhum saldo muda.']);
  assert.deepEqual(P.payerPreviewLines({ dryRun: true, changed: false, accounts: [], share: null }, money), []);
});

check('QP-h o corpo da conversão: pessoa sem conta; "eu" com a conta; dryRun só quando pedido', () => {
  assert.deepEqual(P.payerConversionBody('p-ana', 'acc-1', false), { paidByPersonId: 'p-ana' }, 'a pessoa não manda conta');
  assert.deepEqual(P.payerConversionBody(null, 'acc-1', false), { paidByPersonId: null, accountId: 'acc-1' });
  assert.deepEqual(P.payerConversionBody('p-ana', undefined, true), { paidByPersonId: 'p-ana', dryRun: true });
  assert.deepEqual(P.payerConversionBody(null, undefined, true), { paidByPersonId: null, dryRun: true });
});

check('QP-i só despesa simples pode trocar o pagador (nem parcela, nem estorno, nem pagamento de fatura, nem cartão)', () => {
  const ok = { type: 'EXPENSE', installmentId: undefined, isRefund: false, attachmentUrl: undefined };
  assert.equal(P.payerEditable(ok, 'CHECKING'), true);
  assert.equal(P.payerEditable({ ...ok, type: 'INCOME' }, 'CHECKING'), false);
  assert.equal(P.payerEditable({ ...ok, installmentNumber: 2, totalInstallments: 3 }, 'CHECKING'), false);
  assert.equal(P.payerEditable({ ...ok, isRefund: true }, 'CHECKING'), false);
  assert.equal(P.payerEditable({ ...ok, attachmentUrl: 'invoice_pay:abc' }, 'CHECKING'), false);
  assert.equal(P.payerEditable(ok, 'CREDIT'), false, 'cartão: v1 recusa');
  assert.equal(P.payerEditable({ ...ok, isSplit: true }, 'CHECKING'), false, 'com divisão entre membros');
  assert.equal(P.payerEditable({ ...ok, paidByPersonId: 'p-ana' }, undefined), true, 'a que já tem pagador segue editável (sem conta)');
});

check('QP-j a edição só chama a rota quando o pagador mudou', () => {
  assert.equal(P.payerChanged(undefined, null), false);
  assert.equal(P.payerChanged(null, null), false);
  assert.equal(P.payerChanged('p-ana', 'p-ana'), false);
  assert.equal(P.payerChanged(undefined, 'p-ana'), true);
  assert.equal(P.payerChanged('p-ana', null), true);
  assert.equal(P.payerChanged('p-ana', 'p-beto'), true);
});

check('QP-k voltar para "Eu" pede a conta; trocar de pessoa ou ir para pessoa não pede', () => {
  assert.equal(P.payerNeedsAccount('p-ana', null, ''), true);
  assert.equal(P.payerNeedsAccount('p-ana', null, 'acc-1'), false);
  assert.equal(P.payerNeedsAccount('p-ana', 'p-beto', ''), false);
  assert.equal(P.payerNeedsAccount(undefined, 'p-ana', ''), false);
  assert.equal(P.payerNeedsAccount(undefined, null, ''), false, 'nada mudou');
});

// ---- textos -------------------------------------------------------------------------------------------------------

const KEYS = [
  'pplPayWhoPaid', 'pplPayMe', 'pplPayHint', 'pplPayRowLabel', 'pplPaySummary', 'pplPayBalanceBack', 'pplPayBalanceDrops',
  'pplPayNoBalanceChange', 'pplPayPreviewLoading', 'pplPayPreviewFailed', 'pplPayPickAccount', 'pplPayEditHint',
];

check('QP-l todo texto novo está em português, no pt-BR.json e em inglês (t116)', () => {
  for (const key of KEYS) {
    assert.ok(PT_TEXTS.PEOPLE_TEXTS_PT[key], `${key} falta em peopleTexts.ts`);
    assert.ok(PTJ[key], `${key} falta em pt-BR.json`);
    assert.ok(ENJ[key], `${key} falta em en-US.json`);
    assert.notEqual(ENJ[key], PTJ[key], `${key} está igual ao português em inglês`);
    assert.equal(PTJ[key], PT_TEXTS.PEOPLE_TEXTS_PT[key], `${key} difere entre peopleTexts.ts e pt-BR.json`);
  }
});

// ---- ligação com o contexto e os ganchos ----------------------------------------------------------------------------

check('QP-m o contexto manda paidByPersonId e não escolhe a primeira conta quando a pessoa pagou', () => {
  const ctx = read('context/TransactionsContext.tsx');
  assert.match(ctx, /paidByPersonId/);
  assert.match(ctx, /transaction\.paidByPersonId\s*\?\s*undefined\s*:\s*\(?transaction\.accountId \|\| accounts\[0\]\?\.id/, 'com pagador não cai em accounts[0]');
  assert.match(ctx, /\.\.\.\(transaction\.paidByPersonId && \{ paidByPersonId: transaction\.paidByPersonId \}\)/);
});

check('QP-n a edição de quem tem pagador não manda a conta (o servidor recusa trocar de conta)', () => {
  const ctx = read('context/TransactionsContext.tsx');
  assert.match(ctx, /if \(transaction\.accountId && !transaction\.paidByPersonId\) updateData\.accountId/);
});

check('QP-o a rota de conversão tem gancho (PUT /transactions/:id/payer) e invalida lançamentos, contas e pessoas', () => {
  const hook = read('hooks/api/usePeople.ts');
  assert.match(hook, /export function useConvertPayer\(/);
  assert.match(hook, /apiClient\.put<[^>]*>\(`\/transactions\/\$\{transactionId\}\/payer`/);
  assert.match(hook, /invalidatePeopleData\(queryClient, \{ money: true \}\)/);
});

check('QP-p o tipo do lançamento lê paidByPerson do servidor', () => {
  assert.match(read('types/index.ts'), /paidByPersonId\?: string/);
  assert.match(read('types/index.ts'), /paidByPersonName\?: string/);
  const ctx = read('context/TransactionsContext.tsx');
  assert.match(ctx, /paidByPersonId: t\.paidByPerson\?\.id/);
  assert.match(ctx, /paidByPersonName: t\.paidByPerson\?\.name/);
});

check('QP-q o extrato do celular e a lista do computador mostram "Paga por X"', () => {
  assert.match(read('pages/Transactions.tsx'), /rowAccountOrPayer\(tx, accountName\)/);
  // a página converte a lista por conta própria (não usa a do contexto): o nome de quem pagou tem de passar por ela
  assert.match(read('pages/Transactions.tsx'), /paidByPersonName: raw\.paidByPerson\?\.name/);
  // P47 #17: on the statement of one account the row says only who paid (the account is the screen itself)
  assert.match(read('components/transactions/TransactionItem.tsx'), /rowAccountOrPayer\(transaction, undefined\)/);
});

// ---- demo ---------------------------------------------------------------------------------------------------------

check('QP-r o demo tem uma despesa paga por pessoa (sem conta, com o nome) e a linha dela no razão', () => {
  const world = D.buildWorld(new Date('2026-12-14T12:00:00Z'));
  const paidBy = world.transactions.filter((t: { paidByPerson?: unknown; paid: boolean }) => t.paidByPerson && t.paid);
  assert.ok(paidBy.length >= 1, 'falta a despesa paga por pessoa no demo');
  for (const t of paidBy) {
    assert.equal(t.type, 'EXPENSE');
    assert.equal(t.accountId, undefined, 'despesa paga por pessoa não tem conta');
    assert.equal(t.paid, true);
    assert.ok(t.paidByPerson.name && t.paidByPerson.id);
  }
  const ledger = A.DEMO_ROUTES.find((r: { pattern: string }) => r.pattern === '/people/:p/months');
  const answer = ledger.answer(world, {}, [paidBy[0].paidByPerson.id], 'pt-BR');
  assert.ok(answer.body.data.flatMap((m: { entries: unknown[] }) => m.entries).some((e: { source: string; transactionId: string }) => e.source === 'payer' && paidBy.some((t: { id: string }) => t.id === e.transactionId)), 'o razão da pessoa traz a linha "payer"');
});

check('QP-s a despesa paga por pessoa não mexe no saldo das contas do demo (ela não tem conta)', () => {
  const world = D.buildWorld(new Date('2026-12-14T12:00:00Z'));
  const accountIds = new Set(world.accounts.map((a: { id: string }) => a.id));
  for (const t of world.transactions) {
    if (t.paidByPerson) assert.ok(!t.accountId || !accountIds.has(t.accountId));
  }
});

check('QP-t "Dividir" não é oferecido numa despesa que a pessoa pagou (a divisão é gerenciada pelo servidor)', () => {
  assert.match(read('pages/Transactions.tsx'), /canSplit: canSplitShares && tx\.type === TransactionType\.EXPENSE && !tx\.paidByPersonId/);
  assert.match(read('components/transactions/TransactionItem.tsx'), /onSplitShares && transaction\.type === TransactionType\.EXPENSE && !transaction\.paidByPersonId/);
});

// 18/12/2026: compra capturada da notificação (Mercado Pago) oferecia "Quem pagou" e, ao escolher a pessoa, a prévia e o
// salvar mostravam a recusa do servidor em inglês, duas vezes. O dinheiro saiu da conta: a troca não é oferecida.
check('QP-u compra que veio do banco ou de notificação não troca o pagador (a planilha MaxFin continua trocando)', () => {
  const ok = { type: 'EXPENSE', installmentId: undefined, isRefund: false, attachmentUrl: undefined };
  assert.equal(P.payerEditable({ ...ok, sourceRef: 'notif:abc123' }, 'CHECKING'), false, 'notificação');
  assert.equal(P.payerEditable({ ...ok, sourceRef: 'ofx:999:hash' }, 'CHECKING'), false, 'OFX');
  assert.equal(P.payerEditable({ ...ok, sourceRef: 'pluggy:xyz' }, 'CHECKING'), false, 'Open Finance');
  assert.equal(P.payerEditable({ ...ok, sourceRef: 'maxfin:2026-10:debit:4' }, 'CHECKING'), true, 'planilha é registro seu');
  assert.equal(P.payerEditable({ ...ok, sourceRef: null }, 'CHECKING'), true, 'lançada à mão');
  assert.equal(P.payerFromBank({ ...ok, sourceRef: 'notif:abc123' }), true);
  assert.equal(P.payerFromBank({ ...ok, sourceRef: 'maxfin:2026-10:debit:4' }), false);
  assert.equal(P.payerFromBank({ ...ok, type: 'INCOME', sourceRef: 'notif:abc123' }), false, 'só despesa recebe o aviso');
});

check('QP-v a lista guarda a origem (sourceRef) do lançamento que veio da API', () => {
  assert.match(read('context/TransactionsContext.tsx'), /sourceRef: t\.sourceRef \?\? null/);
  assert.match(read('types/index.ts'), /sourceRef\?: string \| null/);
  // O Extrato e o painel "A confirmar" montam o lançamento por conta própria: a origem tem de vir nos dois
  assert.match(read('pages/Transactions.tsx'), /sourceRef: raw\.sourceRef \?\? null/);
  assert.match(read('components/transactions/DueToConfirmPanel.tsx'), /sourceRef: t\.sourceRef \?\? null/);
});

check('QP-w a recusa da troca de pagador vem pelo código (P49 ticket 03): texto do app em pt e en, sem ler a frase do servidor', () => {
  const english = 'qualquer coisa que o servidor escreva';
  const fromBank = API.toApiError(409, { success: false, error: { code: 'PAYER_FROM_BANK', message: english } });
  assert.equal(fromBank.message, ERR.ERROR_TEXTS_PT.err_PAYER_FROM_BANK, 'português pelo código');
  assert.equal(fromBank.specific, true);
  assert.ok(/banco/.test(fromBank.message) && /Dividir/.test(fromBank.message), `diz por quê e o que fazer: ${fromBank.message}`);
  const fromBankEn = inEn(() => API.toApiError(409, { success: false, error: { code: 'PAYER_FROM_BANK', message: english } }).message);
  assert.equal(fromBankEn, ENJ.err_PAYER_FROM_BANK, 'inglês pelo código');
  assert.ok(fromBankEn !== fromBank.message && !fromBankEn.includes(english));

  const inactive = API.toApiError(400, { success: false, error: { code: 'PAYER_PERSON_INACTIVE', message: english, params: { name: 'Carla Teste' } } });
  assert.ok(inactive.message.includes('Carla Teste') && !inactive.message.includes('{name}'), `o nome vem de params: ${inactive.message}`);
  assert.ok(inEn(() => API.toApiError(400, { success: false, error: { code: 'PAYER_PERSON_INACTIVE', message: english, params: { name: 'Carla Teste' } } }).message).includes('Carla Teste'));

  // Todo código de "Quem pagou" do catálogo do backend tem texto próprio, em pt e em en
  const codes = (JSON.parse(readFileSync(new URL('./backend-error-codes.json', import.meta.url), 'utf8')) as Array<{ code: string }>)
    .map((c) => c.code).filter((c) => /^(RECURRING_)?PAYER_/.test(c));
  assert.equal(codes.length, 19, codes.join(','));
  for (const code of codes) {
    const key = `err_${code}`;
    assert.ok(ERR.ERROR_TEXTS_PT[key] && PTJ[key] === ERR.ERROR_TEXTS_PT[key] && ENJ[key] && ENJ[key] !== PTJ[key], `${key} em pt e en`);
    assert.equal(API.toApiError(400, { success: false, error: { code, message: english } }).specific, true, code);
  }

  // A regex sobre a frase do servidor saiu: payerExpense.ts não lê serverMessage nem exporta payerErrorText
  assert.equal(P.payerErrorText, undefined, 'payerErrorText não existe mais');
  assert.doesNotMatch(read('utils/payerExpense.ts'), /serverMessage|PAYER_ERRORS|pplPayErr/);
  for (const k of ['pplPayErrFromBank', 'pplPayErrCard', 'pplPayErrSettlement', 'pplPayErrSplit', 'pplPayErrInstallment', 'pplPayErrRefund', 'pplPayErrInvoice', 'pplPayErrBackToCard']) {
    assert.equal(PT_TEXTS.PEOPLE_TEXTS_PT[k], undefined, `${k} virou texto do código (movido, não duplicado)`);
    assert.equal(PTJ[k], undefined, `${k} saiu do pt-BR.json`);
    assert.equal(ENJ[k], undefined, `${k} saiu do en-US.json`);
  }
  assert.ok(PTJ.pplPayFromBankHint && ENJ.pplPayFromBankHint, 'o aviso que esconde "Quem pagou" continua');
});

check('QP-x a tela mostra a recusa pelo código na prévia e no salvar, e explica por que a troca não aparece', () => {
  const m = read('components/TransactionModal.tsx');
  assert.doesNotMatch(m, /payerErrorText/);
  assert.match(m, /message: getErrorMessage\(err, peopleTx\('pplPayPreviewFailed'\)\)/);
  // P49 ticket 04: getErrorMessage devolve a message (o texto do código); código desconhecido, a frase do formulário
  assert.match(m, /showError\(getErrorMessage\(err, st\('statementSaveFailed'\)\)\)/, 'o salvar mostra o texto do código pela getErrorMessage');
  assert.match(m, /pplPayFromBankHint/);
});
