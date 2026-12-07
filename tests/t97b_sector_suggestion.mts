import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L17b: the sector suggested from public data (CVM for FIIs, B3 for stocks) in the detail of the asset, confirmed
// by the user with one touch. Nothing is saved without them. Invented values only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/investments.ts')).href);

console.log('\n[carteira L17b] setor sugerido');

check('sectorSuggestionView: the suggestion, where it came from, and the body that confirms it', () => {
  const v = I.sectorSuggestionView({ sector: null, sectorSuggestion: { sector: 'Logística', source: 'CVM' } });
  assert.equal(v.text, 'Sugestão: Logística');
  assert.equal(v.source, 'pelos dados públicos da CVM');
  assert.deepEqual(v.body, { sector: 'Logística' });
  const b3 = I.sectorSuggestionView({ sector: null, sectorSuggestion: { sector: 'Financeiro', source: 'B3' } });
  assert.equal(b3.source, 'pela classificação setorial da B3');
});

check('sectorSuggestionView: nothing when the asset has a sector, no suggestion, or a server before L17b', () => {
  assert.equal(I.sectorSuggestionView({ sector: 'Shoppings', sectorSuggestion: { sector: 'Logística', source: 'CVM' } }), null);
  assert.equal(I.sectorSuggestionView({ sector: null, sectorSuggestion: null }), null);
  assert.equal(I.sectorSuggestionView({ sector: null }), null);
});

check('the detail shows the suggestion with Confirmar, saving the sector only on that touch', () => {
  const card = readFileSync(frontSrc('components/investments/PositionInPortfolio.tsx'), 'utf8');
  assert.match(card, /sectorSuggestionView\(/);
  assert.match(card, /Confirmar/);
  const detail = readFileSync(frontSrc('components/investments/PositionDetailView.tsx'), 'utf8');
  assert.match(detail, /onConfirmSector=/);
});
