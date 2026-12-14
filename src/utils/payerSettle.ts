/**
 * P44 L7, decision 5: the baixa of a pending occurrence that has a payer (`POST /transactions/:id/settle-payer`). The
 * payer of the recurrence is only the default: each month the user says who really paid.
 *   person  the person paid: the user's part (the expected amount) is recorded, no account, "I owe them";
 *   me      the user paid the WHOLE bill from an account: the total (suggested: twice the expected) and 50% "they owe me".
 * Pure: the dialog only draws these answers. Money is read by parseMoneyInput (the one reader of typed amounts).
 */
import { moneyFieldText } from './moneyField';
import { parseMoneyInput, moneyPlain } from './locale';
import { peopleTx } from './peopleTexts';

export type SettleChoice = 'person' | 'me';

export interface SettleDraft {
  choice: SettleChoice;
  amountText: string;
  accountId: string;
}

/** What "they owe me" is when I paid the whole bill: the server default. */
export const SETTLE_PERCENT = 50;

/** The total of the bill the expected amount stands for: the expected one is half of it (the user's part). */
export function suggestedTotalCents(plannedCents: number): number {
  return plannedCents * 2;
}

/** The amount the field opens with: the part for "person paid", the total (twice the expected) for "I paid". */
export function suggestedAmountText(choice: SettleChoice, planned: number): string {
  const cents = Math.round(planned * 100);
  return moneyFieldText(choice === 'me' ? suggestedTotalCents(cents) : cents);
}

export function initialSettleDraft(planned: number): SettleDraft {
  return { choice: 'person', amountText: suggestedAmountText('person', planned), accountId: '' };
}

/** Changing who paid brings the suggestion of that choice back (a part and a total are not the same number); the account stays. */
export function changeChoice(draft: SettleDraft, choice: SettleChoice, planned: number): SettleDraft {
  return { ...draft, choice, amountText: suggestedAmountText(choice, planned) };
}

export type SettleBodyResult =
  | { ok: true; body: { payer: SettleChoice; amount: number; accountId?: string } }
  | { ok: false; error: 'amount' | 'account' };

/** The body of the route, or what is missing. A person sends no account; the user's payment sends it. */
export function settleBody(draft: SettleDraft): SettleBodyResult {
  const amount = parseMoneyInput(draft.amountText);
  if (amount === null || amount <= 0) return { ok: false, error: 'amount' };
  if (draft.choice === 'me') {
    if (!draft.accountId) return { ok: false, error: 'account' };
    return { ok: true, body: { payer: 'me', amount, accountId: draft.accountId } };
  }
  return { ok: true, body: { payer: 'person', amount } };
}

/** What the baixa does, in one sentence (the dialog shows it before the button). */
export function settleSummary(o: { choice: SettleChoice; name: string; amountCents: number; accountName: string }): string {
  if (o.choice === 'person') {
    const part = moneyPlain(o.amountCents);
    return peopleTx('pplBaixaSumPerson', { name: o.name, part });
  }
  const theirs = Math.ceil((o.amountCents * SETTLE_PERCENT) / 100);
  return peopleTx('pplBaixaSumMe', { total: moneyPlain(o.amountCents), account: o.accountName, name: o.name, theirs: moneyPlain(theirs), percent: SETTLE_PERCENT });
}

/** An occurrence waiting for its baixa: pending and with a payer. */
export function isPayerPending(tx: { paid?: boolean; paidByPersonId?: string | null } | null | undefined): boolean {
  return !!tx && tx.paid === false && !!tx.paidByPersonId;
}
