import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P37 L2: undo a settlement with its entry, and the notices after editing the amount of a split purchase.
// Pure part: what the undo confirmation offers by origin of the entry, the DELETE path, and the notices the server
// answer of the edit turns into. SETTLEMENT_SCREENS_MODULE points at a mutated copy. Invented data only.
const modPath = process.env.SETTLEMENT_SCREENS_MODULE || frontSrc('utils/settlementScreens.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M: any = await import(pathToFileURL(modPath).href);

console.log('\n[settlement undo and split edit] P37 L2');

check('SU-a an entry the settlement created: the option is offered and comes ticked, with no warning', () => {
  assert.deepEqual(M.undoChoice('settlement'), { offered: true, checkedByDefault: true, warnsWhenChecked: false });
});

check('SU-b an entry that came from the bank: offered, unticked, and ticking it warns about the next import', () => {
  assert.deepEqual(M.undoChoice('bank'), { offered: true, checkedByDefault: false, warnsWhenChecked: true });
});

check('SU-c no entry, or a server that does not tell: the option is not offered (as before)', () => {
  assert.deepEqual(M.undoChoice(null), { offered: false, checkedByDefault: false, warnsWhenChecked: false });
  assert.deepEqual(M.undoChoice(undefined), { offered: false, checkedByDefault: false, warnsWhenChecked: false });
});

check('SU-d the DELETE path carries deleteTransaction only when the option is ticked', () => {
  assert.equal(M.settlementDeletePath('st-1', 'h1', false), '/settlements/st-1');
  assert.equal(M.settlementDeletePath('st-1', 'h1', true), '/settlements/st-1?householdId=h1&deleteTransaction=true');
  assert.equal(M.settlementDeletePath('st-1', undefined, true), '/settlements/st-1?deleteTransaction=true');
});

const money = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const names: Record<string, string> = { 'p-ana': 'Ana', 'p-caio': 'Caio' };
const nameOf = (id: string) => names[id];

check('SE-a recalculated with one person: "A parte de Ana passou para R$ 70,00"', () => {
  const n = M.splitEditNotices({ sharesRecalculated: { amount: 140, myPart: 70, shares: [{ personId: 'p-ana', amount: 70 }] } }, nameOf, money);
  assert.equal(n.recalculated, 'A parte de Ana passou para R$ 70,00.');
  assert.equal(n.outOfSync, null);
});

check('SE-b recalculated with two people lists each one; an unknown person is not left blank', () => {
  const n = M.splitEditNotices({ sharesRecalculated: { amount: 100, myPart: 50, shares: [{ personId: 'p-ana', amount: 30 }, { personId: 'p-zzz', amount: 20 }] } }, nameOf, money);
  assert.equal(n.recalculated, 'As partes foram recalculadas: Ana R$ 30,00, outra pessoa R$ 20,00.');
});

check('SE-c out of sync: says the amounts of the others and asks to adjust', () => {
  const n = M.splitEditNotices({ sharesOutOfSync: { amount: 140, theirTotal: 45, myPart: 95 } }, nameOf, money);
  assert.equal(n.recalculated, null);
  assert.match(n.outOfSync, /R\$ 45,00/);
  assert.match(n.outOfSync, /R\$ 95,00/);
  assert.match(n.outOfSync, /não acompanhou/);
});

check('SE-d both (a mixed split) give both notices; neither, or a null answer, gives none', () => {
  const both = M.splitEditNotices({ sharesRecalculated: { amount: 100, myPart: 50, shares: [{ personId: 'p-ana', amount: 50 }] }, sharesOutOfSync: { amount: 100, theirTotal: 50, myPart: 50 } }, nameOf, money);
  assert.ok(both.recalculated && both.outOfSync);
  assert.deepEqual(M.splitEditNotices({}, nameOf, money), { recalculated: null, outOfSync: null });
  assert.deepEqual(M.splitEditNotices(undefined, nameOf, money), { recalculated: null, outOfSync: null });
});
