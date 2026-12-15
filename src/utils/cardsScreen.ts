/**
 * Presentation logic of the Cartões screen (P27 L8, specs/redesign-enxuto.md section 8). Pure: no React, so
 * tests/t84_cards_notices.mts runs it under tsx (CARDS_SCREEN_MODULE points it at a mutated copy).
 *
 * The screen has four blocks. What left it (limit and dates, the check with the bank, all the cards) is not deleted:
 * it lives in "Opções do cartão", the sheet the three-dot button opens.
 */

/** The ceiling of section 8 of the spec: Cartões went from eight blocks to four. */
export const CARDS_MAX_BLOCKS = 4;

export type CardsBlock = 'carousel' | 'invoice' | 'nextInvoices';

/**
 * The blocks to draw, in order: the carousel, then (with a card selected) the invoice and the chart of the invoices. P47
 * #03: the purchases open inside the invoice block ("N compras" beside "Pagar fatura").
 */
export function cardsBlocks(input: { hasSelected: boolean }): CardsBlock[] {
  const blocks: CardsBlock[] = ['carousel'];
  if (input.hasSelected) blocks.push('invoice', 'nextInvoices');
  return blocks.slice(0, CARDS_MAX_BLOCKS);
}

export type CardOptionsSection = 'actions' | 'limitDates' | 'bankCheck';

/**
 * What "Opções do cartão" holds, in order: the actions, the card's limit and dates, the check with the bank (the card
 * has an Open Finance link, with or without a difference) and the list of all the cards.
 */
export function cardOptionsSections(input: { hasSelected: boolean; hasLimits: boolean; hasBankLink: boolean }): CardOptionsSection[] {
  const sections: CardOptionsSection[] = ['actions'];
  if (input.hasSelected && input.hasLimits) sections.push('limitDates');
  if (input.hasSelected && input.hasBankLink) sections.push('bankCheck');
  return sections;
}
