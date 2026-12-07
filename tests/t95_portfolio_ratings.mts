import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L16b (specs/investimentos-carteira-fase2.md section 7): the rating of an asset (typed or by the user's own yes/no
// questions), "Registrar compras" and the history of the contributions. Pure presentation; the server computes and checks.
// Invented values only. PORTFOLIO_SCREEN_MODULE points to a changed copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L16b] nota, perguntas e registrar compras');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const rating = (over: Record<string, unknown> = {}) => ({
  positionId: 'pos-1', assetClass: 'REAL_ESTATE_FUND', typed: 3, rating: 8, yesCount: 5, questionsCount: 6,
  questions: [
    { id: 'q1', text: 'Mais de 10 imóveis?', yes: true },
    { id: 'q2', text: 'Vacância abaixo de 10%?', yes: false },
    { id: 'q3', text: 'Gestora antiga?', yes: null },
  ],
  ...over,
});

check('ratingView: with answers the rating comes from them, and says how', () => {
  const v = P.ratingView(rating());
  assert.equal(v.value, 8);
  assert.equal(v.source, '5 de 6 "sim" nas suas perguntas');
  assert.deepEqual(v.questions.map((q: { text: string; answer: string }) => q.answer), ['sim', 'não', 'sem resposta']);
  assert.equal(v.byAnswers, true);
});

check('ratingView: without answers it is the typed rating, or none; 0 says "não comprar mais"', () => {
  const typed = P.ratingView(rating({ rating: 3, yesCount: 0, questions: [] , questionsCount: 0 }));
  assert.equal(typed.source, 'nota digitada');
  assert.equal(typed.byAnswers, false);
  assert.equal(P.ratingView(rating({ typed: null, rating: null, yesCount: 0, questions: [], questionsCount: 0 })).source, 'sem nota: este ativo não entra na divisão');
  assert.equal(P.ratingView(rating({ typed: 0, rating: 0, yesCount: 0, questions: [], questionsCount: 0 })).source, 'nota 0: não comprar mais');
  assert.deepEqual(P.ratingView(rating()).options, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

check('questionsBody: the questions the user wrote, trimmed, empty lines dropped; none brought by the app', () => {
  assert.deepEqual(P.questionsBody('REAL_ESTATE_FUND', [{ id: 'q1', text: ' Mais de 10 imóveis? ' }, { text: '' }, { text: 'Liquidez alta?' }]), {
    ok: true,
    body: { assetClass: 'REAL_ESTATE_FUND', questions: [{ id: 'q1', text: 'Mais de 10 imóveis?' }, { text: 'Liquidez alta?' }] },
  });
  const twice = P.questionsBody('STOCK', [{ text: 'Lucro?' }, { text: 'lucro?' }]);
  assert.equal(twice.ok, false);
  assert.match(twice.error, /repetida/);
  assert.deepEqual(P.questionsBody('STOCK', []), { ok: true, body: { assetClass: 'STOCK', questions: [] } });
});

const contribution = {
  hasPlan: true, budgetCents: 100_000, amountCents: 100_000, unplacedCents: 0,
  classes: [
    { assetClass: 'TREASURY', plannedPct: 20, beforePct: 62, afterPct: 60.8, buyCents: 0, toChoose: false, byRating: false, assets: [], roundingLeftoverCents: 0 },
    { assetClass: 'FIXED_INCOME', plannedPct: 35, beforePct: 23, afterPct: 23.2, buyCents: 70_000, toChoose: false, byRating: false, assets: [], roundingLeftoverCents: 0 },
    {
      assetClass: 'REAL_ESTATE_FUND', plannedPct: 25, beforePct: 14.9, afterPct: 15.1, buyCents: 21_200, toChoose: false, byRating: true, roundingLeftoverCents: 800,
      assets: [
        { positionId: 'f1', ticker: 'TEST11', name: 'Fundo Teste', rating: 8, priceCents: 9_100, quotas: 2, buyCents: 18_200 },
        { positionId: 'f2', ticker: 'MOCK11', name: 'Fundo Mock', rating: 0, priceCents: 1_000, quotas: 0, buyCents: 0 },
        { positionId: 'f3', ticker: 'DEMO11', name: 'Fundo Demo', rating: 4, priceCents: 1_000, quotas: 3, buyCents: 3_000 },
      ],
    },
    { assetClass: 'STOCK', plannedPct: 20, beforePct: 0, afterPct: 0.9, buyCents: 8_800, toChoose: true, byRating: false, assets: [], roundingLeftoverCents: 0 },
  ],
};
const positions = [
  { id: 'cdb1', assetClass: 'FIXED_INCOME', name: 'CDB Banco Azul', ticker: null },
  { id: 'lca1', assetClass: 'FIXED_INCOME', name: 'LCA Banco Verde', ticker: null },
];

check('registerDraft: the suggested purchases, editable: quotas of the rated assets, and the amount of each type that still needs an asset', () => {
  const d = P.registerDraft(contribution, positions, '2026-12-07');
  assert.equal(d.date, '2026-12-07');
  assert.deepEqual(d.rows.map((r: { key: string; title: string; quantity: string; amount: string; positionId: string | null }) => [r.key, r.title, r.quantity, r.amount, r.positionId]), [
    ['FIXED_INCOME', 'CDB, LCA e LCI', '', '700,00', 'cdb1'],
    ['f1', 'TEST11', '2', '182,00', 'f1'],
    ['f3', 'DEMO11', '3', '30,00', 'f3'],
    ['STOCK', 'Ações', '', '88,00', null],
  ]);
  assert.deepEqual(d.rows[0].options.map((o: { value: string }) => o.value), ['cdb1', 'lca1']);
  assert.equal(d.rows[3].note, 'ativo a escolher: escolha ao lançar na corretora');
});

check('registerBody: the purchases with an asset; the split and amount of the contribution; what is wrong in Portuguese', () => {
  const d = P.registerDraft(contribution, positions, '2026-12-07');
  const r = P.registerBody(d, contribution);
  assert.equal(r.ok, true);
  assert.deepEqual(r.body, {
    date: '2026-12-07',
    amountCents: 100_000,
    split: [
      { assetClass: 'FIXED_INCOME', amountCents: 70_000 },
      { assetClass: 'REAL_ESTATE_FUND', amountCents: 21_200 },
      { assetClass: 'STOCK', amountCents: 8_800 },
    ],
    purchases: [
      { positionId: 'cdb1', quantity: null, amountCents: 70_000 },
      { positionId: 'f1', quantity: 2, amountCents: 18_200 },
      { positionId: 'f3', quantity: 3, amountCents: 3_000 },
    ],
  });
  const edited = { ...d, rows: d.rows.map((row: { key: string }) => (row.key === 'f1' ? { ...row, quantity: '2,5' } : row)) };
  const bad = P.registerBody(edited, contribution);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'TEST11: use um número inteiro de cotas.');
  const noDate = P.registerBody({ ...d, date: '' }, contribution);
  assert.equal(noDate.ok, false);
});

check('contributionHistory: date, split in short names and the amount', () => {
  const h = P.contributionHistory(
    [{ id: 'c1', date: '2026-12-07', amountCents: 100_000, split: [{ assetClass: 'REAL_ESTATE_FUND', amountCents: 30_000 }, { assetClass: 'FIXED_INCOME', amountCents: 70_000 }] }],
    money,
  );
  assert.deepEqual(h, [{ key: 'c1', title: '07/12/2026', detail: 'FIIs R$ 300,00 · CDB/LCA/LCI R$ 700,00', amount: 'R$ 1000,00' }]);
});

check('ratingView (L16c): the questions still to answer are called for, since they count as "não" meanwhile', () => {
  const v = P.ratingView(rating({ rating: 7, yesCount: 7, questionsCount: 10, pending: 3 }));
  assert.equal(v.missing, 'Faltam 3 respostas para fechar a nota: enquanto isso, contam como "não".');
  assert.deepEqual(v.questions.map((q: { missing: boolean }) => q.missing), [false, false, true]);
  assert.equal(P.ratingView(rating({ pending: 1 })).missing, 'Falta 1 resposta para fechar a nota: enquanto isso, conta como "não".');
  assert.equal(P.ratingView(rating({ pending: 0 })).missing, null);
});

