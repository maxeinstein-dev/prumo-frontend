import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P44 L7 (specs/planos/P44-despesa-paga-por-outra-pessoa.md, decisão 5): "Quem paga" na recorrência, a baixa da
// ocorrência pendente com pagador (a pessoa pagou: entra a parte dele; eu paguei: a conta e o total, 50% "ela me deve")
// e a linha "pagou por você" na tela da pessoa. Lógica pura em utils/payerSettle.ts e utils/payerExpense.ts; a tela de
// verdade roda em tests/dialog-sim/entry-forms-scenarios.mjs (P44-L7-*). Nomes e valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/payerSettle.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(frontSrc('utils/payerExpense.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PL: any = await import(pathToFileURL(frontSrc('utils/people.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const PT_TEXTS: any = await import(pathToFileURL(frontSrc('utils/peopleTexts.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const D: any = await import(pathToFileURL(frontSrc('demo/demoData.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PTJ = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const ENJ = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;

console.log('\n[P44 L7] Recorrência com pagador, baixa e tela da pessoa');

// ---- a baixa ------------------------------------------------------------------------------------------------------

check('PS-a o valor sugerido: a pessoa pagou = o previsto (a parte dele); eu paguei = o dobro (o total da conta)', () => {
  assert.equal(S.suggestedTotalCents(4420), 8840);
  assert.equal(S.suggestedAmountText('person', 44.2), '44,20');
  assert.equal(S.suggestedAmountText('me', 44.2), '88,40');
  assert.equal(S.suggestedAmountText('person', 1234.5), '1.234,50');
});

check('PS-b trocar de "quem pagou" refaz a sugestão (a parte e o total não são o mesmo número) e guarda a conta', () => {
  const first = S.initialSettleDraft(44.2);
  assert.deepEqual(first, { choice: 'person', amountText: '44,20', accountId: '' });
  const typed = { ...first, amountText: '50,00' };
  const me = S.changeChoice(typed, 'me', 44.2);
  assert.equal(me.choice, 'me');
  assert.equal(me.amountText, '88,40', 'a sugestão volta; o valor digitado era a parte, não o total');
  const withAccount = { ...me, accountId: 'acc-1' };
  assert.equal(S.changeChoice(withAccount, 'person', 44.2).accountId, 'acc-1');
  assert.equal(S.changeChoice(withAccount, 'person', 44.2).amountText, '44,20');
});

check('PS-c o corpo de settle-payer: a pessoa não manda conta; eu mando a conta; sem theyOweMePercent (o padrão do servidor é 50)', () => {
  assert.deepEqual(S.settleBody({ choice: 'person', amountText: '44,20', accountId: 'acc-1' }), { ok: true, body: { payer: 'person', amount: 44.2 } });
  assert.deepEqual(S.settleBody({ choice: 'me', amountText: '88,40', accountId: 'acc-1' }), { ok: true, body: { payer: 'me', amount: 88.4, accountId: 'acc-1' } });
});

check('PS-d valor vazio, zero ou lido errado é recusado; "eu paguei" sem conta também', () => {
  assert.deepEqual(S.settleBody({ choice: 'person', amountText: '', accountId: '' }), { ok: false, error: 'amount' });
  assert.deepEqual(S.settleBody({ choice: 'person', amountText: '0,00', accountId: '' }), { ok: false, error: 'amount' });
  assert.deepEqual(S.settleBody({ choice: 'person', amountText: 'abc', accountId: '' }), { ok: false, error: 'amount' });
  assert.deepEqual(S.settleBody({ choice: 'me', amountText: '88,40', accountId: '' }), { ok: false, error: 'account' });
});

check('PS-e a frase da baixa diz o que acontece nas duas escolhas', () => {
  assert.equal(
    S.settleSummary({ choice: 'person', name: 'Ana Teste', amountCents: 4420, accountName: '' }),
    'Ana Teste pagou. Entra a sua parte, R$ 44,20, e você deve R$ 44,20 a Ana Teste. Nenhuma conta muda.',
  );
  assert.equal(
    S.settleSummary({ choice: 'me', name: 'Ana Teste', amountCents: 8840, accountName: 'Conta Teste' }),
    'Você paga R$ 88,40 pela conta Conta Teste. Ana Teste fica devendo R$ 44,20 a você (50%).',
  );
  assert.equal(S.settleSummary({ choice: 'me', name: 'Ana Teste', amountCents: 8841, accountName: 'Conta Teste' }).includes('R$ 44,21'), true, 'centavo ímpar arredonda para cima, como o servidor');
});

check('PS-f só a despesa pendente com pagador vai para a baixa; a paga ou sem pagador segue o fluxo de sempre', () => {
  assert.equal(S.isPayerPending({ paid: false, paidByPersonId: 'p-ana' }), true);
  assert.equal(S.isPayerPending({ paid: true, paidByPersonId: 'p-ana' }), false);
  assert.equal(S.isPayerPending({ paid: false }), false);
  assert.equal(S.isPayerPending({ paid: false, paidByPersonId: null }), false);
  assert.equal(S.isPayerPending(null), false);
});

check('PS-g a baixa aparece onde o app mostra pendência: o confirmar do app abre a baixa; a lista "a confirmar" diz o pagador', () => {
  const hook = read('hooks/useConfirmReceipt.tsx');
  assert.match(hook, /isPayerPending\(pending\)/, 'o confirmar escolhe a baixa quando há pagador');
  assert.match(hook, /<SettlePayerDialog/);
  const panel = read('components/transactions/DueToConfirmPanel.tsx');
  assert.match(panel, /paidByPersonId: t\.paidByPerson\?\.id/, 'a lista lê o pagador da linha');
  assert.match(panel, /pplBaixaToConfirm/, 'e diz "a confirmar: quem pagou?"');
});

check('PS-h a rota da baixa tem gancho (POST settle-payer) e invalida lançamentos, contas e pessoas', () => {
  const hook = read('hooks/api/usePeople.ts');
  assert.match(hook, /export function useSettlePayer\(/);
  assert.match(hook, /apiClient\.post<[^>]*>\(`\/transactions\/\$\{transactionId\}\/settle-payer`/);
  assert.match(hook, /invalidatePeopleData\(queryClient, \{ money: true \}\)/);
  assert.match(hook, /\['recurring-transactions'\]/, 'a baixa lê as recorrências de novo (a próxima ocorrência)');
});

// ---- a recorrência ---------------------------------------------------------------------------------------------------

check('PS-i a recorrência lê e manda o pagador padrão (criar manda; editar manda, e null limpa)', () => {
  const ctx = read('context/TransactionsContext.tsx');
  assert.match(ctx, /paidByPersonId: r\.paidByPerson\?\.id/);
  assert.match(ctx, /paidByPersonName: r\.paidByPerson\?\.name/);
  assert.match(ctx, /\.\.\.\(recurring\.paidByPersonId && \{ paidByPersonId: recurring\.paidByPersonId \}\)/);
  assert.match(ctx, /if \(recurring\.paidByPersonId !== undefined\) updateData\.paidByPersonId = recurring\.paidByPersonId/);
  const types = read('types/index.ts');
  assert.match(types, /paidByPersonId\?: string \| null/);
});

check('PS-j o rótulo da lista de recorrências: "Paga por X (padrão)"; sem pagador, nada', () => {
  assert.equal(P.recurringPayerLabel({ paidByPersonName: 'Ana Teste' }), 'Paga por Ana Teste (padrão)');
  assert.equal(P.recurringPayerLabel({}), null);
  assert.equal(P.recurringPayerLabel({ paidByPersonName: '' }), null);
});

check('PS-k a página de recorrências e o formulário completo oferecem "Quem paga" e escondem a divisão padrão', () => {
  const page = read('pages/RecurringTransactions.tsx');
  assert.match(page, /<PayerPills/);
  assert.match(page, /recurringPayerLabel\(recurring\)/);
  assert.match(page, /paidByPersonId: expensePayer/);
  assert.match(page, /!payerId && \(/, 'com pagador a divisão padrão (P19) some');
  assert.match(read('components/TransactionModal.tsx'), /label=\{isRecurring \? peopleTx\('pplPayWhoPays'\) : undefined\}/);
});

// ---- a tela da pessoa ---------------------------------------------------------------------------------------------------

check('PS-l o razão da pessoa diz "Pagou por você" na linha de despesa paga por ela e leva ao lançamento', () => {
  assert.equal(PL.ledgerKindLabel({ kind: 'share', direction: 'I_OWE_THEM', source: 'payer' }), 'Pagou por você');
  assert.equal(PL.ledgerKindLabel({ kind: 'share', direction: 'I_OWE_THEM', source: 'manual' }), 'Sua parte', 'as outras linhas não mudam');
  assert.equal(PL.ledgerKindLabel({ kind: 'share', direction: 'THEY_OWE_ME' }), 'Parte dela');
  assert.equal(
    P.payerLedgerLink({ source: 'payer', transactionId: 't-1', date: '2026-12-01' }),
    '/app/transactions?startDate=2026-12-01&endDate=2026-12-01',
  );
  assert.equal(P.payerLedgerLink({ source: 'manual', transactionId: 't-1', date: '2026-12-01' }), null);
  assert.equal(P.payerLedgerLink({ source: 'payer', transactionId: null, date: '2026-12-01' }), null);
  const detail = read('components/people/PersonDetail.tsx');
  assert.match(detail, /payerLedgerLink\(entry\)/);
  assert.match(detail, /pplPayLedgerOpen/);
});

// ---- textos -------------------------------------------------------------------------------------------------------------

const KEYS = [
  'pplBaixaTitle', 'pplBaixaExpected', 'pplBaixaWho', 'pplBaixaPersonPaid', 'pplBaixaIPaid', 'pplBaixaPartLabel', 'pplBaixaTotalLabel',
  'pplBaixaAccount', 'pplBaixaChooseAccount', 'pplBaixaSumPerson', 'pplBaixaSumMe', 'pplBaixaAmountInvalid', 'pplBaixaConfirm',
  'pplBaixaConfirming', 'pplBaixaCancel', 'pplBaixaDone', 'pplBaixaFail', 'pplBaixaToConfirm', 'pplPayLedger', 'pplPayLedgerOpen', 'pplPayWhoPays',
  'pplPayRecurringHint', 'pplPayRefAccount', 'pplPayRowDefault',
];

check('PS-m todo texto novo está em português, no pt-BR.json e em inglês (t116)', () => {
  for (const key of KEYS) {
    assert.ok(PT_TEXTS.PEOPLE_TEXTS_PT[key], `${key} falta em peopleTexts.ts`);
    assert.ok(PTJ[key], `${key} falta em pt-BR.json`);
    assert.ok(ENJ[key], `${key} falta em en-US.json`);
    assert.notEqual(ENJ[key], PTJ[key], `${key} está igual ao português em inglês`);
    assert.equal(PTJ[key], PT_TEXTS.PEOPLE_TEXTS_PT[key], `${key} difere entre peopleTexts.ts e pt-BR.json`);
  }
});

// ---- demo ---------------------------------------------------------------------------------------------------------------

check('PS-n o demo tem uma recorrência com pagador padrão e a ocorrência pendente dela (a confirmar), sem conta', () => {
  const world = D.buildWorld(new Date('2026-12-14T12:00:00Z'));
  const pending = world.transactions.filter((t: { paid: boolean; paidByPerson?: unknown }) => !t.paid && t.paidByPerson);
  assert.ok(pending.length >= 1, 'falta a ocorrência pendente com pagador no demo');
  for (const t of pending) {
    assert.equal(t.accountId, undefined);
    assert.ok(t.recurringTransactionId, 'é ocorrência de uma recorrência');
  }
  const route = A.DEMO_ROUTES.find((r: { pattern: string }) => r.pattern === '/recurring-transactions');
  const list = route.answer(world, {}, [], 'pt-BR').body.data;
  const rec = list.find((r: { id: string }) => r.id === pending[0].recurringTransactionId);
  assert.ok(rec, 'a recorrência da ocorrência está na lista');
  assert.ok(rec.paidByPerson && rec.paidByPerson.name, 'e tem o pagador padrão');
  assert.ok(rec.accountId, 'a conta de referência segue obrigatória');
  const tx = A.DEMO_ROUTES.find((r: { pattern: string }) => r.pattern === '/transactions');
  const listed = tx.answer(world, { paid: 'false' }, [], 'pt-BR').body.data;
  assert.ok(listed.some((t: { id: string }) => t.id === pending[0].id), 'o pedido de pendentes devolve a ocorrência');
});

check('PS-o a ocorrência pendente com pagador não vira saída da conta no fluxo do demo', () => {
  const world = D.buildWorld(new Date('2026-12-14T12:00:00Z'));
  const route = A.DEMO_ROUTES.find((r: { pattern: string }) => r.pattern === '/dashboard/cash-flow');
  const days = route.answer(world, { days: '60' }, [], 'pt-BR').body.data.days as Array<{ events: Array<{ description: string }> }>;
  const events = days.flatMap((d) => d.events);
  const pending = world.transactions.find((t: { paid: boolean; paidByPerson?: unknown }) => !t.paid && t.paidByPerson);
  assert.equal(events.filter((e) => e.description === pending.description).length, 0);
});
