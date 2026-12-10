import { useCallback, useMemo, useState } from 'react';
import { useAccounts } from './api/useAccounts';
import { useEmployments } from './api/usePayroll';
import { useRecurringTransactions } from './api/useRecurringTransactions';
import { useTransactions } from './api/useTransactions';
import { AccountType, CategoryType } from '../lib/enums';
import { firstUseSteps, readCardDismissed, showFirstUse, writeCardDismissed, type FirstUseStep } from '../utils/firstUse';

/** The recurrences come as a list or wrapped in `{ data }` (the income screens read both). */
const listSize = (raw: unknown): number => (Array.isArray(raw) ? raw.length : Array.isArray((raw as { data?: unknown } | null)?.data) ? (raw as { data: unknown[] }).data.length : 0);

/**
 * P41 L2: the steps of "Comece por aqui" for the household, read from the lists the app already has: accounts and cards,
 * employments and income recurrences, and one expense. `steps` is null until every answer is in, and when one failed:
 * the block would be a guess ("no account") and could tell a user with data to start over.
 */
export function useFirstUse(householdId: string | null | undefined): { steps: FirstUseStep[] | null; dismissCard: () => void } {
  const id = householdId ?? '';
  const accounts = useAccounts({ householdId: id });
  const recurrences = useRecurringTransactions({ householdId: id, isActive: true, type: CategoryType.INCOME });
  const employments = useEmployments(householdId ?? undefined);
  const expenses = useTransactions({ householdId: householdId ?? undefined, type: CategoryType.EXPENSE, limit: 1 });
  const [dismissedNow, setDismissedNow] = useState(false);

  const dismissCard = useCallback(() => {
    if (id) writeCardDismissed(window.localStorage, id);
    setDismissedNow(true);
  }, [id]);

  const steps = useMemo(() => {
    const list = accounts.data?.accounts;
    // An employments request that fails (an older server, no payroll) only means "none from there": the recurrences still count.
    const employmentsKnown = employments.data !== undefined || employments.isError;
    if (!id || !list || !recurrences.data || !expenses.data || !employmentsKnown) return null;
    const active = list.filter((a) => a.isActive !== false);
    return firstUseSteps({
      accounts: active.filter((a) => a.type !== AccountType.CREDIT).length,
      cards: active.filter((a) => a.type === AccountType.CREDIT).length,
      income: listSize(recurrences.data) + (employments.data?.length ?? 0),
      expenses: expenses.data.data?.length ?? 0,
      cardDismissed: dismissedNow || readCardDismissed(window.localStorage, id),
    });
  }, [id, accounts.data, recurrences.data, employments.data, employments.isError, expenses.data, dismissedNow]);

  return { steps: steps && showFirstUse(steps) ? steps : null, dismissCard };
}
