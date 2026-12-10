/**
 * P41 L2, first use: the "Comece por aqui" block of the Início (an account, a card, an income and the first expense) and
 * the start card of an empty Economias. Pure: the screens read the account's data and hand the counts here.
 */

export type FirstUseStepId = 'account' | 'card' | 'income' | 'expense';

export interface FirstUseInput {
  /** Accounts that are not cards. */
  accounts: number;
  cards: number;
  /** Employments plus active income recurrences. */
  income: number;
  /** Expenses ever posted (one is enough). */
  expenses: number;
  /** "Não uso cartão" was chosen for this household. */
  cardDismissed: boolean;
}

export interface FirstUseStep {
  id: FirstUseStepId;
  done: boolean;
  /** The registration the button opens: the page, with ?new=1 so it opens its form. */
  to: string;
}

/** The query flag that makes a page open its "new" form when it is reached from the guide. */
export const NEW_FLAG = 'new';

const TARGETS: Record<FirstUseStepId, string> = {
  account: '/app/accounts',
  card: '/app/credit-cards',
  income: '/app/income',
  expense: '/app/transactions',
};

export function firstUseSteps(input: FirstUseInput): FirstUseStep[] {
  const done: Record<FirstUseStepId, boolean> = {
    account: input.accounts > 0,
    card: input.cards > 0 || input.cardDismissed,
    income: input.income > 0,
    expense: input.expenses > 0,
  };
  return (['account', 'card', 'income', 'expense'] as const).map((id) => ({ id, done: done[id], to: `${TARGETS[id]}?${NEW_FLAG}=1` }));
}

/** The block stays while any step is missing and goes away by itself when all four are done. */
export function showFirstUse(steps: readonly FirstUseStep[]): boolean {
  return steps.some((s) => !s.done);
}

/** True when a query string carries `new=1`. */
export function wantsNew(search: string): boolean {
  return new URLSearchParams(search).get(NEW_FLAG) === '1';
}

/**
 * Reads `?new=1` from the address bar once and takes it out, so a reload or the back button does not reopen the form.
 * Returns whether the flag was there.
 */
export function consumeNewFlag(): boolean {
  if (typeof window === 'undefined' || !wantsNew(window.location.search)) return false;
  const params = new URLSearchParams(window.location.search);
  params.delete(NEW_FLAG);
  const query = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  return true;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const cardKey = (householdId: string): string => `firstUse.noCard.${householdId}`;

/** "Não uso cartão" for this household; a blocked storage reads as "not chosen". */
export function readCardDismissed(storage: StorageLike, householdId: string): boolean {
  try {
    return storage.getItem(cardKey(householdId)) === '1';
  } catch {
    return false;
  }
}

export function writeCardDismissed(storage: StorageLike, householdId: string): void {
  try {
    storage.setItem(cardKey(householdId), '1');
  } catch {
    // a blocked storage only means the choice is not kept across visits
  }
}

/** An Economias with nothing yet: no goal for the month, no goals, no investments, no other assets. */
export function savingsIsEmpty(data: {
  savings: { savedCents: number; goalCents: number | null };
  accumulated: { goals: { count: number; cents: number }; investments: { cents: number }; otherAssets: { cents: number } };
}): boolean {
  return (
    (data.savings.goalCents === null || data.savings.goalCents <= 0) &&
    data.savings.savedCents === 0 &&
    data.accumulated.goals.count === 0 &&
    data.accumulated.goals.cents === 0 &&
    data.accumulated.investments.cents === 0 &&
    data.accumulated.otherAssets.cents === 0
  );
}
