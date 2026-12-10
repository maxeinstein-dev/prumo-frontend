import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P38 L3 (frontend): the statement import checks. Lines repeated in the file come unchecked until the user confirms them,
// the balance of the file against the account's, the CSV column mapping (and its memory for the next file with the same
// header) and the confirm that has nothing to import. Invented values only.
const load = async (env: string | undefined, rel: string) => import(pathToFileURL(env || frontSrc(rel)).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const SC: Any = await load(process.env.STATEMENT_CHECKS_MODULE, 'utils/statementChecks.ts');
const SQ: Any = await load(process.env.STATEMENT_QUEUE_MODULE, 'utils/statementQueue.ts');

console.log('\n[P38 L3] utils/statementChecks.ts');

const row = (index: number, o: Record<string, Any> = {}): Any => ({
  index, date: '2026-11-05', description: `Item ${index}`, amount: 10 + index, type: 'EXPENSE', duplicate: false, repeatedInFile: false, ...o,
});
// two equal rides (repeated in the file), one other purchase, one line already on the account
const PREVIEW = { rows: [row(0, { description: 'Ride app', amount: 45.9, repeatedInFile: true }), row(1), row(2, { description: 'Ride app', amount: 45.9, repeatedInFile: true }), row(3, { duplicate: true })] };

check('lines repeated in the file are not imported until the user confirms each one', () => {
  assert.deepEqual(SC.statementImportRows(PREVIEW, new Set()).map((r: Any) => r.description), ['Item 1', 'Item 3']);
  assert.equal(SC.statementImportCount(PREVIEW, new Set()), 1, 'only the purchase that appears once');
  assert.equal(SC.statementImportCount(PREVIEW, new Set([0])), 2);
  assert.equal(SC.statementImportCount(PREVIEW, new Set([0, 2])), 3, 'the bank sent two equal purchases for real: both can be confirmed');
});

check('the rows sent: what is already on the account always goes (the server counts it), a repeated line only when confirmed', () => {
  assert.deepEqual(SC.statementImportRows(PREVIEW, new Set([2])).map((r: Any) => r.description), ['Item 1', 'Ride app', 'Item 3']);
  assert.deepEqual(Object.keys(SC.statementImportRows(PREVIEW, new Set([0]))[0]).sort(), ['amount', 'date', 'description', 'type'], 'only the four fields the server takes');
});

check('a repeated line that is already on the account is a duplicate, not something to confirm', () => {
  const p = { rows: [row(0, { duplicate: true, repeatedInFile: true }), row(1, { repeatedInFile: true, description: 'Item 0', amount: 10 })] };
  assert.deepEqual(SC.statementRepeatedRows(p).map((r: Any) => r.index), [1]);
  assert.equal(SC.statementRepeatedPending(p, new Set()), 1);
  assert.equal(SC.statementRepeatedPending(p, new Set([1])), 0);
});

check('the confirm has nothing to import when no line is new, or only unconfirmed repeated lines are (all "data inválida" included)', () => {
  assert.equal(SC.statementImportCount({ rows: [] }, new Set()), 0, 'every line skipped: no rows at all');
  assert.equal(SC.statementImportCount({ rows: [row(0, { duplicate: true })] }, new Set()), 0);
  assert.equal(SC.statementImportCount({ rows: [row(0, { repeatedInFile: true }), row(1, { repeatedInFile: true, description: 'Item 0', amount: 10 })] }, new Set()), 0);
  assert.equal(SC.statementCanConfirm({ rows: [] }, new Set(), false), false);
  assert.equal(SC.statementCanConfirm(PREVIEW, new Set(), false), true);
  assert.equal(SC.statementCanConfirm(PREVIEW, new Set(), true), false, 'not while a confirm is running');
  assert.equal(SC.statementCanConfirm({ rows: [row(0, { repeatedInFile: true }), row(1, { repeatedInFile: true, description: 'Item 0', amount: 10 })] }, new Set(), false), false);
});

check('the default of the queue: a file with repeated lines stops for the user, one with a pending mapping too', () => {
  assert.deepEqual(SQ.planStatementDefaultApply({ rows: [row(1)] }).ok, true);
  const repeated = SQ.planStatementDefaultApply(PREVIEW);
  assert.equal(repeated.ok, false);
  assert.equal(repeated.code, 'repeated');
  assert.match(repeated.reason, /2/, 'says how many lines are waiting');
  const mapping = SQ.planStatementDefaultApply({ rows: [], needsMapping: { headers: ['Valor', 'Histórico', 'Dia'], suggested: { date: null, description: 1, amount: 0 } } });
  assert.equal(mapping.ok, false);
  assert.equal(mapping.code, 'needs-mapping');
});

check('statementConfirmRows keeps sending the whole file when nothing is repeated, and leaves out only unconfirmed repeats', () => {
  assert.equal(SQ.statementConfirmRows({ rows: [row(1), row(2, { duplicate: true })] }).length, 2);
  assert.equal(SQ.statementConfirmRows(PREVIEW).length, 2);
});

// ---- balance ---------------------------------------------------------------------------------------------------------

const money = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const day = (d: string) => d.split('-').reverse().join('/');

check('balance warning: both values and the difference when they differ; nothing when they match or the file had no balance', () => {
  const warn = SC.statementBalanceWarning({ fileBalance: 75, asOf: '2026-11-30', appBalance: 70, difference: -5, matches: false }, money, day);
  assert.match(warn, /30\/11\/2026/);
  assert.match(warn, /R\$ 75,00/);
  assert.match(warn, /R\$ 70,00/);
  assert.match(warn, /R\$ -5,00|-R\$ 5,00|5,00/);
  assert.match(warn, /meses anteriores/, 'says the difference may come from months not imported yet');
  assert.equal(SC.statementBalanceWarning({ fileBalance: 70, asOf: '2026-11-30', appBalance: 70, difference: 0, matches: true }, money, day), null);
  assert.equal(SC.statementBalanceWarning(null, money, day), null);
  assert.equal(SC.statementBalanceWarning(undefined, money, day), null);
});

// ---- CSV mapping -----------------------------------------------------------------------------------------------------

const memory = (): Any => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
};

check('the saved mapping is found by the header (case, accents and spaces do not matter) and not by another header', () => {
  const store = memory();
  const headers = ['Valor', 'Histórico', 'Dia'];
  assert.equal(SC.loadCsvMapping(store, headers), null);
  SC.saveCsvMapping(store, headers, { date: 2, description: 1, amount: 0 });
  assert.deepEqual(SC.loadCsvMapping(store, headers), { date: 2, description: 1, amount: 0 });
  assert.deepEqual(SC.loadCsvMapping(store, [' valor ', 'HISTORICO', 'dia']), { date: 2, description: 1, amount: 0 });
  assert.equal(SC.loadCsvMapping(store, ['Valor', 'Histórico', 'Quando']), null);
  assert.equal(SC.loadCsvMapping(store, ['Valor', 'Histórico']), null, 'another number of columns is another header');
});

check('a saved mapping that does not fit the header, or a broken storage, is ignored instead of breaking the import', () => {
  const store = memory();
  store.setItem('prumo.csvMappings.v1', '{not json');
  assert.equal(SC.loadCsvMapping(store, ['a', 'b', 'c']), null);
  SC.saveCsvMapping(store, ['a', 'b', 'c'], { date: 0, description: 1, amount: 2 });
  assert.deepEqual(SC.loadCsvMapping(store, ['a', 'b', 'c']), { date: 0, description: 1, amount: 2 });
  assert.doesNotThrow(() => SC.saveCsvMapping({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } }, ['a'], { date: 0, description: 0, amount: 0 }));
  assert.equal(SC.loadCsvMapping(null, ['a', 'b', 'c']), null);
});

check('a mapping is valid only with three different columns of the header', () => {
  assert.equal(SC.isValidCsvMapping({ date: 2, description: 1, amount: 0 }, 3), true);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 0, amount: 1 }, 3), false);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: 3 }, 3), false);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: null }, 3), false);
});

check('a mapping with a debit column: valid only with four different columns, and it is remembered with the debit', () => {
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: 2, debit: 3 }, 4), true);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: 2, debit: 2 }, 4), false);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: 2, debit: 4 }, 4), false);
  assert.equal(SC.isValidCsvMapping({ date: 0, description: 1, amount: 2, debit: null }, 4), true, 'no debit column is the usual case');
  const store = memory();
  const headers = ['Data', 'Histórico', 'Crédito', 'Débito'];
  SC.saveCsvMapping(store, headers, { date: 0, description: 1, amount: 2, debit: 3 });
  assert.deepEqual(SC.loadCsvMapping(store, headers), { date: 0, description: 1, amount: 2, debit: 3 });
});
