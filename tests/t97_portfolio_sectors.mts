import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L17 (specs/investimentos-carteira-fase2.md section 8): the sector of an asset, chosen in its detail, and "Onde está
// por setor" on the Carteira. Pure presentation of `bySector` of GET /investments/portfolio. Invented values only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const I: any = await import(pathToFileURL(frontSrc('utils/investments.ts')).href);

console.log('\n[carteira L17] setores');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const portfolio = (over: Record<string, unknown> = {}) => ({
  asOf: '2026-12-07',
  since: '2025-01-10',
  hasPlan: false,
  summary: { positionsCount: 5 },
  groups: [],
  owners: [],
  ownerUserId: null,
  bySector: [
    { sector: 'Renda fixa', fixedIncome: true, valueCents: 800000, positionsCount: 2, sharePct: 80 },
    { sector: 'Logística', fixedIncome: false, valueCents: 150000, positionsCount: 2, sharePct: 15 },
    { sector: 'Shoppings', fixedIncome: false, valueCents: 30000, positionsCount: 1, sharePct: 3 },
    { sector: null, fixedIncome: false, valueCents: 20000, positionsCount: 1, sharePct: 2 },
  ],
  ...over,
});

check('sectorWhere: one row per sector, with the %, the value and how many assets; no sector reads "Sem setor"', () => {
  const w = P.sectorWhere(portfolio(), money);
  assert.deepEqual(w.rows.map((r: { label: string }) => r.label), ['Renda fixa', 'Logística', 'Shoppings', 'Sem setor']);
  assert.deepEqual(w.rows.map((r: { share: string }) => r.share), ['80,0%', '15,0%', '3,0%', '2,0%']);
  assert.equal(w.rows[1].detail, 'R$ 1500,00 · 2 ativos');
  assert.equal(w.rows[2].detail, 'R$ 300,00 · 1 ativo');
  assert.equal(w.rows[1].barPct, 15);
  assert.equal(w.parts.length, 4);
  assert.equal(w.center, '3 setores');
});

check('sectorWhere: the shares on screen add up to 100,0 (spec section 10, item 6)', () => {
  const w = P.sectorWhere(portfolio(), money);
  const sum = w.rows.reduce((s: number, r: { share: string }) => s + Number(r.share.replace('%', '').replace(',', '.')), 0);
  assert.equal(Math.round(sum * 10) / 10, 100);
});

check('sectorWhere: says fixed income is one sector, and how many assets still have none', () => {
  const w = P.sectorWhere(portfolio(), money);
  assert.ok(w.notes.some((n: string) => /Renda fixa e Tesouro/.test(n)), w.notes.join(' | '));
  assert.ok(w.notes.some((n: string) => /1 ativo sem setor/.test(n)), w.notes.join(' | '));
  const all = P.sectorWhere(portfolio({ bySector: portfolio().bySector.slice(0, 3) }), money);
  assert.ok(!all.notes.some((n: string) => /sem setor/.test(n)));
});

check('sectorWhere: an answer without bySector (server before L17) gives null, and the screen keeps only "por tipo"', () => {
  assert.equal(P.sectorWhere(portfolio({ bySector: undefined }), money), null);
});

check('sectorOptions: the FIIs list the user approved; stocks list the sectors of the B3; fixed income has none', () => {
  assert.deepEqual(I.sectorOptions('REAL_ESTATE_FUND'), ['Logística', 'Recebíveis', 'Shoppings', 'Lajes corporativas', 'Híbrido', 'Outros']);
  assert.ok(I.sectorOptions('STOCK').includes('Financeiro'));
  assert.ok(I.sectorOptions('STOCK').includes('Utilidade pública'));
  assert.deepEqual(I.sectorOptions('FIXED_INCOME'), []);
  assert.deepEqual(I.sectorOptions('TREASURY'), []);
});

check('sectorForm and sectorBody: a listed sector, "outro" with free text, or none', () => {
  assert.deepEqual(I.sectorForm('Logística', 'REAL_ESTATE_FUND'), { choice: 'Logística', other: '' });
  assert.deepEqual(I.sectorForm('Energia', 'STOCK'), { choice: I.SECTOR_OTHER, other: 'Energia' });
  assert.deepEqual(I.sectorForm(null, 'STOCK'), { choice: '', other: '' });
  assert.deepEqual(I.sectorBody({ choice: 'Shoppings', other: '' }), { ok: true, body: { sector: 'Shoppings' } });
  assert.deepEqual(I.sectorBody({ choice: I.SECTOR_OTHER, other: '  Energia  ' }), { ok: true, body: { sector: 'Energia' } });
  assert.deepEqual(I.sectorBody({ choice: '', other: '' }), { ok: true, body: { sector: null } });
  assert.equal(I.sectorBody({ choice: I.SECTOR_OTHER, other: '   ' }).ok, false);
  assert.equal(I.sectorBody({ choice: I.SECTOR_OTHER, other: 'x'.repeat(41) }).ok, false);
});

check('the screens: Onde está switches "Por tipo / Por setor"; the detail opens the sector dialog', () => {
  const view = readFileSync(frontSrc('components/investments/PortfolioView.tsx'), 'utf8');
  assert.match(view, /invBySector/); // the text is in utils/investTexts (INVEST_TEXTS_PT: 'Por setor')
  assert.match(view, /sectorWhere\(/);
  const dialogs = readFileSync(frontSrc('components/investments/InvestmentDialogs.tsx'), 'utf8');
  assert.match(dialogs, /export function SectorDialog/);
  const detail = readFileSync(frontSrc('components/investments/PositionDetailView.tsx'), 'utf8');
  assert.match(detail, /<SectorDialog/);
});
