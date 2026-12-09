import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fsSync from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P34 L3: the notice of an entry linked to a recurrence ("ligado a Aluguel (recorrente)", with "Desfazer"), the actions on
// ONE occurrence ("Já paguei", "Pular este mês"), the history of the skips and the frequency the edit form opens with.
// src/utils/recurrenceOccurrence.ts is pure; RECURRENCE_OCCURRENCE_MODULE points at a mutated copy for the bite-checks.
// Invented data only.
const modPath = process.env.RECURRENCE_OCCURRENCE_MODULE || frontSrc('utils/recurrenceOccurrence.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[recurrence occurrence] utils/recurrenceOccurrence.ts');

check('linkedRecurringOf: reads the answer of POST /transactions, null when the entry was not linked or the answer is odd', () => {
  assert.deepEqual(M.linkedRecurringOf({ id: 't1', linkedRecurring: { id: 'r1', description: 'Aluguel', differentAccount: false } }), { id: 'r1', description: 'Aluguel', differentAccount: false });
  assert.equal(M.linkedRecurringOf({ id: 't1', linkedRecurring: null }), null);
  assert.equal(M.linkedRecurringOf({ id: 't1' }), null);
  assert.equal(M.linkedRecurringOf(undefined), null);
  assert.equal(M.linkedRecurringOf({ linkedRecurring: { description: 'Sem id' } }), null);
  assert.equal(M.linkedRecurringOf({ linkedRecurring: { id: 'r1', description: null, differentAccount: true } }).description, 'recorrência');
  assert.equal(M.linkedRecurringOf({ linkedRecurring: { id: 'r1', description: 'Aluguel' } }).differentAccount, false, 'absent means the same account');
});

check('createdNotice: an entry not linked keeps the ordinary text and has no undo', () => {
  const notice = M.createdNotice('Transação criada com sucesso!', null);
  assert.deepEqual(notice, { message: 'Transação criada com sucesso!', undo: null });
});

check('createdNotice: linked says "ligado a <descrição> (recorrente)" and offers Desfazer', () => {
  const notice = M.createdNotice('Transação criada com sucesso!', { id: 'r1', description: 'Aluguel', differentAccount: false });
  assert.equal(notice.message, 'Lançamento criado, ligado a Aluguel (recorrente)');
  assert.equal(notice.undo.label, 'Desfazer');
});

check('createdNotice: charged on another account adds "cobrado em outra conta"', () => {
  const notice = M.createdNotice('Transação criada com sucesso!', { id: 'r1', description: 'Servico Mensal', differentAccount: true });
  assert.equal(notice.message, 'Lançamento criado, ligado a Servico Mensal (recorrente), cobrado em outra conta');
});

check('unlinkRequest: the undo is the unlink route of the recurrence (it refuses the pair and reverts the link), never a bare PATCH', () => {
  assert.deepEqual(M.unlinkRequest('r1', 't1'), { path: '/recurring-transactions/r1/unlink-transaction', body: { transactionId: 't1' } });
  assert.equal(M.UNLINK_BODY, undefined, 'the old PATCH body is gone: it left the occurrence forecast as covered');
});

check('undoSkipRequest: "Desfazer pulo" posts the skipped day to the unskip route', () => {
  assert.deepEqual(M.undoSkipRequest('r1', '2026-12-08'), { path: '/recurring-transactions/r1/unskip', body: { dueDate: '2026-12-08' } });
});

check('latestUndoableSkip: only the latest skip, and only while the recurrence still stands right after it', () => {
  assert.equal(M.latestUndoableSkip(['2026-12-08'], '2027-01-08T00:00:00.000Z', 'MONTHLY', 8), '2026-12-08');
  assert.equal(M.latestUndoableSkip(['2027-01-08', '2026-12-08'], '2027-02-08', 'MONTHLY', 8), '2027-01-08', 'the newest of the history');
  assert.equal(M.latestUndoableSkip(['2026-12-08'], '2027-02-08', 'MONTHLY', 8), null, 'the recurrence already moved on');
  assert.equal(M.latestUndoableSkip([], '2027-01-08', 'MONTHLY', 8), null);
  assert.equal(M.latestUndoableSkip(undefined, '2027-01-08', 'MONTHLY', 8), null);
  assert.equal(M.latestUndoableSkip(['2027-01-31'], '2027-02-28', 'MONTHLY', 31), '2027-01-31', 'a short month clamps the same way the server does');
});

const REC = { isActive: true, nextRunAt: '2026-12-08T00:00:00.000Z', endDate: null };

check('occurrenceActions: only the next occurrence of an active recurrence can be marked paid or skipped', () => {
  assert.deepEqual(M.occurrenceActions(REC, '2026-12-08'), { canMarkPaid: true, canSkip: true });
  assert.deepEqual(M.occurrenceActions(REC, '2027-01-08'), { canMarkPaid: false, canSkip: false }, 'a later month waits its turn');
  assert.deepEqual(M.occurrenceActions({ ...REC, isActive: false }, '2026-12-08'), { canMarkPaid: false, canSkip: false });
  assert.deepEqual(M.occurrenceActions(undefined, '2026-12-08'), { canMarkPaid: false, canSkip: false });
  assert.deepEqual(M.occurrenceActions({ ...REC, endDate: '2026-12-07' }, '2026-12-08'), { canMarkPaid: false, canSkip: false }, 'ended before the occurrence');
  assert.deepEqual(M.occurrenceActions({ ...REC, endDate: '2026-12-08' }, '2026-12-08'), { canMarkPaid: true, canSkip: true }, 'the last day still counts');
});

check('candidateLine: description, day, account and "outra conta" for a charge on another account', () => {
  const money = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
  const own = M.candidateLine({ transactionId: 't1', description: 'Aluguel', amount: 1500, date: '2026-12-08', paid: false, accountName: 'Conta', differentAccount: false }, money);
  assert.equal(own.title, 'Aluguel');
  assert.equal(own.detail, '08/12 · R$ 1500,00 · Conta · pendente');
  const other = M.candidateLine({ transactionId: 't2', description: null, amount: 40, date: '2026-12-09', paid: true, accountName: 'Cartao', differentAccount: true }, money);
  assert.equal(other.title, 'Sem descrição');
  assert.equal(other.detail, '09/12 · R$ 40,00 · Cartao (outra conta) · pago');
});

check('skippedHistoryText: the dates skipped, newest first; nothing when there are none', () => {
  assert.equal(M.skippedHistoryText([]), null);
  assert.equal(M.skippedHistoryText(undefined), null);
  assert.equal(M.skippedHistoryText(['2026-12-08']), 'Pulado em 08/12/2026');
  assert.equal(M.skippedHistoryText(['2027-01-08', '2026-12-08']), 'Pulado em 08/01/2027, 08/12/2026');
});

check('skipConfirmText: says which bill and which day moves on', () => {
  assert.equal(M.skipConfirmText('Servico Mensal', '2026-12-08', '2027-01-08'), 'Pular Servico Mensal de 08/12/2026? Nenhum lançamento é criado e a próxima data passa para 08/01/2027.');
});

check('nextOccurrenceAfter: the day the recurrence moves to when an occurrence is skipped', () => {
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'MONTHLY'), '2027-01-08');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'monthly'), '2027-01-08');
  assert.equal(M.nextOccurrenceAfter('2027-01-31', 'MONTHLY'), '2027-02-28', 'a short month clamps');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'WEEKLY'), '2026-12-15');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'BIWEEKLY'), '2026-12-22');
  assert.equal(M.nextOccurrenceAfter('2026-12-31', 'DAILY'), '2027-01-01');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'YEARLY'), '2027-12-08');
});

check('nextOccurrenceAfter: a monthly one anchored to the 31st returns to the 31st after a short month (like the server), not the 28th', () => {
  assert.equal(M.nextOccurrenceAfter('2027-02-28', 'MONTHLY', 31), '2027-03-31');
  assert.equal(M.nextOccurrenceAfter('2027-01-31', 'MONTHLY', 31), '2027-02-28');
  assert.equal(M.nextOccurrenceAfter('2026-12-30', 'MONTHLY', 31), '2027-01-31', 'the anchor day wins over a day that was clamped');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'MONTHLY', 8), '2027-01-08');
  assert.equal(M.nextOccurrenceAfter('2026-12-08', 'MONTHLY', undefined), '2027-01-08', 'no anchor: the day of the occurrence');
});

check('frequencyFormValue: the edit form opens with the frequency of the recurrence, in the value its options use', () => {
  for (const raw of ['MONTHLY', 'monthly', 'Monthly']) assert.equal(M.frequencyFormValue(raw), 'MONTHLY');
  for (const raw of ['DAILY', 'WEEKLY', 'BIWEEKLY', 'YEARLY']) assert.equal(M.frequencyFormValue(raw.toLowerCase()), raw);
  assert.equal(M.frequencyFormValue(undefined), 'MONTHLY', 'a new recurrence starts monthly');
  assert.equal(M.frequencyFormValue('fortnightly'), 'MONTHLY');
  assert.deepEqual(M.FREQUENCY_OPTION_VALUES, ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'YEARLY']);
});

check('the Recurrences page: the frequency box has options whose values are the ones the form is filled with', () => {
  const page = read('pages/RecurringTransactions.tsx');
  assert.ok(page.includes('FREQUENCY_OPTION_VALUES'), 'the options come from the list that the form values belong to');
  assert.ok(!/\{ value: ['"]monthly['"], label: t\.monthly \}/.test(page), 'no lowercase option left next to an uppercase form value');
  assert.ok(page.includes('frequencyFormValue('), 'the edit reset goes through the helper');
});

check('the Recurrences page has "Desfazer pulo" on the history, through the unskip route', () => {
  const page = read('pages/RecurringTransactions.tsx');
  assert.ok(page.includes('latestUndoableSkip('), 'the button only shows for the skip that can still be undone');
  assert.ok(page.includes('useUndoSkip'), 'it calls the undo hook');
  assert.ok(page.includes("tx('appOccUndoSkip')"), 'the button says what it undoes (the text comes from the appOccUndoSkip key)');
});

check('the screens that create an entry show the linked notice with Desfazer', () => {
  const sheet = read('components/mobile/AddTransactionSheet.tsx');
  const modal = read('components/TransactionModal.tsx');
  for (const [name, src] of [['sheet', sheet], ['full form', modal]] as const) {
    assert.ok(src.includes('createdNotice('), `${name}: the notice is built by createdNotice`);
    assert.ok(src.includes('successWithAction('), `${name}: the notice carries the Desfazer action`);
  }
});


// ---- Início and "Contas a pagar": the screens only draw what the cash flow of the server says (P34 L3, items 2 and 4) ----
const BILLS: any = await import(pathToFileURL(frontSrc('utils/billsChecklist.ts')).href); // eslint-disable-line @typescript-eslint/no-explicit-any
const cfEvent = (over: Record<string, unknown>) => ({ date: '2026-12-08', description: 'Aluguel', amount: -1500, source: 'pending', certainty: 'confirmed', overdue: false, originalDate: null, sourceId: 'x', accountId: 'a', invoiceMonth: null, ...over });

check('the Aluguel typed by hand and the recurrence of the same day come as ONE bill (the server drops the covered occurrence; the screen adds nothing of its own)', () => {
  const bills = BILLS.buildBills([cfEvent({ source: 'pending', sourceId: 't-typed' })], '2026-12-08');
  assert.equal(bills.length, 1);
  assert.equal(BILLS.billsTotalCents(bills), 150000);
});

check('a bill due today is not overdue, one due yesterday is; "today" is the day of the cash flow answer (Sao Paulo), never the device clock', () => {
  const bills = BILLS.buildBills([cfEvent({ sourceId: 'today' }), cfEvent({ date: '2026-12-07', sourceId: 'yesterday' })], '2026-12-08');
  const byId = Object.fromEntries(bills.map((b: { sourceId: string; overdue: boolean }) => [b.sourceId, b.overdue]));
  assert.deepEqual(byId, { today: false, yesterday: true });
  for (const file of ['components/bills/BillsChecklist.tsx', 'components/home/MobileHome.tsx']) {
    const src = read(file);
    assert.ok(/const today = data\?\.period\.from;/.test(src), `${file}: today comes from the period of the answer`);
    assert.ok(!/buildBills\([^)]*(new Date|localDayKey)/.test(src), `${file}: buildBills does not take the device day`);
  }
});

check('no screen projects recurrences by itself: utils/calculations.ts (which does) is not imported by any screen', () => {
  const { readdirSync, statSync } = fsSync;
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = dir + '/' + name;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name) && !full.endsWith('utils/calculations.ts') && /from '[./]+\/(utils\/)?calculations'/.test(readFileSync(full, 'utf8'))) offenders.push(full);
    }
  };
  walk(frontSrc(''));
  assert.deepEqual(offenders, []);
});

