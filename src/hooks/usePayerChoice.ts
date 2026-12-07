import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToastContext } from '../context/ToastContext';
import { useDefaultHousehold } from './useDefaultHousehold';
import { useAccounts, useUpdateAccount } from './api/useAccounts';
import { payerChoiceCards, payingAccountOptions } from '../utils/cardPayer';
import type { CashFlowUnassignedInvoice } from '../utils/cashFlow';

/**
 * What the Fluxo needs to ask which account pays a card (P30 L3, decision 3): the cards with an invoice and no paying
 * account, the accounts that can pay, and the save, which writes the choice on the card (its `linkedAccountId`) and
 * refreshes the projection, so the invoice enters the balance and the question does not come back.
 */
export function usePayerChoice(unassigned: readonly CashFlowUnassignedInvoice[]) {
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
        success('Conta que paga a fatura salva.');
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Não foi possível salvar a conta.');
      } finally {
        setBusyCardId(null);
      }
    },
    [update, queryClient, success, showError],
  );

  return { cards, accounts, busyCardId, onChoose };
}
