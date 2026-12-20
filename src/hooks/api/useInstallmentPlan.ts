import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../utils/api';
import { installmentPlanBody, installmentPlanPath, type InstallmentPlanDto } from '../../utils/installmentPlan';

/**
 * P48 ticket 04: PUT /transactions/:id/installment-plan. `preview: true` answers the plan without writing (the form shows
 * it before saving); without it the purchase becomes the installments, and the statement, the cards and the balances
 * that read them are refreshed. P48 06: `acknowledgePaidInvoices` only on a save the user confirmed after the warning.
 * P50 14: `installmentAmountCents` (each installment as the bank charges it) and `acknowledgeTotalChange` (a change of the
 * total over the limit, confirmed).
 */
export function useInstallmentPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      transactionId,
      installments,
      preview,
      acknowledgePaidInvoices = false,
      installmentAmountCents,
      acknowledgeTotalChange = false,
    }: {
      transactionId: string;
      installments: number;
      preview: boolean;
      acknowledgePaidInvoices?: boolean;
      installmentAmountCents?: number | null;
      acknowledgeTotalChange?: boolean;
    }): Promise<InstallmentPlanDto> => {
      const response = await apiClient.put<InstallmentPlanDto>(
        installmentPlanPath(transactionId),
        installmentPlanBody(installments, preview, acknowledgePaidInvoices, { installmentAmountCents, acknowledgeTotalChange }),
      );
      return response.data!;
    },
    onSuccess: (_data, variables) => {
      if (variables.preview) return;
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
    },
  });
}
