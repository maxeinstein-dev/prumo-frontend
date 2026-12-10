import type { CaptureDraft, CaptureItem, ConfirmBody } from './captureInbox';
import { readingOf, type CardRule } from './captureReading';

/**
 * P38 L1: a capture that looks like a transaction already in the books. Before a capture is confirmed the app asks the
 * server for the transactions of the same account, amount and type on a day up to three away ("parece com Pizzaria de
 * 01/12") and the user chooses: "É o mesmo (ligar)" links the capture to it without writing a second transaction,
 * "É outro" confirms as usual. It warns and never blocks (decision 1 of P38): a search that fails is the same as none.
 */

/** A transaction the capture may repeat, as GET /captures/possible-matches sends it. */
export interface PossibleMatch {
  id: string;
  description: string | null;
  /** 'YYYY-MM-DD' */
  date: string;
  amount: number;
  type: 'INCOME' | 'EXPENSE';
  accountId: string;
  categoryName: string | null;
}

/** What the search asks: what the form is about to write. */
export interface MatchQuery {
  accountId: string;
  amount: number;
  date: string;
  type: 'INCOME' | 'EXPENSE';
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function queryOf(accountId: string, amount: number | null, date: string, type: string | null): MatchQuery | null {
  if (!accountId || (type !== 'INCOME' && type !== 'EXPENSE') || !DAY.test(date)) return null;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || Math.round(amount * 100) <= 0) return null;
  return { accountId, amount: Math.round(amount * 100) / 100, date, type };
}

/** The question of the form as it is now; null while it is not complete (no account yet: it runs when one is chosen). */
export function matchQueryOfDraft(draft: Pick<CaptureDraft, 'accountId' | 'date' | 'type'>, amount: number | null): MatchQuery | null {
  return queryOf(draft.accountId, amount, draft.date, draft.type);
}

/** The question of a one-tap body. */
export function matchQueryOfBody(body: Pick<ConfirmBody, 'accountId' | 'amount' | 'date' | 'type'>): MatchQuery | null {
  return queryOf(body.accountId, body.amount, body.date, body.type);
}

/** Changes whenever the question changes, so a hint the user waved away ("É outro") returns after an edit. */
export function matchSearchKey(query: MatchQuery | null): string {
  return query ? `${query.accountId}|${query.type}|${Math.round(query.amount * 100)}|${query.date}` : '';
}

/** What names the transaction in "parece com ...": its description, else its category (never empty text invented). */
export function matchTitle(match: Pick<PossibleMatch, 'description' | 'categoryName'>): string {
  return match.description?.trim() || match.categoryName?.trim() || '';
}

/**
 * True when a one-tap confirm must open the form instead (the form shows the match). `search` is injected so the rule is
 * testable; a search that fails answers false: the user is warned, never blocked.
 */
export async function hasPossibleMatch(
  search: (query: MatchQuery) => Promise<readonly PossibleMatch[]>,
  query: MatchQuery | null,
): Promise<boolean> {
  if (!query) return false;
  try {
    return (await search(query)).length > 0;
  } catch {
    return false;
  }
}

/**
 * "Lembrar o final 4321 neste cartão": offered when the notification names a card ending and the user chose the account by
 * hand (the server suggested none, or another one). Nothing to offer when the server already suggested that account.
 */
export function cardToRemember(item: CaptureItem, draft: Pick<CaptureDraft, 'accountId'>): CardRule | null {
  const last4 = readingOf(item).cardLast4;
  if (!last4 || !draft.accountId || draft.accountId === item.suggestion.accountId) return null;
  return { package: item.package, cardLast4: last4, accountId: draft.accountId };
}

/** What the user chose in the form that linking to an existing transaction will not apply. */
export type LinkLoss = 'split' | 'settlement' | 'category' | 'month';

/**
 * "Ligar" changes nothing in the existing transaction, so the split, the settlement, a category or a month that differ
 * from it are not applied. The form says so next to the hint (the button stays: the user may still want to link).
 */
export function linkLoses(
  form: { hasSplit: boolean; hasSettlement: boolean; categoryName: string; date: string },
  match: Pick<PossibleMatch, 'categoryName' | 'date'>,
): LinkLoss[] {
  const out: LinkLoss[] = [];
  if (form.hasSplit) out.push('split');
  if (form.hasSettlement) out.push('settlement');
  if (form.categoryName && match.categoryName && form.categoryName !== match.categoryName) out.push('category');
  if (DAY.test(form.date) && DAY.test(match.date) && form.date.slice(0, 7) !== match.date.slice(0, 7)) out.push('month');
  return out;
}
