// P47 #21 (conferência de 15/12/2026): from 768 px up the windows of the Fluxo open centered, take the focus and give it
// back. "Simular compra" opened as a drawer on the right on the computer; neither it nor the confirmation took the focus.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, frontSrc } from './harness.mts';

const read = (rel: string) => readFileSync(frontSrc(rel), 'utf8');

console.log('\n[P47 #21] the windows of the Fluxo on the computer');

check('"Simular compra" is a centered window from 768 px up (no drawer on the right), full screen on the phone', () => {
  const sim = read('components/cashflow/PurchaseSimulator.tsx');
  assert.doesNotMatch(sim, /md:justify-end/, 'the simulator still opens as a drawer on the right');
  assert.match(sim, /md:items-center md:justify-center/);
  assert.match(sim, /md:rounded-2xl/);
});

check('P47 #22: the "⋮" of Cartões is a centered window from 768 px up and a sheet from below on the phone', () => {
  const cards = read('components/credit-cards/MobileCreditCards.tsx');
  assert.match(cards, /flex items-end md:items-center md:justify-center/);
  assert.match(cards, /rounded-t-2xl md:rounded-2xl/);
});

check('P47 #23: the computer shell has the same "+" as the phone (one launcher for both), hidden during the first use', () => {
  const layout = read('components/Layout.tsx');
  const desktop = layout.slice(layout.indexOf('if (isMobile) {'));
  assert.match(desktop, /<AddTransactionLauncher\b/, 'the computer shell has no "+"');
  assert.match(desktop, /!showOnboarding && \(?\s*<AddTransactionLauncher/, 'the "+" shows during the first use');
  assert.match(read('components/mobile/MobileShell.tsx'), /<AddTransactionLauncher\b/);
  // Room at the end of the page: the "+" (56 px) above the Ctrl+K hint ends 136 px from the bottom on xl
  assert.match(desktop, /xl:pb-40/);
  const sheet = read('components/mobile/AddTransactionSheet.tsx');
  assert.match(sheet, /flex items-end md:items-center md:justify-center/, 'the add sheet is not centered from 768 px up');
});

check('P47 #23: Ctrl+K "Nova transação" opens the sheet where it was asked (it used to only go to the Extrato)', () => {
  const menu = read('components/CommandMenu.tsx');
  const handler = menu.slice(menu.indexOf('const handleNewTransaction'), menu.indexOf('};', menu.indexOf('const handleNewTransaction')));
  assert.doesNotMatch(handler, /navigate\(/, 'the command still leaves the screen');
  assert.match(read('components/AddTransactionLauncher.tsx'), /registerHandler\('newTransaction'/);
  // Only the "+" answers it: a screen that registered the same key took it over and, leaving, erased it (the Extrato did)
  for (const rel of ['pages/Transactions.tsx', 'pages/CreditCards.tsx', 'pages/Dashboard.tsx']) {
    assert.doesNotMatch(read(rel), /registerHandler\(\s*['"]newTransaction['"]/, `${rel} takes Ctrl+K "Nova transação" from the "+"`);
  }
});

check('P47 #24: the actions of an Extrato row are a centered window from 768 px up and a sheet from below on the phone', () => {
  const sheet = read('components/transactions/MobileRowActions.tsx');
  assert.match(sheet, /flex items-end md:items-center md:justify-center/);
  assert.match(sheet, /useDialogFocus\(/);
});

// The focus in, kept in and back, and the confirmation as a dialog, are behaviour: the scenarios P47-21b and P47-21c of
// tests/dialog-sim/p47-cashflow-scenarios.mjs prove them at both widths. Only the layout, which the test DOM does not
// measure, is pinned here.
