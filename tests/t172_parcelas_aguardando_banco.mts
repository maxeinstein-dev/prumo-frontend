import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// Conferência de parcelas com o banco: compra recente de notificação que o banco ainda não trouxe vem em
// `installments.awaitingBank` (fora das divergências); o resumo do cartão diz "aguardando o banco" e o Início não avisa.
// Valores inventados.
const C_PATH = process.env.OPEN_FINANCE_CARDS_MODULE || frontSrc('utils/openFinanceCards.ts');
const H_PATH = process.env.HOME_MOBILE_MODULE || frontSrc('utils/homeMobile.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = await import(pathToFileURL(C_PATH).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(H_PATH).href);

const card = (installments: unknown) => ({
  prumoAccountId: 'acc-card',
  accountName: 'Cartão Exemplo',
  blocked: null,
  card: { bankBalanceCents: null, prumoBalanceCents: null, bankLimitCents: null, bankAvailableCents: null, prumoLimitCents: null, closeDate: null, dueDate: null },
  bills: [],
  installments,
});

console.log('\n[parcelas aguardando o banco] utils/openFinanceCards.ts');

check('installmentSummary: parcelas de compra recente ainda sem o banco aparecem como "aguardando o banco"', () => {
  assert.equal(
    C.installmentSummary(card({ matched: 5, waiting: 0, awaitingBank: 3, refunded: 0, divergences: [] })),
    '5 parcelas iguais ao banco · 3 aguardando o banco.',
  );
});

check('installmentSummary: servidor antigo (sem awaitingBank) e zero não mudam o resumo', () => {
  assert.equal(C.installmentSummary(card({ matched: 1, waiting: 0, divergences: [] })), '1 parcela igual ao banco.');
  assert.equal(C.installmentSummary(card({ matched: 1, waiting: 0, awaitingBank: 0, refunded: 0, divergences: [] })), '1 parcela igual ao banco.');
});

check('aguardando o banco não é divergência: nenhum grupo e nenhum aviso no Início', () => {
  const only = card({ matched: 0, waiting: 0, awaitingBank: 2, refunded: 0, divergences: [] });
  assert.deepEqual(C.installmentGroups(only), []);
  assert.deepEqual(H.warningStrips({ captures: 0, negativeDate: null, cards: [only] }), []);
});
