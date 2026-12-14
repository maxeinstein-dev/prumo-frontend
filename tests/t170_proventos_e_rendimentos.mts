import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Tela "Proventos e rendimentos" da carteira (GET /investments/income, backend #208): o total do período (3, 6 ou 12
// meses), as barras mês a mês separando proventos de ativos e rendimento de conta, o ranking por ativo e o detalhe do
// mês tocado. Lógica pura em utils/incomeSummary.ts; o desenho em components/investments/IncomeEarningsSheet.tsx.
// Tickers, contas e valores inventados.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(frontSrc('utils/incomeSummary.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const A: any = await import(pathToFileURL(frontSrc('demo/demoApi.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TX: any = await import(pathToFileURL(frontSrc('utils/investTexts.ts')).href);
const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf8');
const PTJ = JSON.parse(read('i18n/pt-BR.json')) as Record<string, string>;
const ENJ = JSON.parse(read('i18n/en-US.json')) as Record<string, string>;
const money = (c: number): string => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;

console.log('\n[proventos e rendimentos] tela da carteira');

const asset = (ticker: string | null, name: string, amountCents: number, positionId: string | null = ticker ? `pos-${ticker}` : null) => ({ positionId, ticker, name, amountCents });
const account = (accountId: string, name: string, amountCents: number) => ({ accountId, name, amountCents });
const month = (m: string, assets: ReturnType<typeof asset>[], accounts: ReturnType<typeof account>[]) => {
  const assetsCents = assets.reduce((s, a) => s + a.amountCents, 0);
  const accountYieldCents = accounts.reduce((s, a) => s + a.amountCents, 0);
  return { month: m, totalCents: assetsCents + accountYieldCents, accountYieldCents, assetsCents, assets, accounts };
};
const DATA = {
  from: '2026-10',
  months: 3,
  byMonth: [
    month('2026-10', [asset('ABCD11', 'Fundo ABCD', 1000)], [account('c1', 'Cofrinho A', 500)]),
    month('2026-11', [], []),
    month('2026-12', [asset('ABCD11', 'Fundo ABCD', 1200), asset('EFGH11', 'Fundo EFGH', 3000), asset(null, 'Sem ativo', 200)], [account('c1', 'Cofrinho A', 800)]),
  ],
  totals: {
    totalCents: 6700,
    accountYieldCents: 1300,
    assetsCents: 5400,
    assets: [asset('ABCD11', 'Fundo ABCD', 2200), asset('EFGH11', 'Fundo EFGH', 3000), asset(null, 'Sem ativo', 200)],
    accounts: [account('c1', 'Cofrinho A', 1300)],
  },
};

// ---- período ------------------------------------------------------------------------------------------------------

check('IE-a os períodos são 3, 6 e 12 meses, e 12 é o padrão', () => {
  assert.deepEqual(S.INCOME_SUMMARY_PERIODS, [3, 6, 12]);
  assert.equal(S.INCOME_SUMMARY_DEFAULT, 12);
});

check('IE-b o "from" é o primeiro mês de uma janela que termina no mês de hoje', () => {
  assert.equal(S.incomeSummaryFrom('2026-12-14', 3), '2026-10');
  assert.equal(S.incomeSummaryFrom('2026-12-14', 12), '2026-01');
  assert.equal(S.incomeSummaryFrom('2026-03-02', 6), '2025-10');
  assert.equal(S.incomeSummaryFrom('2026-01-31', 1), '2026-01');
});

// ---- números ------------------------------------------------------------------------------------------------------

check('IE-c o resumo traz o total, a média por mês e a divisão entre ativos e conta', () => {
  const v = S.incomeSummaryView(DATA, null, money);
  assert.equal(v.total, 'R$ 67,00');
  assert.equal(v.average, 'R$ 22,33');
  assert.equal(v.assets, 'R$ 54,00');
  assert.equal(v.account, 'R$ 13,00');
});

check('IE-d as barras separam ativos e conta, na altura do maior mês, e o mês sem nada tem barra vazia', () => {
  const v = S.incomeSummaryView(DATA, null, money);
  assert.equal(v.bars.length, 3);
  const dec = v.bars[2];
  assert.equal(dec.month, '2026-12');
  assert.equal(dec.assetsPct + dec.accountPct, 100); // o maior mês enche a barra
  assert.ok(dec.assetsPct > dec.accountPct);
  const nov = v.bars[1];
  assert.equal(nov.assetsPct, 0);
  assert.equal(nov.accountPct, 0);
  const oct = v.bars[0];
  assert.ok(oct.assetsPct + oct.accountPct < 100 && oct.assetsPct + oct.accountPct > 0);
});

check('IE-e sem nenhum valor no período as barras ficam vazias e o resumo diz que não há nada', () => {
  const empty = { from: '2026-10', months: 2, byMonth: [month('2026-11', [], []), month('2026-12', [], [])], totals: { totalCents: 0, accountYieldCents: 0, assetsCents: 0, assets: [], accounts: [] } };
  const v = S.incomeSummaryView(empty, null, money);
  assert.equal(v.empty, true);
  assert.equal(v.total, 'R$ 0,00');
  assert.ok(v.bars.every((b: { assetsPct: number; accountPct: number }) => b.assetsPct === 0 && b.accountPct === 0));
  assert.equal(S.incomeSummaryView(DATA, null, money).empty, false);
});

check('IE-f o ranking põe o maior primeiro, com ticker, nome e fatia; a linha sem ticker mostra o nome', () => {
  const v = S.incomeSummaryView(DATA, null, money);
  const rows = v.ranking;
  assert.deepEqual(rows.map((r: { label: string }) => r.label), ['EFGH11', 'ABCD11', 'Cofrinho A', 'Sem ativo']);
  assert.equal(rows[0].name, 'Fundo EFGH');
  assert.equal(rows[0].amount, 'R$ 30,00');
  assert.equal(rows[0].kind, 'asset');
  assert.equal(rows[2].kind, 'account');
  assert.equal(rows[3].kind, 'asset');
  assert.equal(rows[3].name, null); // sem ticker, o nome já é o rótulo
  assert.equal(rows[0].sharePct, 45); // 3000 de 6700
  assert.ok(rows.every((r: { barPct: number }) => r.barPct >= 0 && r.barPct <= 100));
  assert.equal(rows[0].barPct, 100);
});

// ---- mês tocado ---------------------------------------------------------------------------------------------------

check('IE-g sem escolha o detalhe é do último mês com valor; escolhido, é o do mês tocado', () => {
  const last = S.incomeSummaryView(DATA, null, money);
  assert.equal(last.chosenMonth, '2026-12');
  assert.equal(last.detail.assets.length, 3);
  assert.equal(last.detail.accounts.length, 1);
  assert.equal(last.detail.accounts[0].label, 'Cofrinho A');
  assert.equal(last.detail.accounts[0].amount, 'R$ 8,00');
  assert.equal(last.detail.total, 'R$ 52,00');
  const oct = S.incomeSummaryView(DATA, '2026-10', money);
  assert.equal(oct.chosenMonth, '2026-10');
  assert.equal(oct.detail.total, 'R$ 15,00');
  assert.equal(oct.bars[0].selected, true);
  assert.equal(oct.bars[2].selected, false);
});

check('IE-h um mês sem nada tem o detalhe vazio com a frase do mês; mês fora da janela volta ao padrão', () => {
  const nov = S.incomeSummaryView(DATA, '2026-11', money);
  assert.equal(nov.chosenMonth, '2026-11');
  assert.equal(nov.detail.assets.length, 0);
  assert.match(nov.detail.empty, /novembro/);
  assert.equal(S.incomeSummaryView(DATA, '2020-01', money).chosenMonth, '2026-12');
});

// ---- ligações -----------------------------------------------------------------------------------------------------

check('IE-i o hook lê /investments/income e a carteira abre a folha', () => {
  const hook = read('hooks/api/usePortfolio.ts');
  assert.match(hook, /export function useIncomeSummary/);
  assert.match(hook, /'\/investments\/income'/);
  const view = read('components/investments/PortfolioView.tsx');
  assert.match(view, /IncomeEarningsSheet/);
  assert.match(view, /data-testid="portfolio-earnings-open"/);
  const sheet = read('components/investments/IncomeEarningsSheet.tsx');
  for (const id of ['earnings', 'earnings-bars', 'earnings-ranking', 'earnings-detail']) assert.match(sheet, new RegExp(`data-testid="${id}"`), `falta ${id}`);
  assert.match(sheet, /INCOME_SUMMARY_PERIODS/);
  // no máximo quatro blocos na folha (teto do P27): resumo com barras, ranking e detalhe do mês
  assert.ok((sheet.match(/<section\b/g) ?? []).length <= 4);
});

// ---- demo ---------------------------------------------------------------------------------------------------------

check('IE-j o demo responde a rota com dados fictícios, no formato do servidor e conforme o período pedido', async () => {
  const NOW = new Date('2026-12-08T15:00:00Z');
  const get = async (params: Record<string, unknown>) => (await A.demoAdapter({ method: 'get', url: '/investments/income', baseURL: 'https://api.example.test', params, headers: {} }, NOW)).data.data;
  const d = await get({ from: '2026-10', months: 3 });
  assert.equal(d.from, '2026-10');
  assert.equal(d.months, 3);
  assert.deepEqual(d.byMonth.map((m: { month: string }) => m.month), ['2026-10', '2026-11', '2026-12']);
  for (const m of d.byMonth) {
    assert.equal(m.totalCents, m.assetsCents + m.accountYieldCents);
    assert.equal(m.assetsCents, m.assets.reduce((s: number, a: { amountCents: number }) => s + a.amountCents, 0));
    assert.equal(m.accountYieldCents, m.accounts.reduce((s: number, a: { amountCents: number }) => s + a.amountCents, 0));
  }
  assert.equal(d.totals.totalCents, d.byMonth.reduce((s: number, m: { totalCents: number }) => s + m.totalCents, 0));
  assert.ok(d.totals.totalCents > 0 && d.totals.assets.length > 0 && d.totals.accounts.length > 0);
  assert.ok(d.totals.assets.some((a: { ticker: string | null }) => a.ticker === null), 'falta a linha "Sem ativo"');
  const twelve = await get({ from: '2026-01', months: 12 });
  assert.equal(twelve.byMonth.length, 12);
  assert.ok(twelve.totals.totalCents > d.totals.totalCents);
});

// ---- textos -------------------------------------------------------------------------------------------------------

check('IE-k os textos novos estão em investTexts.ts, em pt-BR.json e em en-US.json, e o inglês é outro texto', () => {
  const keys = Object.keys(TX.INVEST_TEXTS_PT).filter((k) => k.startsWith('invEarn'));
  assert.ok(keys.length >= 14, `poucas chaves invEarn: ${keys.length}`);
  for (const key of keys) {
    assert.equal(PTJ[key], TX.INVEST_TEXTS_PT[key], `${key} difere entre investTexts.ts e pt-BR.json`);
    assert.ok(ENJ[key], `${key} falta em en-US.json`);
    assert.notEqual(ENJ[key], PTJ[key], `${key} está igual ao português em inglês`);
  }
});
