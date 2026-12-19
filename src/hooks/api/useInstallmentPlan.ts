import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../utils/api';
import { installmentPlanBody, installmentPlanPath, type InstallmentPlanDto } from '../../utils/installmentPlan';

/**
 * P48 ticket 04: PUT /transactions/:id/installment-plan. `preview: true` answers the plan without writing (the form shows
 * it before saving); without it the purchase becomes the installments, and the statement, the cards and the balances
 * that read them are refreshed.
 */
export function useInstallmentPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ transactionId, installments, preview }: { transactionId: string; installments: number; preview: boolean }): Promise<InstallmentPlanDto> => {
      const response = await apiClient.put<InstallmentPlanDto>(installmentPlanPath(transactionId), installmentPlanBody(installments, preview));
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
