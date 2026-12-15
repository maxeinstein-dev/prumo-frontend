import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { check, frontSrc } from './harness.mts';

// P27 L8 (specs/redesign-enxuto.md, sections 8, 9 and 11): Cartões with four blocks, one notice per card joining the
// bill and the installments, and where each kind of bank difference is shown. Invented values only.
// CARDS_SCREEN_MODULE and BANK_NOTICES_MODULE point to changed copies (bite-checks).
const cardsPath = process.env.CARDS_SCREEN_MODULE || frontSrc('utils/cardsScreen.ts');
const noticesPath = process.env.BANK_NOTICES_MODULE || frontSrc('utils/bankNotices.ts');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const S: any = await import(pathToFileURL(cardsPath).href);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const N: any = await import(pathToFileURL(noticesPath).href);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const H: any = await import(pathToFileURL(frontSrc('utils/homeMobile.ts')).href);

const read = (rel: string): string => readFileSync(frontSrc(rel), 'utf-8');

console.log('\n[cartoes] utils/cardsScreen.ts, utils/bankNotices.ts');

// ---- fixtures -------------------------------------------------------------------------------------------------

const bill = (dueDate: string, month: string | null, bankCents: number, prumoCents: number | null) => ({
  dueDate,
  month,
  bankCents,
  prumoCents,
  diffCents: prumoCents === null ? null : bankCents - prumoCents,
  state: 'paid',
});
const divergence = (over: Record<string, unknown> = {}) => ({
  kind: 'MONTH',
  description: 'Sofa Exemplo',
  number: 3,
  total: 10,
  amountCents: 15000,
  prumoMonth: '2026-12',
  bankMonth: '2026-11',
  transactionId: 't-1',
  ...over,
});
const card = (id: string, name: string, opts: { billDiff?: boolean; installments?: unknown } = {}) => ({
  prumoAccountId: id,
  accountName: name,
  blocked: null,
  card: { bankBalanceCents: 1, prumoBalanceCents: 1, bankLimitCents: 500000, bankAvailableCents: 250000, prumoLimitCents: 400000, closeDate: null, dueDate: null },
  bills: [opts.billDiff ? bill('2026-11-08', '2026-11', 123456, 120000) : bill('2026-11-08', '2026-11', 120000, 120000)],
  installments: opts.installments ?? { matched: 4, waiting: 0, divergences: [] },
});
const withInstallments = { matched: 1, waiting: 0, divergences: [divergence()] };

const gap = (id: string, name: string, diffCents: number, alert = true) => ({
  prumoAccountId: id,
  accountName: name,
  diffCents,
  estimated: false,
  alert,
});
const portfolio = (id: string) => ({
  prumoAccountId: id,
  accountName: 'Corretora Exemplo',
  blocked: null,
  stocks: [{ ticker: 'AAAA11', bankQuantity: 10, prumoQuantity: 8, bankCents: 1, prumoCents: 1, status: 'quantity' }],
});

// ---- Cartões: quatro blocos ------------------------------------------------------------------------------------

check('cardsBlocks: carousel, fatura do mês (with its purchases inside, P47 #03) and faturas, in this order', () => {
  assert.deepEqual(S.cardsBlocks({ hasSelected: true }), ['carousel', 'invoice', 'nextInvoices']);
});

check('cardsBlocks: with no card selected only the carousel is drawn', () => {
  assert.deepEqual(S.cardsBlocks({ hasSelected: false }), ['carousel']);
});

check('cardsBlocks: never more than four blocks (spec section 8)', () => {
  assert.equal(S.CARDS_MAX_BLOCKS, 4);
  for (const hasSelected of [true, false]) assert.ok(S.cardsBlocks({ hasSelected }).length <= S.CARDS_MAX_BLOCKS);
});

check('MobileCreditCards draws exactly the blocks of cardsBlocks, in order (data-block marks the top blocks)', () => {
  const source = read('components/credit-cards/MobileCreditCards.tsx');
  const found = [...source.matchAll(/data-block="([a-zA-Z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(found, S.cardsBlocks({ hasSelected: true }));
});

// ---- Opções do cartão ------------------------------------------------------------------------------------------

check('cardOptionsSections: the actions, then limit and dates and the check with the bank (no all-cards row, P32 L4)', () => {
  assert.deepEqual(S.cardOptionsSections({ hasSelected: true, hasLimits: true, hasBankLink: true }), ['actions', 'limitDates', 'bankCheck']);
});

check('cardOptionsSections: limit and dates need the figures; the check needs the Open Finance link', () => {
  assert.deepEqual(S.cardOptionsSections({ hasSelected: true, hasLimits: false, hasBankLink: false }), ['actions']);
  assert.deepEqual(S.cardOptionsSections({ hasSelected: false, hasLimits: false, hasBankLink: false }), ['actions']);
});

check('what left the screen is not deleted: limit and dates and the check are in Opções do cartão', () => {
  const sections = S.cardOptionsSections({ hasSelected: true, hasLimits: true, hasBankLink: true });
  for (const moved of ['limitDates', 'bankCheck']) assert.ok(sections.includes(moved), moved);
  assert.ok(!S.cardsBlocks({ hasSelected: true }).some((b: string) => sections.includes(b)));
});

check('MobileCreditCards puts the three sections in the options sheet, not on the screen', () => {
  const source = read('components/credit-cards/MobileCreditCards.tsx');
  const at = source.indexOf('function OptionsSheet');
  assert.ok(at > 0, 'OptionsSheet');
  const screen = source.slice(0, at);
  const sheet = source.slice(at);
  assert.ok(!screen.includes('<CardBankCheck') && !screen.includes("aria-label={cx('cardsLimitAndDates')}"), 'on the screen');
  assert.ok(sheet.includes('<CardBankCheck') && sheet.includes("aria-label={cx('cardsLimitAndDates')}"), 'in the sheet');
});

// ---- um aviso por cartão ---------------------------------------------------------------------------------------

check('cardNotices: a card with no difference has no notice', () => {
  assert.deepEqual(N.cardNotices([card('c1', 'Cartão Um')]), []);
  assert.deepEqual(N.cardNotices([{ prumoAccountId: 'c1', accountName: 'Cartão Um', blocked: 'vencida' }]), []);
  assert.deepEqual(N.cardNotices([]), []);
});

check('cardNotices: a bill that differs gives "Fatura diferente do banco"', () => {
  const [n] = N.cardNotices([card('c1', 'Cartão Um', { billDiff: true })]);
  assert.equal(n.cardId, 'c1');
  assert.equal(n.title, 'Fatura diferente do banco');
  assert.deepEqual(n.kinds, ['invoice']);
  assert.equal(n.detail, 'Fatura de novembro: o banco tem R$ 34,56 a mais que o Prumo');
});

check('cardNotices: installments that differ give "Parcelas diferentes do banco"', () => {
  const [n] = N.cardNotices([card('c1', 'Cartão Um', { installments: withInstallments })]);
  assert.equal(n.title, 'Parcelas diferentes do banco');
  assert.deepEqual(n.kinds, ['installments']);
  assert.equal(n.detail, 'Sofa Exemplo: no Prumo um mês depois do banco');
});

check('cardNotices: bill and installments of the same card are ONE notice, "Fatura e parcelas diferentes do banco"', () => {
  const notices = N.cardNotices([card('c1', 'Cartão Um', { billDiff: true, installments: withInstallments })]);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].title, 'Fatura e parcelas diferentes do banco');
  assert.deepEqual(notices[0].kinds, ['invoice', 'installments']);
  assert.equal(notices[0].detail, 'Fatura de novembro: o banco tem R$ 34,56 a mais que o Prumo');
});

check('cardNotices: one notice per divergent card, in the order of the cards', () => {
  const notices = N.cardNotices([
    card('c1', 'Cartão Um', { billDiff: true }),
    card('c2', 'Cartão Dois'),
    card('c3', 'Cartão Três', { installments: withInstallments }),
  ]);
  assert.deepEqual(notices.map((n: { cardId: string }) => n.cardId), ['c1', 'c3']);
});

check('cardsStrip: nothing when no card differs', () => {
  assert.equal(N.cardsStrip(N.cardNotices([card('c1', 'Cartão Um'), card('c2', 'Cartão Dois')]), 'c1'), null);
  assert.equal(N.cardsStrip([], null), null);
});

check('cardsStrip: one divergent card is the strip, with no "+N"', () => {
  const strip = N.cardsStrip(N.cardNotices([card('c1', 'Cartão Um', { billDiff: true })]), 'c1');
  assert.equal(strip.title, 'Cartão Um: fatura diferente do banco');
  assert.equal(strip.more, 0);
  assert.equal(strip.cardId, 'c1');
});

check('cardsStrip: two divergent cards are one strip with "+1"; the selected card comes first', () => {
  const notices = N.cardNotices([card('c1', 'Cartão Um', { billDiff: true }), card('c2', 'Cartão Dois', { installments: withInstallments })]);
  const onSecond = N.cardsStrip(notices, 'c2');
  assert.equal(onSecond.cardId, 'c2');
  assert.equal(onSecond.title, 'Cartão Dois: parcelas diferentes do banco');
  assert.equal(onSecond.more, 1);
  assert.equal(N.cardsStrip(notices, 'c1').cardId, 'c1');
});

check('cardsStrip: when the selected card is fine, the strip points at the first card that differs', () => {
  const notices = N.cardNotices([card('c1', 'Cartão Um'), card('c2', 'Cartão Dois', { billDiff: true, installments: withInstallments })]);
  const strip = N.cardsStrip(notices, 'c1');
  assert.equal(strip.cardId, 'c2');
  assert.equal(strip.title, 'Cartão Dois: fatura e parcelas diferentes do banco');
  assert.equal(strip.more, 0);
});

check('cardsStrip: "+N" counts the other divergent cards', () => {
  const cards = ['c1', 'c2', 'c3', 'c4'].map((id) => card(id, `Cartão ${id}`, { billDiff: true }));
  assert.equal(N.cardsStrip(N.cardNotices(cards), 'c3').more, 3);
});

// ---- saldo (Fluxo e Extrato) -----------------------------------------------------------------------------------

check('balanceNotice: nothing without a difference above the tolerance', () => {
  assert.equal(N.balanceNotice([]), null);
  assert.equal(N.balanceNotice([gap('a1', 'Conta Um', 1000, false)]), null);
});

check('balanceNotice: one strip at a time, the first account, with "+N" for the others', () => {
  const one = N.balanceNotice([gap('a1', 'Conta Um', 1000)]);
  assert.equal(one.title, 'Conta Um: saldo diferente do banco');
  assert.equal(one.subtitle, 'O banco tem R$ 10,00 a mais que o Prumo');
  assert.equal(one.more, 0);
  const two = N.balanceNotice([gap('a1', 'Conta Um', 1000), gap('a2', 'Conta Dois', -250)]);
  assert.equal(two.title, 'Conta Um: saldo diferente do banco');
  assert.equal(two.more, 1);
});

// ---- o lugar de cada aviso -------------------------------------------------------------------------------------

check('NOTICE_PLACE: each kind of difference has the screen the spec gives it (section 11)', () => {
  assert.deepEqual(N.NOTICE_PLACE, {
    invoice: ['cards'],
    installments: ['cards'],
    balance: ['cashFlow', 'extrato'],
    negativeDay: ['cashFlow'],
    portfolio: ['savings'],
  });
});

check('noticeScreens: no kind is on no screen and no kind is on a screen that is not its own', () => {
  for (const kind of N.NOTICE_KINDS) assert.ok(N.noticeScreens(kind).length > 0, kind);
  // A bill and installments are the card's; the balance is of the two screens it distorts; the rest has one screen.
  const cardsKinds = N.NOTICE_KINDS.filter((k: string) => N.noticeScreens(k).includes('cards'));
  assert.deepEqual(cardsKinds, ['invoice', 'installments']);
  const cashFlowKinds = N.NOTICE_KINDS.filter((k: string) => N.noticeScreens(k).includes('cashFlow'));
  assert.deepEqual(cashFlowKinds, ['balance', 'negativeDay']);
  const extratoKinds = N.NOTICE_KINDS.filter((k: string) => N.noticeScreens(k).includes('extrato'));
  assert.deepEqual(extratoKinds, ['balance']);
  const savingsKinds = N.NOTICE_KINDS.filter((k: string) => N.noticeScreens(k).includes('savings'));
  assert.deepEqual(savingsKinds, ['portfolio']);
});

check('screenNoticeKinds: with every kind of difference at once, each screen shows only its own kinds', () => {
  const input = {
    cards: [card('c1', 'Cartão Um', { billDiff: true, installments: withInstallments })],
    balances: [gap('a1', 'Conta Um', 1000)],
    portfolios: [portfolio('p1')],
    negativeDate: '2026-12-10',
    selectedCardId: 'c1',
  };
  assert.deepEqual(N.screenNoticeKinds('cards', input), ['invoice', 'installments']);
  assert.deepEqual(N.screenNoticeKinds('cashFlow', input), ['balance', 'negativeDay']);
  assert.deepEqual(N.screenNoticeKinds('extrato', input), ['balance']);
  assert.deepEqual(N.screenNoticeKinds('savings', input), ['portfolio']);
});

check('screenNoticeKinds: the balance never shows in Cartões, nor the card in Fluxo or Extrato', () => {
  const onlyBalance = { balances: [gap('a1', 'Conta Um', 1000)], cards: [], portfolios: [], negativeDate: null, selectedCardId: null };
  assert.deepEqual(N.screenNoticeKinds('cards', onlyBalance), []);
  const onlyCard = { balances: [], cards: [card('c1', 'Cartão Um', { billDiff: true })], portfolios: [], negativeDate: null, selectedCardId: 'c1' };
  for (const screen of ['cashFlow', 'extrato', 'savings']) assert.deepEqual(N.screenNoticeKinds(screen, onlyCard), [], screen);
});

check('screenNoticeKinds: without differences no screen has a notice', () => {
  const none = { cards: [card('c1', 'Cartão Um')], balances: [], portfolios: [], negativeDate: null, selectedCardId: 'c1' };
  for (const screen of ['cards', 'cashFlow', 'extrato', 'savings']) assert.deepEqual(N.screenNoticeKinds(screen, none), [], screen);
});

check('the Início keeps only the line of the total: one line for all the differences, the list behind it', () => {
  const strips = H.warningStrips({
    captures: 0,
    negativeDate: null,
    cards: [card('c1', 'Cartão Um', { billDiff: true, installments: withInstallments })],
    balances: [gap('a1', 'Conta Um', 1000)],
    portfolios: [portfolio('p1')],
  });
  const notice = H.homeNotice(strips);
  assert.equal(notice.title, '4 diferenças com o banco');
  assert.equal(notice.to, null);
  assert.equal(notice.items.length, 4);
  assert.equal((read('components/home/MobileHome.tsx').match(/data-testid="home-notice"/g) ?? []).length, 1);
});

// ---- the screens read only the data of their own kind (structural guard) -----------------------------------------

check('the files of each screen use only the Open Finance reads of the kinds placed on it', () => {
  const tokens: Record<string, string[]> = {
    invoice: ['useOpenFinanceCards'],
    installments: ['useOpenFinanceCards'],
    balance: ['useOpenFinanceBalances', 'BalanceNoticeStrip'],
    portfolio: ['useOpenFinancePortfolio'],
  };
  const files: Record<string, string[]> = {
    cards: ['components/credit-cards/MobileCreditCards.tsx'],
    cashFlow: ['components/cashflow/MobileCashFlow.tsx'],
    extrato: ['components/transactions/MobileExtrato.tsx'],
    savings: ['pages/Savings.tsx'],
  };
  for (const [screen, list] of Object.entries(files)) {
    const text = list.map(read).join('\n');
    for (const [kind, names] of Object.entries(tokens)) {
      const uses = names.some((name) => text.includes(name));
      const placed = N.noticeScreens(kind).includes(screen);
      assert.equal(uses, placed, `${screen} / ${kind}: uses ${uses}, placed ${placed}`);
    }
  }
});

check('Fluxo and Extrato draw the balance strip; Cartões no longer has a card strip at any width (P47 #03, #22)', () => {
  assert.ok(read('components/cashflow/MobileCashFlow.tsx').includes('<BalanceNoticeStrip'));
  assert.ok(read('components/transactions/MobileExtrato.tsx').includes('<BalanceNoticeStrip'));
  // The difference with the bank is told by the Início; the check stays in "Opções do cartão"
  assert.ok(!read('components/credit-cards/MobileCreditCards.tsx').includes('<CardsNoticeStrip'));
  assert.ok(!existsSync(frontSrc('components/credit-cards/CardsNoticeStrip.tsx')), 'the strip of Cartões was removed with the computer branch (P47 #22)');
});
