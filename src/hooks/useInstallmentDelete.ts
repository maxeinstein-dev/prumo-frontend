import { useCallback, useMemo, useState } from 'react';
import { useDeleteInstallmentSeries } from './api/useTransactions';
import { useToastContext } from '../context/ToastContext';
import { useI18n } from '../context/I18nContext';
import { closedInvoiceCounts, deleteInstallmentScope, type InstallmentDeleteScope } from '../utils/installmentScreens';
import { getErrorMessage } from '../utils/apiError';

/** The installment the delete dialog is about: what it shows and what is needed to find the rest of the purchase. */
export interface InstallmentDeleteTarget {
  id?: string;
  description: string;
  amount: number;
  date: string;
  accountId?: string;
  installmentId?: string;
  installmentNumber?: number;
  totalInstallments?: number;
  /** Effective closing day of the card: with it the dialog can tell which installments sit in closed invoices. */
  closingDay?: number | null;
}

/**
 * Delete flow of an installment (P31 L4b): `ask` opens the dialog, `run(scope)` deletes. One installment goes with the
 * plain delete; the following ones and the whole purchase go in ONE call to the series route (atomic on the server).
 */
export function useInstallmentDelete(args: { householdId?: string | null; deleteOne: (id: string) => Promise<unknown> }) {
  const { householdId, deleteOne } = args;
  const { mutateAsync: deleteSeries } = useDeleteInstallmentSeries();
  const { success, error: showError } = useToastContext();
  const { t } = useI18n();
  const [target, setTarget] = useState<InstallmentDeleteTarget | null>(null);

  // How many installments each option would delete that are already in a closed invoice (the dialog warns about them)
  const closedCounts = useMemo(() => {
    if (!target) return { following: 0, all: 0 };
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return closedInvoiceCounts({ date: target.date, number: target.installmentNumber, total: target.totalInstallments, closingDay: target.closingDay, today });
  }, [target]);

  const ask = useCallback((transaction: InstallmentDeleteTarget) => setTarget(transaction), []);
  const close = useCallback(() => setTarget(null), []);

  const run = useCallback(async (scope: InstallmentDeleteScope) => {
    const current = target;
    if (!current?.id) return;
    try {
      const result = await deleteInstallmentScope({
        current: { ...current, id: current.id },
        scope,
        deleteOne,
        deleteSeries: (installmentId, fromNumber) => deleteSeries({ installmentId, householdId, fromNumber }),
      });
      const failure = result.error;
      if (failure) showError(getErrorMessage(failure, t.errorDeletingTransaction));
      else success(t.transactionDeleted);
    } catch (err) {
      showError(getErrorMessage(err, t.errorDeletingTransaction));
    }
  }, [target, householdId, deleteOne, deleteSeries, showError, success, t]);

  return { target, ask, close, run, closedCounts };
}
