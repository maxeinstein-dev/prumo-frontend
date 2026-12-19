/**
 * Pure logic of Settings > Open Finance (P25 L4): which Prumo account each Pluggy account feeds. No React, so
 * tests/t70_open_finance_links.mts runs it under tsx (OPEN_FINANCE_LINKS_MODULE points it at a mutated copy).
 *
 * GET /open-finance/links answers the items (Meu Pluggy connections) with their Pluggy accounts and the saved link of
 * each; PUT /open-finance/links REPLACES every account link of the household. So the body is built from the whole
 * picture: the choices on screen, plus the links of items Pluggy could not read this time (their accounts are not on
 * screen, and a save must never drop them). Links to accounts Pluggy no longer lists, on an item it did read, are
 * dropped: that account is gone (e.g. the item was renewed with new ids).
 */
import { investTx } from './investTexts';
import { accountLabels } from './accountLabels';
import { isShowableCode } from './apiError';
import { errorText, errorTextKey } from './errorTexts';
import { dayMonth } from './locale';

export interface PluggyLinkAccount {
  id: string;
  itemId: string;
  /** 'BANK' | 'CREDIT' */
  type: string;
  subtype: string | null;
  name: string;
  marketingName: string | null;
  number: string | null;
  balance: number | null;
  currencyCode: string;
  /** Prumo account fed by this Pluggy account; null = ignored. */
  accountId: string | null;
}

export interface LinksItem {
  itemId: string;
  error: string | null;
  accounts: PluggyLinkAccount[];
  orphanLinks: Array<{ pluggyAccountId: string; accountId: string | null }>;
  /** Last successful import of this connection (ISO); null = not yet. */
  lastSyncAt?: string | null;
  /** Why the last import could not read it, as the server wrote it (log text: Portuguese, or Pluggy's English sentence).
   * Only says that there is an error: the screen never shows it (lastErrorText; the guard of t203). */
  lastError?: string | null;
  /** P49 ticket 21: the code of lastError (catalog of the backend); the screen shows its text, never lastError. */
  lastErrorCode?: string | null;
  /** P50 08: when the bank data of this connection was last updated at Pluggy (ISO); absent from an older server. */
  bankUpdatedAt?: string | null;
}

export interface PrumoAccount {
  id: string;
  name: string;
  type: string;
  isActive?: boolean;
  createdAt?: string | Date | null;
}

/** Pluggy account id -> Prumo account id, '' when ignored. Only the accounts shown on screen. */
export type LinksDraft = Record<string, string>;

export interface LinkInput {
  pluggyItemId: string;
  pluggyAccountId: string;
  accountId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function draftFromItems(items: readonly LinksItem[]): LinksDraft {
  const draft: LinksDraft = {};
  for (const item of items) for (const account of item.accounts) draft[account.id] = account.accountId ?? '';
  return draft;
}

export function isDraftChanged(draft: LinksDraft, items: readonly LinksItem[]): boolean {
  const saved = draftFromItems(items);
  return Object.keys(saved).some((id) => (draft[id] ?? '') !== saved[id]);
}

/** The Prumo accounts a Pluggy account may feed: a card only a credit card; a bank account any other active account. */
export function accountOptionsFor(
  account: Pick<PluggyLinkAccount, 'type'>,
  prumo: readonly PrumoAccount[],
): Array<{ value: string; label: string }> {
  const active = prumo.filter((a) => a.isActive !== false);
  const labels = accountLabels(active);
  const fits = active.filter((a) => (account.type === 'CREDIT' ? a.type === 'CREDIT' : a.type !== 'CREDIT'));
  return fits.map((a) => ({ value: a.id, label: labels.get(a.id) ?? a.name }));
}

/** Links of items Pluggy could not read this time: kept as they are by any save. */
function keptLinks(items: readonly LinksItem[]): LinkInput[] {
  return items
    .filter((item) => item.error !== null)
    .flatMap((item) =>
      item.orphanLinks
        .filter((link) => link.accountId)
        .map((link) => ({ pluggyItemId: item.itemId, pluggyAccountId: link.pluggyAccountId, accountId: link.accountId! })),
    );
}

export function buildLinksBody(draft: LinksDraft, items: readonly LinksItem[]): { links: LinkInput[] } {
  const chosen: LinkInput[] = [];
  for (const item of items) {
    for (const account of item.accounts) {
      const accountId = (draft[account.id] ?? '').trim();
      if (accountId) chosen.push({ pluggyItemId: item.itemId, pluggyAccountId: account.id, accountId });
    }
  }
  return { links: [...chosen, ...keptLinks(items)] };
}

/** The first Prumo account that would be fed by two Pluggy accounts (the server refuses it), or null. */
export function duplicateChoice(draft: LinksDraft, items: readonly LinksItem[]): string | null {
  const seen = new Set<string>();
  for (const link of buildLinksBody(draft, items).links) {
    if (seen.has(link.accountId)) return link.accountId;
    seen.add(link.accountId);
  }
  return null;
}

/** An item id pasted from the Meu Pluggy dashboard: a uuid, trimmed and lowercased; null when it is not one. */
export function normalizeItemId(text: string): string | null {
  const id = text.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

/** Title of a connection: the bank's name from its accounts (the bank account's marketing name first). */
export function itemTitle(item: Pick<LinksItem, 'itemId' | 'accounts'>): string {
  const bank = item.accounts.find((a) => a.type === 'BANK') ?? item.accounts[0];
  const name = (bank?.marketingName || bank?.name || '').trim();
  return name || investTx('invConnectionName', { id: item.itemId.slice(0, 8) });
}

/** "Conta final 00000-1" / "Cartão de crédito final 1234". */
export function pluggyAccountLabel(account: Pick<PluggyLinkAccount, 'type' | 'number'>): string {
  const kind = account.type === 'CREDIT' ? investTx('invCreditCard') : investTx('invAccountWord');
  const number = (account.number ?? '').trim();
  return number ? investTx('invKindEnding', { kind: kind, number: number.slice(-8) }) : kind;
}

/**
 * The reason of the last import of a connection on the screen (P49 ticket 21): the app's text of `lastErrorCode`; with no
 * code (an older server, a text the server does not know) the screen's own sentence. Never `lastError`, the server's text.
 * null when the last import read the connection.
 */
export function lastErrorText(item: { lastError?: string | null; lastErrorCode?: string | null }): string | null {
  const code = item.lastErrorCode;
  if (!item.lastError && !code) return null;
  const key = isShowableCode(code) ? errorTextKey(`err_${code}`) : null;
  return key ? errorText(key) : investTx('invOfLastErrorGeneric');
}

/**
 * P50 08: when the bank data of a connection was last updated, in the device's time: "Dado do banco de hoje, 09:12",
 * "de ontem, 21:05" or "de 16/12, 08:00". null when the server does not send it (then the screen shows nothing).
 */
export function bankDataText(bankUpdatedAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!bankUpdatedAt) return null;
  const date = new Date(bankUpdatedAt);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return investTx('invOfBankDataToday', { time });
  if (dayKey(date) === dayKey(yesterday)) return investTx('invOfBankDataYesterday', { time });
  return investTx('invOfBankDataOn', { date: dayMonth(dayKey(date)), time });
}
