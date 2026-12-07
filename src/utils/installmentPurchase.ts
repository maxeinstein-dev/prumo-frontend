import { formatDateForAPI } from './format';

/**
 * Body of POST /transactions/installments (P31 L1). The form sends the TOTAL of the purchase, the number of installments
 * and the purchase day; the server divides the cents, dates the installments and lets the card's invoice window decide the
 * invoice of each one. Nothing here divides the amount, numbers an installment or moves a date.
 */
export interface InstallmentPurchaseBody {
  householdId?: string;
  accountId: string;
  categoryName: string;
  /** Total of the purchase, in reais with two decimals. */
  amount: number;
  installments: number;
  /** Purchase day, YYYY-MM-DD: the first installment is dated on it. */
  date: string;
  description?: string;
  notes?: string;
  /** Only for a bank account: on a credit card the installments are always paid (they take the limit). */
  paid?: boolean;
}

export function installmentPurchaseBody(input: {
  householdId?: string;
  accountId: string;
  categoryName: string;
  total: number;
  installments: number;
  date: Date | string;
  description?: string;
  notes?: string;
  paid?: boolean;
}): InstallmentPurchaseBody {
  return {
    ...(input.householdId && { householdId: input.householdId }),
    accountId: input.accountId,
    categoryName: input.categoryName,
    // Two decimals: the sum of floats like 0.1 + 0.2 must not reach the server as 0.30000000000000004
    amount: Math.round(input.total * 100) / 100,
    installments: input.installments,
    date: formatDateForAPI(input.date),
    description: input.description,
    ...(input.notes && { notes: input.notes }),
    ...(input.paid !== undefined && { paid: input.paid }),
  };
}
