import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// 14/12/2026, avisos falsos do banco: (1) o aviso de saldo diz de que hora é a leitura do banco e quantos lançamentos
// vieram depois; (2) cada grupo de parcelas diferentes leva o que o botão "Ignorar" precisa mandar ao servidor.
// Valores e nomes inventados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(frontSrc('utils/openFinanceCards.ts')).href);

const gap = (over: Record<string, unknown> = {}) => ({
  prumoAccountId: 'acc-1',
  accountName: 'Carteira Exemplo',
  diffCents: 1000,
  estimated: false,
  alert: true,
  at: '2026-11-28T13:05:00.000Z',
  ...over,
});
const subtitle = (g: unknown) => H.warningStrips({ captures: 0, negativeDate: null, balances: [g] })[0].subtitle;

console.log('\n[avisos falsos] saldo: hora da leitura');

// A hora segue o fuso do aparelho: o teste fixa America/Sao_Paulo (UTC-3), senão dependeria da máquina (o CI roda em UTC).
check('saldo: com lançamentos depois da leitura o aviso diz a hora da leitura (no fuso do aparelho) e quantos vieram depois', () => {
  const before = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  try {
  assert.equal(subtitle(gap({ entriesAfterReading: 1 })), 'O banco tem R$ 10,00 a mais que o Prumo · leitura do banco de 10:05, 1 lançamento depois');
  assert.equal(subtitle(gap({ entriesAfterReading: 3 })), 'O banco tem R$ 10,00 a mais que o Prumo · leitura do banco de 10:05, 3 lançamentos depois');
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

check('saldo: sem lançamento depois da leitura (ou servidor antigo) o texto não muda', () => {
  assert.equal(subtitle(gap({ entriesAfterReading: 0 })), 'O banco tem R$ 10,00 a mais que o Prumo');
  assert.equal(subtitle(gap()), 'O banco tem R$ 10,00 a mais que o Prumo');
  assert.equal(subtitle(gap({ entriesAfterReading: 2, at: null })), 'O banco tem R$ 10,00 a mais que o Prumo');
});

console.log('\n[avisos falsos] parcelas: ignorar a série');

const div = (number: number, over: Record<string, unknown> = {}) => ({
  kind: 'ONLY_BANK', description: 'Loja Teste - Shop.com', number, total: 18, amountCents: 38475, prumoMonth: null, bankMonth: '2027-01', transactionId: null, ...over,
});
const card = (divergences: unknown[]) => ({
  prumoAccountId: 'acc-card',
  accountName: 'Cartão Exemplo',
  blocked: null,
  card: { bankBalanceCents: null, prumoBalanceCents: null, bankLimitCents: null, bankAvailableCents: null, prumoLimitCents: null, closeDate: null, dueDate: null },
  bills: [],
  installments: { matched: 0, waiting: 0, divergences },
});

check('parcelas: o grupo leva a série para ignorar (nome, total e valor de uma parcela)', () => {
  const [group] = C.installmentGroups(card([div(1), div(2), div(3)]));
  assert.equal(group.count, 3);
  assert.deepEqual(group.series, { description: 'Loja Teste - Shop.com', total: 18, amountCents: 38475 });
});

check('parcelas: duas compras iguais viram dois grupos, cada um com a sua série', () => {
  const groups = C.installmentGroups(card([div(1), div(1, { amountCents: 9900, description: 'Outra Loja', total: 3 })]));
  assert.deepEqual(groups.map((g: { series: unknown }) => g.series), [
    { description: 'Loja Teste - Shop.com', total: 18, amountCents: 38475 },
    { description: 'Outra Loja', total: 3, amountCents: 9900 },
  ]);
});

check('textos: o botão Ignorar e a confirmação existem em português e em inglês', () => {
  const keys = ['cardsIgnore', 'cardsIgnoreConfirm', 'cardsIgnoreYes', 'cardsIgnoreNo', 'cardsIgnoreFailed', 'homeStripBalanceReadingOne', 'homeStripBalanceReadingMany'];
  for (const lang of ['pt-BR', 'en-US']) {
    const json = JSON.parse(readFileSync(frontSrc(`i18n/${lang}.json`), 'utf8')) as Record<string, string>;
    for (const key of keys) assert.ok(json[key], `${lang}: falta ${key}`);
  }
  assert.notEqual(
    JSON.parse(readFileSync(frontSrc('i18n/en-US.json'), 'utf8')).cardsIgnore,
    JSON.parse(readFileSync(frontSrc('i18n/pt-BR.json'), 'utf8')).cardsIgnore,
  );
});
