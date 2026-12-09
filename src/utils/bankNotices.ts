/**
 * Where each notice about a number different from the bank's is shown (P27 L8, specs/redesign-enxuto.md section 11).
 * Pure: no React, so tests/t84_cards_notices.mts runs it under tsx (BANK_NOTICES_MODULE points it at a mutated copy).
 *
 * A difference is shown on the screen whose number it distorts, once, and the Início keeps only the line of the total
 * (homeNotice). The strips of one kind come one at a time, with "+N" when there are more.
 */
import { importTx } from './importTexts';
import { billDiffText, billLabel, cardMismatches, installmentGroups, type CardCheck } from './openFinanceCards';
import { portfolioMismatches, type PortfolioCheck } from './openFinancePortfolio';
import { warningStrips, type BalanceGap } from './homeMobile';

export type NoticeKind = 'invoice' | 'installments' | 'balance' | 'negativeDay' | 'portfolio';
export type NoticeScreen = 'cards' | 'cashFlow' | 'extrato' | 'savings';

export const NOTICE_KINDS: readonly NoticeKind[] = ['invoice', 'installments', 'balance', 'negativeDay', 'portfolio'];

/**
 * The screen of each kind. A balance is in two screens because it is the number of both (Fluxo and Extrato, section 9
 * of the spec); every other kind has one. The Início is not here: it shows the line of the total, never the notice.
 */
export const NOTICE_PLACE: Readonly<Record<NoticeKind, readonly NoticeScreen[]>> = {
  invoice: ['cards'],
  installments: ['cards'],
  balance: ['cashFlow', 'extrato'],
  negativeDay: ['cashFlow'],
  portfolio: ['savings'],
};

export function noticeScreens(kind: NoticeKind): readonly NoticeScreen[] {
  return NOTICE_PLACE[kind];
}

/* ---------- Cartões: one notice per card ---------- */

export interface CardNotice {
  cardId: string;
  cardName: string;
  kinds: Array<'invoice' | 'installments'>;
  /** "Fatura e parcelas diferentes do banco" */
  title: string;
  /** The first difference, in words. */
  detail: string;
}

const CARD_TITLE = {
  get invoice() {
    return importTx('impNoticeCardInvoice');
  },
  get installments() {
    return importTx('impNoticeCardInstallments');
  },
  get both() {
    return importTx('impNoticeCardBoth');
  },
};

/** One notice per card that differs, in the order of the cards: the bill and the installments of a card are joined. */
export function cardNotices(checks: readonly CardCheck[]): CardNotice[] {
  const notices: CardNotice[] = [];
  for (const check of checks) {
    const bills = cardMismatches(check);
    const groups = installmentGroups(check);
    if (bills.length === 0 && groups.length === 0) continue;
    const kinds: CardNotice['kinds'] = [];
    if (bills.length > 0) kinds.push('invoice');
    if (groups.length > 0) kinds.push('installments');
    const detail =
      bills.length > 0 ? `${billLabel(bills[0])}: ${billDiffText(bills[0].diffCents!)}` : `${groups[0].title}: ${groups[0].short}`;
    notices.push({
      cardId: check.prumoAccountId,
      cardName: check.accountName,
      kinds,
      title: kinds.length === 2 ? CARD_TITLE.both : bills.length > 0 ? CARD_TITLE.invoice : CARD_TITLE.installments,
      detail,
    });
  }
  return notices;
}

export interface NoticeStrip {
  title: string;
  subtitle: string;
  /** How many more notices of the same kind there are ("+N"). */
  more: number;
}

export interface CardsStrip extends NoticeStrip {
  cardId: string;
  kinds: CardNotice['kinds'];
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The strip of Cartões: the selected card when it differs, else the first that does; "+N" for the other cards. */
export function cardsStrip(notices: readonly CardNotice[], selectedCardId: string | null | undefined): CardsStrip | null {
  if (notices.length === 0) return null;
  const main = notices.find((n) => n.cardId === selectedCardId) ?? notices[0];
  return {
    cardId: main.cardId,
    kinds: main.kinds,
    title: `${main.cardName}: ${lowerFirst(main.title)}`,
    subtitle: main.detail,
    more: notices.length - 1,
  };
}

/* ---------- Fluxo and Extrato: the balance ---------- */

/** The balance of an account different from the bank's: one strip, the first account, "+N" for the others. */
export function balanceNotice(gaps: readonly BalanceGap[]): NoticeStrip | null {
  const strips = warningStrips({ captures: 0, negativeDate: null, balances: gaps });
  if (strips.length === 0) return null;
  return { title: strips[0].title, subtitle: strips[0].subtitle, more: strips.length - 1 };
}

/* ---------- the map in use ---------- */

export interface NoticeInput {
  cards?: readonly CardCheck[];
  balances?: readonly BalanceGap[];
  portfolios?: readonly PortfolioCheck[];
  negativeDate?: string | null;
  selectedCardId?: string | null;
}

/** The kinds a screen draws for this data, in order. The screens read the same functions, so this is what is on them. */
export function screenNoticeKinds(screen: NoticeScreen, input: NoticeInput): NoticeKind[] {
  const kinds: NoticeKind[] = [];
  if (screen === 'cards') {
    const strip = cardsStrip(cardNotices(input.cards ?? []), input.selectedCardId);
    if (strip) kinds.push(...strip.kinds);
  }
  if ((screen === 'cashFlow' || screen === 'extrato') && balanceNotice(input.balances ?? [])) kinds.push('balance');
  if (screen === 'cashFlow' && input.negativeDate) kinds.push('negativeDay');
  if (screen === 'savings' && (input.portfolios ?? []).some((p) => portfolioMismatches(p).length > 0)) kinds.push('portfolio');
  return kinds;
}
