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

// The focus in, kept in and back, and the confirmation as a dialog, are behaviour: the scenarios P47-21b and P47-21c of
// tests/dialog-sim/p47-cashflow-scenarios.mjs prove them at both widths. Only the layout, which the test DOM does not
// measure, is pinned here.
