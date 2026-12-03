import { effectiveClosingDay } from './closingDay';
import { addMonthKey, invoiceMemo, openInvoiceMonthKey, openingInvoiceMonth, type InvoiceMemoInput } from './cardsMobile';

/**
 * What to fetch in the background so the Cartões screen has a saved copy (utils/offlineCache.ts) even when only the
 * Início was opened: for each card, the open invoice, the one before and the one after (25 rows each: as far back as
 * forward), the two peeks of 1 row the screen reads to pick the invoice it opens (without them it would wait offline),
 * and the "próximas faturas" of the mobile screen (6 months). Same parameters as pages/CreditCards.tsx and MobileCreditCards.tsx, so the keys
 * match. Pure; covered by tests/t87_offline_cache.mts.
 */

export interface PrefetchCard {
  id?: string;
  type?: string;
  closingDay?: number | null;
  dueDay?: number | null;
}

export type CardPrefetch =
  | { kind: 'invoice'; accountId: string; month: string; limit: number }
  | { kind: 'commitment'; accountId: string; months: number };

/** Rows of the invoice the Cartões screen opens, and of the two invoices it peeks at. */
const OPEN_LIMIT = 25;
const PEEK_LIMIT = 1;
const COMMITMENT_MONTHS = 6;

export function cardPrefetchPlan(accounts: readonly PrefetchCard[], today: string): CardPrefetch[] {
  const plan: CardPrefetch[] = [];
  for (const card of accounts) {
    if (card.type !== 'CREDIT' || !card.id) continue;
    const open = openInvoiceMonthKey(today, effectiveClosingDay(card));
    const before1 = addMonthKey(open, -1);
    const before2 = addMonthKey(open, -2);
    plan.push(
      { kind: 'invoice', accountId: card.id, month: open, limit: OPEN_LIMIT },
      { kind: 'invoice', accountId: card.id, month: before1, limit: OPEN_LIMIT },
      { kind: 'invoice', accountId: card.id, month: addMonthKey(open, 1), limit: OPEN_LIMIT },
      { kind: 'invoice', accountId: card.id, month: before1, limit: PEEK_LIMIT },
      { kind: 'invoice', accountId: card.id, month: before2, limit: PEEK_LIMIT },
      { kind: 'commitment', accountId: card.id, months: COMMITMENT_MONTHS },
    );
  }
  return plan;
}

/**
 * The invoice the Cartões screen will open for this card (same rule as the screen: the oldest closed invoice still owed
 * among the two before the open one), when it is outside the plan above (two months back). `peek` gives the answer of a
 * peeked invoice (the `data` of the 1-row query), or null when it is not known. Null when nothing more is needed.
 */
export function openingInvoicePrefetch(
  card: PrefetchCard,
  today: string,
  peek: (monthKey: string) => InvoiceMemoInput | null | undefined,
): CardPrefetch | null {
  if (card.type !== 'CREDIT' || !card.id) return null;
  const closingDay = effectiveClosingDay(card);
  const open = openInvoiceMonthKey(today, closingDay);
  const { monthKey } = openingInvoiceMonth({ today, closingDay, statusOf: (key) => invoiceMemo(peek(key)) });
  const planned = [addMonthKey(open, -1), open, addMonthKey(open, 1)];
  return planned.includes(monthKey) ? null : { kind: 'invoice', accountId: card.id, month: monthKey, limit: OPEN_LIMIT };
}
