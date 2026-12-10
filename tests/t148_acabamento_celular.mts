import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P41 L3 (acabamento do celular): Cartões abre na fatura que o servidor diz que vence primeiro, percentual sempre com a
// vírgula do idioma, nome da casa sem "'s Finances", título da tela filha no cabeçalho, total e filtro por conta no
// Extrato. Dados inventados.

console.log('\n[P41 L3] acabamento do celular');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = async (rel: string): Promise<any> => import(pathToFileURL(frontSrc(rel)).href);
const C = await load('utils/cardsMobile.ts');
const L = await load('utils/locale.ts');
const S = await load('utils/mobileShell.ts');
const X = await load('utils/extratoMobile.ts');
const H = await load('utils/householdName.ts');

// ---- Cartões: a fatura que vence primeiro -------------------------------------------------------------------------

const memoOf = (map: Record<string, string>) => (key: string) => map[key] ?? 'unknown';

check('Cartões abre na fatura que o servidor diz que vence primeiro (a mesma do Início), não na de outro mês', () => {
  // Hoje 10/12, fechamento dia 2: a regra do aparelho acha novembro fechada e não paga; o servidor (P36) diz dezembro.
  const r = C.openingInvoiceMonth({ today: '2026-12-10', closingDay: 2, statusOf: memoOf({ '2026-12': 'unpaid' }), serverMonth: '2026-12' });
  assert.deepEqual(r, { monthKey: '2026-12', reason: 'server' });
});

check('o mês do servidor vale também quando a fatura que vence primeiro é a mais antiga', () => {
  const r = C.openingInvoiceMonth({ today: '2026-12-10', closingDay: 2, statusOf: memoOf({ '2026-12': 'settled' }), serverMonth: '2026-11' });
  assert.deepEqual(r, { monthKey: '2026-11', reason: 'server' });
});

check('o mês do link continua vencendo o do servidor', () => {
  const r = C.openingInvoiceMonth({ today: '2026-12-10', closingDay: 2, statusOf: memoOf({}), serverMonth: '2026-12', urlMonth: '2026-09' });
  assert.deepEqual(r, { monthKey: '2026-09', reason: 'url' });
});

check('sem mês do servidor (servidor antigo, cartão sem fatura) vale a regra de antes', () => {
  for (const serverMonth of [null, undefined, 'lixo']) {
    const r = C.openingInvoiceMonth({ today: '2026-11-12', closingDay: 2, statusOf: memoOf({ '2026-11': 'unpaid' }), serverMonth });
    assert.deepEqual(r, { monthKey: '2026-11', reason: 'closed-unpaid' }, String(serverMonth));
  }
});

check('a tela Cartões entrega ao openingInvoiceMonth o mês do servidor (cardDebt.cards[].currentInvoiceMonth) do cartão aberto', () => {
  const page = readFileSync(frontSrc('pages/CreditCards.tsx'), 'utf8');
  const call = /openingInvoiceMonth\(\{[\s\S]*?\}\)/.exec(page)?.[0] ?? '';
  assert.match(call, /\bserverMonth\s*[,}]/, 'o openingInvoiceMonth da tela não recebe serverMonth');
  assert.match(page, /cardDebt\?\.cards\.find\(\(c\) => c\.accountId === selectedAccountId\)\?\.currentInvoiceMonth/, 'o serverMonth não vem do cardDebt do cartão aberto');
});

// ---- percentual com a vírgula do idioma ---------------------------------------------------------------------------

check('percentLabel: vírgula em português, ponto em inglês, uma casa por padrão', () => {
  assert.equal(L.percentLabel(118.8, 'pt-BR'), '118,8%');
  assert.equal(L.percentLabel(16, 'pt-BR'), '16,0%');
  assert.equal(L.percentLabel(118.8, 'en-US'), '118.8%');
  assert.equal(L.percentLabel(16, 'en-US'), '16.0%');
  assert.equal(L.percentLabel(49.25, 'pt-BR', 2), '49,25%');
  assert.equal(L.percentLabel(0, 'pt-BR', 0), '0%');
  assert.equal(L.percentLabel(Number.NaN, 'pt-BR'), '0,0%');
  assert.equal(L.percentLabel(-3.5, 'pt-BR'), '-3,5%');
});

check('guarda: nenhuma tela escreve toFixed(...) seguido de % direto (sai com ponto em português)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  // toFixed(1)}%   toFixed(1) + '%'   toFixed(1)}%`   — mas não toFixed(1).replace('.', ',')%
  const bad = /toFixed\(\d*\)\s*[}'"`+\s]*%/;
  const hits: string[] = [];
  for (const file of walk(frontSrc(''))) {
    const r = file.split('\\').join('/').split('/src/').pop() as string;
    if (!/\.(ts|tsx)$/.test(r) || r.startsWith('demo/')) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (bad.test(line)) hits.push(`${r}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(hits, [], 'use percentLabel de utils/locale.ts');
});

// ---- nome da casa -------------------------------------------------------------------------------------------------

check('householdDisplayName: o nome criado sozinho pelo servidor vira o nome padrão; o que o usuário escolheu fica', () => {
  assert.equal(H.householdDisplayName("lar5's Finances", 'Minha casa'), 'Minha casa');
  assert.equal(H.householdDisplayName("lar7's Finances", 'My home'), 'My home');
  assert.equal(H.householdDisplayName('', 'Minha casa'), 'Minha casa');
  assert.equal(H.householdDisplayName(null, 'Minha casa'), 'Minha casa');
  assert.equal(H.householdDisplayName('Casa da praia', 'Minha casa'), 'Casa da praia');
  assert.equal(H.householdDisplayName('Finances', 'Minha casa'), 'Finances');
});

// ---- título da tela filha -----------------------------------------------------------------------------------------

check('headerTitleFor: Patrimônio, Metas, Investimentos e Renda não levam o título "Economias" (null: o cabeçalho usa o título da tela)', () => {
  for (const path of ['/app/net-worth', '/app/goals', '/app/investments', '/app/investments/acc-1/pos-2', '/app/income', '/app/income/simulator']) {
    assert.equal(S.headerTitleFor(path), null, path);
  }
  assert.equal(S.headerTitleFor('/app/savings'), 'Economias');
  assert.equal(S.headerTitleFor('/app/transactions/123'), 'Extrato');
});

// ---- Extrato: total e filtro por conta ----------------------------------------------------------------------------

const ROWS = [
  { type: 'INCOME', amount: 1000, accountId: 'a' },
  { type: 'EXPENSE', amount: 250.5, accountId: 'a' },
  { type: 'EXPENSE', amount: 100, accountId: 'b' },
  { type: 'TRANSFER', amount: 500, accountId: 'b' },
];

check('filterByAccount: "todas" deixa tudo; uma conta fica só com as linhas dela', () => {
  assert.equal(X.filterByAccount(ROWS, 'all').length, 4);
  assert.deepEqual(X.filterByAccount(ROWS, 'b').map((r: { amount: number }) => r.amount), [100, 500]);
  assert.equal(X.filterByAccount(ROWS, 'zzz').length, 0);
});

check('listTotal: receita soma, despesa subtrai, transferência não conta; devolve também quantas linhas', () => {
  assert.deepEqual(X.listTotal(ROWS), { total: 649.5, count: 4 });
  assert.deepEqual(X.listTotal(X.filterByAccount(ROWS, 'b')), { total: -100, count: 2 });
  assert.deepEqual(X.listTotal([]), { total: 0, count: 0 });
});
