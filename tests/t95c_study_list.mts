import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P29 L20 (specs/investimentos-carteira-fase2.md section 8e): the study list, FIIs and stocks the user typed to weigh
// before buying. They take the same rating, enter "Quanto comprar" only with a rating (marked "em estudo") and count in
// nothing of the portfolio. The app brings no list or suggestion of funds. Pure presentation; invented tickers and values.
// PORTFOLIO_SCREEN_MODULE points to a changed copy (bite-checks).
const modPath = process.env.PORTFOLIO_SCREEN_MODULE || frontSrc('utils/portfolio.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const P: any = await import(pathToFileURL(modPath).href);

console.log('\n[carteira L20] lista de estudo');

const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

const asset = (over: Record<string, unknown> = {}) => ({
  positionId: 'pos-e', accountId: 'acc-1', ticker: 'ESTU11', name: 'ESTU11', assetClass: 'REAL_ESTATE_FUND',
  rating: 7, pending: 0, priceCents: 9_820, quoteDate: '2026-12-05', ...over,
});
const list = (assets: unknown[], accounts = [{ id: 'acc-1', name: 'Corretora Teste' }]) => ({ ownerUserId: 'u-1', accounts, assets });

check('studyListView: one row per asset with its rating, the answers still missing and the last quote', () => {
  const v = P.studyListView(list([
    asset(),
    asset({ positionId: 'pos-a', ticker: 'AVAL11', name: 'Fundo Avaliado', rating: 4, pending: 3, priceCents: 915 }),
    asset({ positionId: 'pos-n', ticker: 'NOVO11', name: 'NOVO11', rating: null, priceCents: null, quoteDate: null }),
    asset({ positionId: 'pos-s', ticker: 'TEST4', name: 'TEST4', assetClass: 'STOCK', rating: 0 }),
  ]), money);
  assert.deepEqual(v.rows.map((r: { title: string }) => r.title), ['ESTU11', 'AVAL11', 'NOVO11', 'TEST4']);
  assert.deepEqual(v.rows.map((r: { detail: string }) => r.detail), [
    'FII · nota 7',
    'FII · Fundo Avaliado · nota 4 · faltam 3 respostas',
    'FII · sem nota: não entra no Quanto comprar',
    'Ação · nota 0: não comprar',
  ]);
  assert.deepEqual(v.rows.map((r: { price: string }) => r.price), ['R$ 98,20', 'R$ 9,15', 'sem cotação ainda', 'R$ 98,20']);
  assert.equal(v.full, false);
  assert.equal(v.empty, null);
});

check('studyListView: empty list, a full one (20) and the choice of account only with more than one', () => {
  assert.equal(P.studyListView(list([]), money).empty, 'Nenhum ativo em estudo. Adicione os tickers que você quer avaliar.');
  const full = P.studyListView(list(Array.from({ length: 20 }, (_, i) => asset({ positionId: `p${i}` }))), money);
  assert.equal(full.full, true);
  assert.equal(P.studyListView(list([]), money).chooseAccount, false);
  assert.equal(P.studyListView(list([], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]), money).chooseAccount, true);
  assert.match(P.studyListView(list([]), money).note, /você escolheu/);
  assert.match(P.studyListView(list([]), money).note, /não sugere/);
});

check('studyTicker: the ticker typed, trimmed and in capitals; what is not a ticker of the B3 says so', () => {
  assert.deepEqual(P.studyTicker(' estu11 '), { ok: true, ticker: 'ESTU11' });
  assert.deepEqual(P.studyTicker('test4'), { ok: true, ticker: 'TEST4' });
  for (const t of ['', 'TES11', 'TESTE11', 'TEST11F', 'TEST']) {
    assert.deepEqual(P.studyTicker(t), { ok: false, error: 'Digite o código da B3, como TEST11.' });
  }
});

check('studyLinkText: the link in the allocation sheet, with how many there are', () => {
  assert.equal(P.studyLinkText(0), 'Lista de estudo');
  assert.equal(P.studyLinkText(3), 'Lista de estudo (3)');
});

check('contributionView: an asset of the study list says "em estudo" before its rating', () => {
  const v = P.contributionView({
    hasPlan: true, budgetCents: null, amountCents: 30_000, unplacedCents: 0,
    classes: [{
      assetClass: 'REAL_ESTATE_FUND', plannedPct: 50, beforePct: 40, afterPct: 45, buyCents: 19_640, toChoose: false, byRating: true, roundingLeftoverCents: 0,
      assets: [
        { positionId: 'p1', ticker: 'TEST11', name: 'TEST11', rating: 8, priceCents: 9_100, pendingAnswers: 0, study: false, quotas: 1, buyCents: 9_100 },
        { positionId: 'p2', ticker: 'ESTU11', name: 'ESTU11', rating: 7, priceCents: 9_820, pendingAnswers: 0, study: true, quotas: 1, buyCents: 9_820 },
      ],
    }],
  }, money);
  assert.deepEqual(v.rows[0].assets.map((a: { detail: string }) => a.detail), ['nota 8 · 1 cota', 'em estudo · nota 7 · 1 cota']);
});

// P49 ticket 15: the refusal comes with its own code; studyAddError decides by it, never by the English sentence.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('utils/apiError.ts')).href);
const SENTENCE = 'ANY_SERVER_SENTENCE';
const coded = (status: number, code: string, params?: Record<string, unknown>) =>
  A.toApiError(status, { success: false, error: { code, message: SENTENCE, ...(params ? { params } : {}) } });

check('studyAddError: each code of the study list gives the text of today, whatever the sentence of the server', () => {
  assert.equal(P.studyAddError(coded(409, 'STUDY_ALREADY_HELD')), 'Você já tem esse ativo na carteira.');
  assert.equal(P.studyAddError(coded(409, 'STUDY_ALREADY_IN_LIST')), 'Esse ticker já está na lista.');
  assert.equal(P.studyAddError(coded(400, 'STUDY_CHOOSE_ACCOUNT')), 'Escolha a conta de investimento.');
  assert.equal(P.studyAddError(coded(400, 'STUDY_NEEDS_INVESTMENT_ACCOUNT')), 'Cadastre uma conta de investimento antes.');
  assert.equal(P.studyAddError(undefined), 'Não deu para adicionar. Tente de novo.');
  assert.equal(P.studyAddError(new Error('Sem conexão com o servidor.')), 'Sem conexão com o servidor.', 'an error of the app keeps its text');
});

check('studyAddError: the most of the list comes from params.max; the constant of the app only when the server sends none', () => {
  assert.equal(P.studyAddError(coded(400, 'STUDY_LIST_FULL', { max: 15 })), 'A lista tem no máximo 15 ativos.');
  assert.equal(P.studyAddError(coded(400, 'STUDY_LIST_FULL')), 'A lista tem no máximo 20 ativos.');
});

check('studyAddError: a code the app does not know gives the sentence of the screen with the code, never the server sentence', () => {
  const text = P.studyAddError(coded(400, 'STUDY_SOMETHING_NEW'));
  assert.match(text, /^Não deu para adicionar\. Tente de novo\. \(código STUDY_SOMETHING_NEW\)$/);
  assert.ok(!text.includes(SENTENCE));
});

check('utils/portfolio.ts reads no sentence of the server and has none of the regex of before', () => {
  const src = readFileSync(modPath, 'utf8');
  assert.ok(!/\bserver(Message|Details)\b/.test(src), 'utils/portfolio.ts still reads serverMessage');
  assert.ok(!/already held|already in the study list|At most \\d|Choose the investment account|needs an investment account/.test(src), 'utils/portfolio.ts still has the regex of the sentence');
});

check('studyListView: the DY of 12 months on the quote, when the informes give it', () => {
  const v = P.studyListView(list([
    asset({ dy12mOnPricePct: 7.4321 }),
    asset({ positionId: 'pos-x', ticker: 'NOVO11', name: 'NOVO11', dy12mOnPricePct: null }),
  ]), money);
  assert.deepEqual(v.rows.map((r: { yieldText: string | null }) => r.yieldText), ['DY 12m sobre a cotação: 7,43%', null]);
});
