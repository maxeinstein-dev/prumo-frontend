import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P25 L7: the installments of a card at the bank (Open Finance) against Prumo's, from GET /open-finance/cards
// (`installments`). The Cartões page shows the differences grouped by purchase; the Início warns when there is one.
// Invented values only.
const H_PATH = process.env.HOME_MOBILE_MODULE || frontSrc('utils/homeMobile.ts');
const C_PATH = process.env.OPEN_FINANCE_CARDS_MODULE || frontSrc('utils/openFinanceCards.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(H_PATH).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(C_PATH).href);

type Kind = 'MONTH' | 'ONLY_PRUMO' | 'ONLY_BANK';
const div = (kind: Kind, number: number, prumoMonth: string | null, bankMonth: string | null, over: Record<string, unknown> = {}) => ({
  kind,
  description: 'Loja Inventada',
  number,
  total: 10,
  amountCents: 5000,
  prumoMonth,
  bankMonth,
  transactionId: kind === 'ONLY_BANK' ? null : `t-${number}`,
  ...over,
});
const card = (installments: unknown, over: Record<string, unknown> = {}) => ({
  prumoAccountId: 'acc-card',
  accountName: 'Cartão Exemplo',
  blocked: null,
  card: { bankBalanceCents: null, prumoBalanceCents: null, bankLimitCents: null, bankAvailableCents: null, prumoLimitCents: null, closeDate: null, dueDate: null },
  bills: [],
  installments,
  ...over,
});
type Group = { title: string; note: string; amountCents: number; kind: Kind; count: number };
const rows = (gs: Group[]) => gs.map((g) => [g.title, g.note, g.amountCents, g.kind, g.count]);

console.log('\n[card installments] utils/openFinanceCards.ts, homeMobile warningStrips');

check('installmentGroups: the installments of one purchase moved by the same months become one line, with the range', () => {
  const months = ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'];
  // installment 5 is in January in Prumo and December at the bank, and so on: Prumo one month later
  const shifted = [10, 9, 8, 7, 6, 5].map((n) => div('MONTH', n, months[n - 4], months[n - 5]));
  assert.deepEqual(rows(C.installmentGroups(card({ matched: 3, waiting: 0, divergences: shifted }))), [
    ['Loja Inventada', 'Parcelas 5 a 10 de 10 · no Prumo um mês depois do banco (fatura de janeiro de 2027 no Prumo, dezembro de 2026 no banco)', 5000, 'MONTH', 6],
  ]);
});

check('installmentGroups: one installment says its number; months apart in the other direction say "antes"', () => {
  const g = C.installmentGroups(card({ matched: 0, waiting: 0, divergences: [div('MONTH', 3, '2027-01', '2027-03')] }));
  assert.deepEqual(rows(g), [['Loja Inventada', 'Parcela 3/10 · no Prumo 2 meses antes do banco (fatura de janeiro de 2027 no Prumo, março de 2027 no banco)', 5000, 'MONTH', 1]]);
});

check('installmentGroups: only in Prumo and only at the bank, with the invoice of the first one', () => {
  const g = C.installmentGroups(
    card({
      matched: 0,
      waiting: 0,
      divergences: [
        div('ONLY_PRUMO', 4, '2027-01', null),
        div('ONLY_PRUMO', 5, '2027-02', null),
        div('ONLY_BANK', 2, null, '2026-12', { description: 'OUTRA LOJA', total: 3, amountCents: 7000 }),
      ],
    }),
  );
  assert.deepEqual(rows(g), [
    ['Loja Inventada', 'Parcelas 4 e 5 de 10 · só no Prumo, o banco não tem (desde a fatura de janeiro de 2027)', 5000, 'ONLY_PRUMO', 2],
    ['OUTRA LOJA', 'Parcela 2/3 · só no banco, falta no Prumo (fatura de dezembro de 2026)', 7000, 'ONLY_BANK', 1],
  ]);
});

check('installmentGroups: installments that are not consecutive are listed; different amounts are different purchases', () => {
  const g = C.installmentGroups(
    card({ matched: 0, waiting: 0, divergences: [div('ONLY_PRUMO', 2, '2027-01', null), div('ONLY_PRUMO', 7, '2027-06', null), div('ONLY_PRUMO', 3, '2027-02', null, { amountCents: 9900 })] }),
  );
  assert.deepEqual(
    g.map((x: Group) => x.note),
    ['Parcelas 2 e 7 de 10 · só no Prumo, o banco não tem (desde a fatura de janeiro de 2027)', 'Parcela 3/10 · só no Prumo, o banco não tem (fatura de fevereiro de 2027)'],
  );
});

check('installmentGroups: the bank splitting a purchase in cents (33,33 / 33,34) keeps it in one line', () => {
  const g = C.installmentGroups(
    card({ matched: 0, waiting: 0, divergences: [div('ONLY_PRUMO', 1, '2027-01', null, { total: 3, amountCents: 3333 }), div('ONLY_PRUMO', 2, '2027-02', null, { total: 3, amountCents: 3333 }), div('ONLY_PRUMO', 3, '2027-03', null, { total: 3, amountCents: 3334 })] }),
  );
  assert.deepEqual(g.map((x: Group) => [x.note, x.count]), [['Parcelas 1 a 3 de 3 · só no Prumo, o banco não tem (desde a fatura de janeiro de 2027)', 3]]);
});

check('installmentGroups: two identical purchases (same shop, amount and plan) are two lines, never "Parcelas 2 e 2"', () => {
  const g = C.installmentGroups(
    card({ matched: 0, waiting: 0, divergences: [div('ONLY_PRUMO', 2, '2027-01', null, { total: 3 }), div('ONLY_PRUMO', 2, '2027-01', null, { total: 3 }), div('ONLY_PRUMO', 3, '2027-02', null, { total: 3 })] }),
  );
  assert.deepEqual(
    g.map((x: Group) => x.note.split(' · ')[0]),
    ['Parcelas 2 e 3 de 3', 'Parcela 2/3'],
  );
});

check('installmentGroups: a different month missing one side does not break the Início; it reads as one side only', () => {
  const g = C.installmentGroups(card({ matched: 0, waiting: 0, divergences: [div('MONTH', 3, '2027-01', null), div('MONTH', 4, null, '2027-02')] }));
  assert.deepEqual(g.map((x: Group) => x.kind), ['ONLY_PRUMO', 'ONLY_BANK']);
  assert.doesNotThrow(() => H.warningStrips({ captures: 0, negativeDate: null, cards: [card({ matched: 0, waiting: 0, divergences: [div('MONTH', 3, '2027-01', null)] })] }));
});

check('installmentGroups / installmentSummary: no check (old server, blocked, unread) has no groups; the summary says why', () => {
  assert.deepEqual(C.installmentGroups(card(undefined)), []);
  assert.deepEqual(C.installmentGroups(card(null)), []);
  assert.deepEqual(C.installmentGroups({ prumoAccountId: 'x', accountName: 'X', blocked: 'vencida' }), []);
  assert.equal(C.installmentSummary(card(undefined)), null);
  assert.equal(C.installmentSummary(card(null)), 'O banco não respondeu sobre as parcelas agora; as faturas acima seguem conferidas.');
  assert.equal(C.installmentSummary(card({ matched: 1, waiting: 0, divergences: [] })), '1 parcela igual ao banco.');
  assert.equal(
    C.installmentSummary(card({ matched: 41, waiting: 2, divergences: [div('ONLY_BANK', 2, null, '2026-12')] })),
    '41 parcelas iguais ao banco · 2 aguardando o OFX da fatura aberta · 1 compra diferente.',
  );
  assert.equal(C.installmentSummary(card({ matched: 0, waiting: 0, divergences: [] })), 'Nenhuma parcela no período conferido.');
});

check('warningStrips: a strip per card with installments different from the bank, naming the first purchase and counting the rest', () => {
  const strips = H.warningStrips({
    captures: 0,
    negativeDate: null,
    cards: [card({ matched: 5, waiting: 0, divergences: [div('MONTH', 5, '2027-01', '2026-12'), div('ONLY_BANK', 2, null, '2026-12', { description: 'OUTRA LOJA', total: 3 })] })],
  });
  assert.equal(strips.length, 1);
  assert.equal(strips[0].id, 'installments:acc-card');
  assert.equal(strips[0].title, 'Cartão Exemplo: parcelas diferentes do banco');
  assert.equal(strips[0].subtitle, 'Loja Inventada: no Prumo um mês depois do banco · e mais 1');
  assert.equal(strips[0].to, '/app/credit-cards?card=acc-card');
});

check('warningStrips: no installment strip when everything matches, while waiting for the OFX, or when the bank did not answer', () => {
  for (const inst of [{ matched: 4, waiting: 2, divergences: [] }, null, undefined]) {
    assert.deepEqual(H.warningStrips({ captures: 0, negativeDate: null, cards: [card(inst)] }), []);
  }
});
