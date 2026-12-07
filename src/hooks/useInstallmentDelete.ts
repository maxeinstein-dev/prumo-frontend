import { useCallback, useState } from 'react';
import { apiClient } from '../utils/api';
import { useToastContext } from '../context/ToastContext';
import { useI18n } from '../context/I18nContext';
import { deleteInstallmentScope, type InstallmentDeleteScope } from '../utils/installmentScreens';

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
}

type Page = { data: Array<{ id: string; installmentId?: string; installmentNumber?: number; date: string }>; pagination?: { hasMore?: boolean; nextCursor?: string | null } };

/**
 * Delete flow of an installment (P31 L4): `ask` opens the dialog, `run(scope)` deletes with the delete that already
 * exists, one call per installment. A failure in the middle says how many were deleted before it.
 */
export function useInstallmentDelete(args: { householdId?: string | null; deleteOne: (id: string) => Promise<unknown> }) {
  const { householdId, deleteOne } = args;
  const { success, error: showError } = useToastContext();
  const { t } = useI18n();
  const [target, setTarget] = useState<InstallmentDeleteTarget | null>(null);

  const ask = useCallback((transaction: InstallmentDeleteTarget) => setTarget(transaction), []);
  const close = useCallback(() => setTarget(null), []);

  const run = useCallback(async (scope: InstallmentDeleteScope) => {
    const current = target;
    if (!current?.id) return;
    try {
      const result = await deleteInstallmentScope({
        current: { ...current, id: current.id },
        scope,
        householdId: householdId ?? undefined,
        deleteOne,
        getPage: async (params) => {
          const response = (await apiClient.get<Page['data']>('/transactions', params)) as unknown as { data?: Page['data']; pagination?: Page['pagination'] };
          return { data: response.data ?? [], pagination: response.pagination };
        },
      });
      if (result.error) {
        const done = result.deleted.length;
        showError(done > 0 ? `${result.error.message} (${done} parcela${done === 1 ? '' : 's'} já excluída${done === 1 ? '' : 's'}).` : result.error.message);
      } else {
        success(t.transactionDeleted);
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : t.errorDeletingTransaction);
    }
  }, [target, householdId, deleteOne, showError, success, t]);

  return { target, ask, close, run };
}
