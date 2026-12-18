import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToastContext } from '../context/ToastContext';
import { getErrorMessage } from '../utils/apiError';
import { useDefaultHousehold } from './useDefaultHousehold';
import { useAccounts, useUpdateAccount } from './api/useAccounts';
import { usePeopleTx } from '../utils/peopleTexts';
import { payerChoiceCards, payingAccountOptions } from '../utils/cardPayer';
import type { CashFlowUnassignedInvoice } from '../utils/cashFlow';

/**
 * What the Fluxo needs to ask which account pays a card (P30 L3, decision 3): the cards with an invoice and no paying
 * account, the accounts that can pay, and the save, which writes the choice on the card (its `linkedAccountId`) and
 * refreshes the projection, so the invoice enters the balance and the question does not come back.
 */
export function usePayerChoice(unassigned: readonly CashFlowUnassignedInvoice[]) {
  const tx = usePeopleTx();
  const { householdId } = useDefaultHousehold();
  const accountsQuery = useAccounts({ householdId: householdId ?? '' });
  const update = useUpdateAccount();
  const queryClient = useQueryClient();
  const { success, error: showError } = useToastContext();
  const [busyCardId, setBusyCardId] = useState<string | null>(null);

  const cards = useMemo(() => payerChoiceCards(unassigned), [unassigned]);
  const accounts = useMemo(() => payingAccountOptions(accountsQuery.data?.accounts ?? []), [accountsQuery.data]);

  const onChoose = useCallback(
    async (cardId: string, accountId: string) => {
      setBusyCardId(cardId);
      try {
        await update.mutateAsync({ id: cardId, linkedAccountId: accountId });
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        success(tx('pplPayerSaved'));
      } catch (err) {
        showError(getErrorMessage(err, tx('pplPayerErr')));
      } finally {
        setBusyCardId(null);
      }
    },
    [update, queryClient, success, showError, tx],
  );

  return { cards, accounts, busyCardId, onChoose };
}
