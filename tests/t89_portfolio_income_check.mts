import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L11 (specs/investimentos-carteira-fase2.md, section 2): income checked against Open Finance. Pure presentation of
// GET /open-finance/investments/income and of the answer of POST .../income/launch. Invented values only.
// INCOME_CHECK_MODULE points to a changed copy (bite-checks).
const modPath = process.env.INCOME_CHECK_MODULE || frontSrc('utils/portfolioIncomeCheck.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L11] utils/portfolioIncomeCheck.ts');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const missingA = { transactionId: 'tx-a', positionId: 'p-fii', label: 'TEST11', date: '2026-11-13', amountCents: 368 };
const missingB = { transactionId: 'tx-b', positionId: 'p-lca', label: 'LCA Banco Verde', date: '2026-11-10', amountCents: 352 };
const unseen = { movementId: 'mv-1', positionId: 'p-mock', label: 'MOCK11', date: '2026-10-20', amountCents: 468 };
const unknown = { transactionId: 'tx-u', date: '2026-11-02', amountCents: 150, description: 'RENDIMENTOS DE CLIENTES ZZZZ11 S/ 3' };
const account = (over: Record<string, unknown> = {}) => ({
  prumoAccountId: 'acc-1', accountName: 'Corretora Exemplo', blocked: null, missing: [missingA, missingB], unseen: [unseen], unrecognized: [unknown], ...over,
});
const data = (accounts: unknown[]) => ({ windowDays: 90, accounts });

check('the check of the accounts in scope only, and nothing to show without a linked account', () => {
  const two = data([account(), account({ prumoAccountId: 'acc-2', missing: [{ ...missingA, transactionId: 'tx-z' }], unseen: [], unrecognized: [] })]);
  assert.deepEqual(C.incomeCheckScope(two, ['acc-1']).missing.map((m: { transactionId: string }) => m.transactionId), ['tx-a', 'tx-b']);
  assert.equal(C.incomeCheckScope(two, ['acc-1', 'acc-2']).missing.length, 3);
  assert.equal(C.incomeCheckScope(data([]), ['acc-1']), null);
  assert.equal(C.incomeCheckScope(undefined, ['acc-1']), null);
});

check('the strip: the count of paid and not launched, with "Conferir"; it replaces the 45-day notice', () => {
  const scope = C.incomeCheckScope(data([account()]), ['acc-1']);
  assert.deepEqual(C.incomeStrip(scope, 'TEST11 sem provento lançado desde 01/10/2026. Confira na corretora.'), {
    text: '2 proventos pagos e não lançados',
    canCheck: true,
  });
  const one = C.incomeCheckScope(data([account({ missing: [missingA] })]), ['acc-1']);
  assert.equal(C.incomeStrip(one, null).text, '1 provento pago e não lançado');
});

check('the strip without anything missing: launched and not seen, or unrecognized, still open the sheet', () => {
  const scope = C.incomeCheckScope(data([account({ missing: [] })]), ['acc-1']);
  assert.deepEqual(C.incomeStrip(scope, null), { text: '1 provento lançado e não visto no banco', canCheck: true });
  const onlyUnknown = C.incomeCheckScope(data([account({ missing: [], unseen: [] })]), ['acc-1']);
  assert.deepEqual(C.incomeStrip(onlyUnknown, null), { text: '1 provento do banco não reconhecido', canCheck: true });
});

check('all in order: the 45-day notice only when Pluggy could not check (out, blocked or not linked)', () => {
  const clean = C.incomeCheckScope(data([account({ missing: [], unseen: [], unrecognized: [] })]), ['acc-1']);
  assert.equal(C.incomeStrip(clean, 'TEST11 sem provento…'), null);
  assert.deepEqual(C.incomeStrip(null, 'TEST11 sem provento…'), { text: 'TEST11 sem provento…', canCheck: false });
  const blocked = C.incomeCheckScope(data([{ prumoAccountId: 'acc-1', accountName: 'Corretora Exemplo', blocked: 'A autorização deste banco venceu: reconecte no Meu Pluggy.' }]), ['acc-1']);
  assert.deepEqual(C.incomeStrip(blocked, 'TEST11 sem provento…'), { text: 'TEST11 sem provento…', canCheck: false });
  assert.deepEqual(blocked.blocked, ['A autorização deste banco venceu: reconecte no Meu Pluggy.']);
  assert.equal(C.incomeStrip(null, null), null);
});

check('the rows of the sheet: who paid, when and how much, as in the mock', () => {
  const scope = C.incomeCheckScope(data([account()]), ['acc-1']);
  const rows = C.incomeSheetRows(scope, money);
  assert.deepEqual(rows.missing, [
    { id: 'tx-a', title: 'TEST11', detail: 'pago em 13/11/2026 · visto no banco', amount: 'R$ 3,68' },
    { id: 'tx-b', title: 'LCA Banco Verde', detail: 'pago em 10/11/2026 · visto no banco', amount: 'R$ 3,52' },
  ]);
  assert.deepEqual(rows.unseen, [{ id: 'mv-1', title: 'MOCK11', detail: 'lançado em 20/10/2026 · pode estar em dobro', amount: 'R$ 4,68' }]);
  assert.deepEqual(rows.unrecognized, [{ id: 'tx-u', title: 'RENDIMENTOS DE CLIENTES ZZZZ11 S/ 3', detail: 'pago em 02/11/2026 · não casa com nenhum ativo', amount: 'R$ 1,50' }]);
});

check('Lançar todos: the confirmation list with fund, date, value and the total', () => {
  const scope = C.incomeCheckScope(data([account()]), ['acc-1']);
  assert.deepEqual(C.launchAllConfirmation(scope, money), {
    ids: ['tx-a', 'tx-b'],
    lines: [
      { id: 'tx-a', title: 'TEST11', date: '13/11/2026', amount: 'R$ 3,68' },
      { id: 'tx-b', title: 'LCA Banco Verde', date: '10/11/2026', amount: 'R$ 3,52' },
    ],
    total: 'R$ 7,20',
    title: 'Lançar 2 proventos?',
  });
});

check('the answer of the launch: what was launched, and each item taken out with the reason', () => {
  const scope = C.incomeCheckScope(data([account()]), ['acc-1']);
  assert.deepEqual(C.launchOutcome({ launched: [missingA], skipped: [] }, scope), { tone: 'success', text: 'Provento lançado.' });
  assert.deepEqual(C.launchOutcome({ launched: [missingA, missingB], skipped: [] }, scope), { tone: 'success', text: '2 proventos lançados.' });
  assert.deepEqual(C.launchOutcome({ launched: [missingB], skipped: [{ transactionId: 'tx-a', reason: 'changed' }] }, scope), {
    tone: 'warning',
    text: '1 provento lançado. TEST11 (13/11/2026) saiu da lista: já foi lançado por outro caminho.',
  });
  assert.deepEqual(C.launchOutcome({ launched: [], skipped: [{ transactionId: 'tx-a', reason: 'already' }, { transactionId: 'tx-b', reason: 'closed' }] }, scope), {
    tone: 'warning',
    text: 'TEST11 (13/11/2026) saiu da lista: já estava lançado. LCA Banco Verde (10/11/2026) saiu da lista: a posição foi encerrada.',
  });
});
