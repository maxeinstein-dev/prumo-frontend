/**
 * P44: an expense another person paid ("Quem pagou"). The expense has no account and the server keeps the share "I owe
 * them" (payer-expense.ts of the backend). Pure functions: who can be chosen, what the check says, the label of the
 * list, the body of the conversion route (PUT /transactions/:id/payer) and the text of its dry-run preview.
 */
import { peopleTx, type PeopleTextKey } from './peopleTexts';
import { withoutMe } from './defaultSplit';

export interface PayerPerson {
  id: string;
  name: string;
  isActive: boolean;
  isMe?: boolean;
}

/** What `PUT /transactions/:id/payer` answers (the dry run included). */
export interface PayerConversionPreview {
  dryRun: boolean;
  /** False when nothing had to change. */
  changed: boolean;
  accounts: Array<{ accountId: string; name: string; before: number; after: number }>;
  share: { personId: string; direction: 'I_OWE_THEM'; amount: number } | null;
}

/** The people the "Quem pagou" row offers: active, and never "you" (that is the "Eu" choice). */
export function payerChoices<P extends PayerPerson>(people: readonly P[]): P[] {
  return withoutMe(people).filter((p) => p.isActive);
}

/** The row exists only for an expense and when the household has at least one person who can pay. */
export function payerRowVisible(type: string, people: readonly PayerPerson[]): boolean {
  return type === 'EXPENSE' && payerChoices(people).length > 0;
}

/** The check before sending: "Pago por Ana, você deve Ana". */
export function payerSummaryText(name: string): string {
  return peopleTx('pplPaySummary', { name });
}

/** The line of a list: the account name, or "Paga por X" when a person paid (no account). */
export function rowAccountOrPayer(tx: { paidByPersonName?: string | null }, accountName: string | undefined): string | undefined {
  if (accountName) return accountName;
  return tx.paidByPersonName ? peopleTx('pplPayRowLabel', { name: tx.paidByPersonName }) : undefined;
}

/** The sentences of the preview: one per account that changes, or "Nenhum saldo muda." */
export function payerPreviewLines(preview: PayerConversionPreview, money: (value: number) => string): string[] {
  if (!preview.changed) return [];
  if (preview.accounts.length === 0) return [peopleTx('pplPayNoBalanceChange')];
  return preview.accounts.map((a) => peopleTx(a.after >= a.before ? 'pplPayBalanceBack' : 'pplPayBalanceDrops', { account: a.name, balance: money(a.after) }));
}

/** The body of the conversion: a person sends no account; "Eu" sends the account that paid. */
export function payerConversionBody(target: string | null, accountId: string | undefined, dryRun: boolean): { paidByPersonId: string | null; accountId?: string; dryRun?: true } {
  return {
    paidByPersonId: target,
    ...(target === null && accountId ? { accountId } : {}),
    ...(dryRun ? { dryRun: true as const } : {}),
  };
}

/** Whether a stored row may have its payer chosen: a plain expense, not an installment, refund, invoice payment, card purchase or split. */
export function payerEditable(
  tx: { type?: string; installmentId?: string; installmentNumber?: number; totalInstallments?: number; isRefund?: boolean; attachmentUrl?: string; isSplit?: boolean; paidByPersonId?: string; sourceRef?: string | null },
  accountType: string | undefined,
): boolean {
  if (tx.type !== 'EXPENSE') return false;
  if (tx.installmentId || tx.installmentNumber || tx.totalInstallments) return false;
  if (tx.isRefund || tx.attachmentUrl || tx.isSplit) return false;
  if (accountType === 'CREDIT') return false;
  if (payerFromBank(tx)) return false;
  return true;
}

/**
 * An expense that came from the bank or from a notification (ofx:, pluggy:, notif:): the money really left the account,
 * so the server never converts it (payer-conversion.ts, cameFromTheBank). The MaxFin spreadsheet (maxfin:) is the
 * user's own record and still converts. The screen hides "Quem pagou" and says why.
 */
export function payerFromBank(tx: { type?: string; sourceRef?: string | null }): boolean {
  return tx.type === 'EXPENSE' && !!tx.sourceRef && !tx.sourceRef.startsWith('maxfin:');
}

/** The refusals of PUT /transactions/:id/payer (payer-conversion.ts and payer-expense.ts of the backend) and their text. */
const PAYER_ERRORS: ReadonlyArray<[RegExp, PeopleTextKey]> = [
  [/came from the bank or from a notification/i, 'pplPayErrFromBank'],
  [/cannot go back to a credit card/i, 'pplPayErrBackToCard'],
  [/card purchase cannot be paid by another person/i, 'pplPayErrCard'],
  [/linked to a settlement/i, 'pplPayErrSettlement'],
  [/split of this expense|cannot also be split/i, 'pplPayErrSplit'],
  [/paid by another person cannot be an installment/i, 'pplPayErrInstallment'],
  [/paid by another person cannot be a refund/i, 'pplPayErrRefund'],
  [/invoice cannot be paid by another person|card invoice mark/i, 'pplPayErrInvoice'],
];

/**
 * The refusal of a payer change in the language of the app, from the API error; null when it is not one of them (the
 * screen shows the error's own text). Reads the server's sentence (`serverMessage`, P49 bridge until ticket 03 sends
 * PAYER_* codes); `message` is already the app's text.
 */
export function payerErrorText(err: unknown): string | null {
  const server = (err as { serverMessage?: unknown } | null)?.serverMessage;
  const message = typeof server === 'string' ? server : '';
  if (!message) return null;
  const hit = PAYER_ERRORS.find(([pattern]) => pattern.test(message));
  return hit ? peopleTx(hit[1]) : null;
}

/** Whether the choice differs from what is stored (`undefined`/null = "Eu"). */
export function payerChanged(stored: string | null | undefined, chosen: string | null): boolean {
  return (stored ?? null) !== chosen;
}

/** Going back to "Eu" from a person needs the account that paid. */
export function payerNeedsAccount(stored: string | null | undefined, chosen: string | null, accountId: string): boolean {
  return !!stored && chosen === null && !accountId;
}

/** The line of the list of recurrences: "Paga por Ana (padrão)"; null when no person is the default payer. */
export function recurringPayerLabel(r: { paidByPersonName?: string | null }): string | null {
  return r.paidByPersonName ? peopleTx('pplPayRowDefault', { name: r.paidByPersonName }) : null;
}

/** The line of an expense another person paid in the ledger of that person leads to the lançamento (the day, in the Extrato). */
export function payerLedgerLink(entry: { source?: string | null; transactionId: string | null; date: string }): string | null {
  if (entry.source !== 'payer' || !entry.transactionId) return null;
  return `/app/transactions?startDate=${entry.date}&endDate=${entry.date}`;
}
