import { useCallback, useMemo, useState } from 'react';
import { useDeleteInstallmentSeries } from './api/useTransactions';
import { useToastContext } from '../context/ToastContext';
import { useI18n } from '../context/I18nContext';
import { closedInvoiceCounts, deleteInstallmentScope, type InstallmentDeleteScope, type InstallmentRefundsChoice } from '../utils/installmentScreens';
import { refundsCountOfDeleteRefusal } from '../utils/refundLink';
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
  /** P48 ticket 03: the purchase has linked refunds (the server's number, for the whole series): the dialog warns. */
  hasRefunds?: boolean;
}

/** P48 ticket 03: the server asked what to do with the refunds of the installments that go (409 with the count). */
export interface InstallmentRefundsQuestion {
  scope: InstallmentDeleteScope;
  count: number;
}

/**
 * Delete flow of an installment (P31 L4b): `ask` opens the dialog, `run(scope)` deletes. One installment goes with the
 * plain delete; the following ones and the whole purchase go in ONE call to the series route (atomic on the server).
 * P48 ticket 03: when the server refuses because refunds are linked to what goes (409 TRANSACTION_PURCHASE_HAS_REFUNDS),
 * `refundsQuestion` says how many; `answerRefunds(choice)` deletes again with "delete" or "keep" (same choice as ticket 02).
 */
export function useInstallmentDelete(args: {
  householdId?: string | null;
  deleteOne: (id: string, options?: { refunds: InstallmentRefundsChoice }) => Promise<unknown>;
}) {
  const { householdId, deleteOne } = args;
  const { mutateAsync: deleteSeries } = useDeleteInstallmentSeries();
  const { success, error: showError } = useToastContext();
  const { t } = useI18n();
  const [target, setTarget] = useState<InstallmentDeleteTarget | null>(null);
  const [refundsQuestion, setRefundsQuestion] = useState<(InstallmentRefundsQuestion & { target: InstallmentDeleteTarget }) | null>(null);

  // How many installments each option would delete that are already in a closed invoice (the dialog warns about them)
  const closedCounts = useMemo(() => {
    if (!target) return { following: 0, all: 0 };
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return closedInvoiceCounts({ date: target.date, number: target.installmentNumber, total: target.totalInstallments, closingDay: target.closingDay, today });
  }, [target]);

  const ask = useCallback((transaction: InstallmentDeleteTarget) => setTarget(transaction), []);
  const close = useCallback(() => setTarget(null), []);

  const runOn = useCallback(async (current: InstallmentDeleteTarget | null, scope: InstallmentDeleteScope, refunds?: InstallmentRefundsChoice) => {
    if (!current?.id) return;
    try {
      const result = await deleteInstallmentScope({
        current: { ...current, id: current.id },
        scope,
        deleteOne,
        deleteSeries: (installmentId, fromNumber, choice) => deleteSeries({ installmentId, householdId, fromNumber, refunds: choice }),
        refunds,
      });
      const failure = result.error;
      const count = refunds ? null : refundsCountOfDeleteRefusal(failure);
      if (count !== null) setRefundsQuestion({ scope, count, target: current });
      else if (failure) showError(getErrorMessage(failure, t.errorDeletingTransaction));
      else success(t.transactionDeleted);
    } catch (err) {
      showError(getErrorMessage(err, t.errorDeletingTransaction));
    }
  }, [householdId, deleteOne, deleteSeries, showError, success, t]);

  const run = useCallback((scope: InstallmentDeleteScope) => runOn(target, scope), [runOn, target]);
  const answerRefunds = useCallback(async (choice: InstallmentRefundsChoice) => {
    const question = refundsQuestion;
    setRefundsQuestion(null);
    if (question) await runOn(question.target, question.scope, choice);
  }, [refundsQuestion, runOn]);
  const dismissRefunds = useCallback(() => setRefundsQuestion(null), []);

  return { target, ask, close, run, closedCounts, refundsQuestion, answerRefunds, dismissRefunds };
}
