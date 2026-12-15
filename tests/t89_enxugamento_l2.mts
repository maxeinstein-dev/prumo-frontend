import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { check, frontSrc } from './harness.mts';

// P32 L2 (specs/planos/P32-enxugamento.md): "Alocar para Cartão" and "Desalocar" leave the Contas screen (phone and
// desktop share the same sidebar). The modal and what only it uses leave the code; the rest of Contas stays. Invented values only.

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|mts)$/.test(name) ? [path] : [];
  });

/** Names of the buttons, props and help text that left the screen. The extrato still formats old allocation rows
 * ("Desalocar Saldo" in a regex of Transactions.tsx): that is not a button, so the word "Desalocar" is not listed. */
const ALLOCATION_UI = [
  'onAllocate', 'onDeallocate', 'allocateToCard', 't.deallocate', 'Alocar para Cartão',
  'Apenas o dono da conta pode alocar saldo', 'AllocationModal', 'allocationModal',
];

console.log('\n[P32 L2] Alocar e Desalocar saem da tela de Contas');

// ---- o que sai não existe mais ----------------------------------------------------------------------------------

check('AllocationModal.tsx is gone from the source', () => {
  assert.equal(existsSync(frontSrc('components/AllocationModal.tsx')), false);
});

check('no file imports or renders the allocation modal', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => /AllocationModal/.test(read(file)));
  assert.deepEqual(offenders, []);
});

check('AccountSidebar: no allocate or deallocate button, no props for them, no help text about allocation', () => {
  const sidebar = read('components/accounts/AccountSidebar.tsx');
  for (const gone of ['onAllocate', 'onDeallocate', 'allocateToCard', 't.deallocate', 'Apenas o dono da conta pode alocar saldo', 'ArrowRightLeft']) {
    assert.ok(!sidebar.includes(gone), `AccountSidebar.tsx still has ${gone}`);
  }
});

check('Accounts.tsx: no allocation state, no modal render and no props for the removed buttons', () => {
  const page = read('pages/Accounts.tsx');
  for (const gone of ['AllocationModal', 'allocationModal', 'setAllocationModal', 'onAllocate', 'onDeallocate', 'hasCreditCards=']) {
    assert.ok(!page.includes(gone), `Accounts.tsx still has ${gone}`);
  }
});

check('no screen, menu or link of the app shows the removed buttons (only the translation files keep the words)', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => !file.endsWith('I18nContext.tsx') && !file.startsWith('i18n'))
    .filter((file) => ALLOCATION_UI.some((word) => read(file).includes(word)));
  assert.deepEqual(offenders, []);
});

check('the hooks and analytics events that only the modal used are gone', () => {
  const hooks = read('hooks/api/useTransactions.ts');
  assert.ok(!hooks.includes('useCreateAllocation') && !hooks.includes('useCreateDeallocation'), 'the allocation hooks are still in useTransactions.ts');
  assert.ok(!hooks.includes('/transactions/allocations') && !hooks.includes('/transactions/deallocations'), 'the hooks still call the allocation routes');
  const analytics = read('utils/analytics.ts');
  for (const gone of ['ALLOCATION_MODAL_OPENED', 'ALLOCATION_CREATED', 'DEALLOCATION_CREATED', 'logAllocationModalOpened', 'logAllocationCreated', 'logDeallocationCreated']) {
    assert.ok(!analytics.includes(gone), `analytics.ts still has ${gone}`);
  }
});

// ---- o que fica continua na tela ----------------------------------------------------------------------------------

check('AccountSidebar keeps the rest of the card: balance, owner menu (edit, delete, adjust), savings split and the available/allocated figures', () => {
  const sidebar = read('components/accounts/AccountSidebar.tsx');
  for (const kept of ['onEdit', 'onDelete', 'onAdjustBalance', 'AccountActionsMenu', 'AccountSplitPanel', 't.currentBalance', 't.allocatedBalance']) {
    assert.ok(sidebar.includes(kept), `AccountSidebar.tsx lost ${kept}`);
  }
});

// P47 #17: the new-transaction action left Contas (the "+" of every screen does it, since P47 #23)
check('Accounts.tsx keeps the selector, the adjust dialog and the sidebar (the help modal left in P32 L4)', () => {
  const page = read('pages/Accounts.tsx');
  for (const kept of ['AccountSelector', 'AdjustBalanceDialog', 'AccountSidebar']) {
    assert.ok(page.includes(kept), `Accounts.tsx lost ${kept}`);
  }
});

check('the backend allocation routes are not called anywhere else in the front (the backend itself is L2b)', () => {
  const offenders = sourceFiles(frontSrc(''))
    .map((file) => relative(frontSrc(''), file))
    .filter((file) => read(file).includes('transactions/allocations') || read(file).includes('transactions/deallocations'));
  assert.deepEqual(offenders, []);
});

// ---- translation keys that only the removed buttons used -------------------------------------------------------------

const ALLOCATION_KEYS = [
  'allocateBalance', 'deallocateBalance', 'allocateToCard', 'deallocate', 'insufficientAllocatedBalance', 'allocationSuccess',
  'deallocationSuccess', 'errorProcessingAllocation', 'valueToAllocate', 'valueToDeallocate', 'maximumAllocated',
  'maximumAllocatedInCard', 'allocate',
];

check('the translation keys of the removed buttons are gone from the interface and from the eight locales', () => {
  const localesDir = frontSrc('i18n');
  const files = [frontSrc('context/I18nContext.tsx'), ...readdirSync(localesDir).filter((f) => f.endsWith('.json')).map((f) => join(localesDir, f))];
  assert.equal(files.length, 9, 'interface plus eight locales');
  const declares = (text: string, k: string): boolean =>
    text.split('\n').some((line) => {
      const t = line.trim();
      return t.startsWith(`"${k}":`) || t.startsWith(`${k}:`) || t.startsWith(`${k}?:`);
    });
  const left = files.flatMap((file) => ALLOCATION_KEYS.filter((k) => declares(readFileSync(file, 'utf8'), k)).map((k) => `${file.split(/[\\/]/).pop()}:${k}`));
  assert.deepEqual(left, []);
});
