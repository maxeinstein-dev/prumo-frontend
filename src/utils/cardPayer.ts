/**
 * The card's paying account (P30 L3). It is the card's "conta bancária vinculada" (`linkedAccountId`), now shown and
 * editable as "Conta que paga a fatura": the cash flow takes the invoice out of it on the due day, and the pay modal
 * starts with it. Pure: no React, so tests/t89_card_payer.mts runs it under tsx (CARD_PAYER_MODULE = a mutated copy).
 */

export const PAYING_ACCOUNT_LABEL = 'Conta que paga a fatura';
export const PAYING_ACCOUNT_HINT = 'A fatura sai desta conta no vencimento: o Fluxo e o "Pode gastar" descontam o valor dela.';
export const PAYING_ACCOUNT_NONE = 'Nenhuma';

export interface PayingAccountChoice {
  id: string;
  name: string;
  color?: string;
}

/** The accounts that can pay a card: any that is not a card (investments are no cash to pay with) and not the card itself. */
export function payingAccountOptions(
  accounts: ReadonlyArray<{ id?: string; name: string; type?: string; color?: string }>,
  cardId?: string,
): PayingAccountChoice[] {
  return accounts
    .filter((a): a is typeof a & { id: string } => !!a.id && a.id !== cardId && a.type !== 'CREDIT' && a.type !== 'INVESTMENT')
    .map((a) => ({ id: a.id, name: a.name, ...(a.color ? { color: a.color } : {}) }));
}

/**
 * The account the pay modal starts with: the card's paying account; without one, the account of the latest payment of
 * the invoice on screen (`payments`, most recent first); else none. An account that is no longer a choice is skipped.
 */
export function defaultPayingAccountId(
  card: { linkedAccountId?: string | null } | null | undefined,
  payments: ReadonlyArray<{ accountId?: string | null }>,
  options: ReadonlyArray<{ id: string }>,
): string {
  const allowed = new Set(options.map((o) => o.id));
  const linked = card?.linkedAccountId;
  if (linked && allowed.has(linked)) return linked;
  const last = payments[0]?.accountId;
  return last && allowed.has(last) ? last : '';
}

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

function previousMonthKey(key: string): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  return month === 1 ? `${String(year - 1).padStart(4, '0')}-12` : `${String(year).padStart(4, '0')}-${String(month - 1).padStart(2, '0')}`;
}

/**
 * The month "Faturas anteriores em aberto" leads to: the oldest open invoice of the card (`oldestOpenMonth` of the
 * invoice route) when it is older than the month on screen; otherwise the previous month.
 */
export function previousOpenMonthKey(selectedMonthKey: string, oldestOpenMonth: string | null | undefined): string {
  if (oldestOpenMonth && MONTH_KEY.test(oldestOpenMonth) && oldestOpenMonth < selectedMonthKey) return oldestOpenMonth;
  return previousMonthKey(selectedMonthKey);
}

/** The cards the Fluxo asks about: those with an unpaid invoice and no account to pay it, once each. */
export function payerChoiceCards(
  unassigned: ReadonlyArray<{ accountId: string; accountName: string; reason: string }>,
): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const u of unassigned) {
    if (u.reason === 'no_payer_account' && !seen.has(u.accountId)) seen.set(u.accountId, u.accountName);
  }
  return [...seen].map(([id, name]) => ({ id, name }));
}
