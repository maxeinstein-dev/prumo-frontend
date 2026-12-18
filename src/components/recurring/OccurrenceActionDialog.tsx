import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, SkipForward, X } from 'lucide-react';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useCurrency } from '../../context/CurrencyContext';
import { useToastContext } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/format';
import { useAppTx } from '../../utils/appTexts';
import { useLinkOccurrenceTransaction, useOccurrenceCandidates, usePayNextOccurrence, useSkipOccurrence } from '../../hooks/api/useRecurringTransactions';
import { candidateLine, dayWithYear, nextOccurrenceAfter, skipConfirmText } from '../../utils/recurrenceOccurrence';
import { recurringFailureText } from '../../utils/recurringFailure';

/**
 * P34 L3: the two actions on ONE occurrence of a recurrence, from Recorrentes and from "Contas do mês".
 *  - "Já paguei": pick the entry that already is this occurrence (the short list the server's rule suggests), or launch it
 *    now with the planned amount.
 *  - "Pular este mês": the service did not charge; the recurrence moves on and no entry is created.
 * The routes act on the NEXT occurrence of the recurrence, so the caller only offers them for that one.
 */
export interface OccurrenceTarget {
  kind: 'paid' | 'skip';
  recurringId: string;
  description: string;
  /** 'YYYY-MM-DD' of the occurrence (the recurrence's next run). */
  dueDate: string;
  frequency: string;
  /** Day of month the recurrence is anchored to (the day of its start date), for the next date of a monthly one. */
  anchorDay?: number;
  /** What the occurrence is expected to cost, for "Lançar agora". */
  plannedAmount: number;
}

interface Props {
  target: OccurrenceTarget | null;
  onClose: () => void;
}

const panel = 'relative w-full sm:w-96 max-w-md p-5 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800';
const ghostButton = 'px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-md hover:opacity-70 transition-opacity disabled:opacity-50';
const mainButton = 'px-4 py-2.5 text-sm font-light tracking-tight text-white bg-blue-600 dark:bg-blue-500 border border-blue-600 dark:border-blue-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50';

const OccurrenceActionDialog = ({ target, onClose }: Props) => {
  const { baseCurrency } = useCurrency();
  const { success, error: showError } = useToastContext();
  const tx = useAppTx();
  const open = target !== null;
  useBackLayer(open, onClose);
  const [failure, setFailure] = useState<string | null>(null);
  const candidates = useOccurrenceCandidates(open && target.kind === 'paid' ? target.recurringId : null);
  const link = useLinkOccurrenceTransaction();
  const skip = useSkipOccurrence();
  const payNow = usePayNextOccurrence();
  const busy = link.isPending || skip.isPending || payNow.isPending;

  useEffect(() => {
    setFailure(null);
  }, [target?.recurringId, target?.kind]);

  useEffect(() => {
    if (!open) return undefined;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = original;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!target) return null;
  const money = (value: number) => formatCurrency(value, baseCurrency);
  const nextDay = nextOccurrenceAfter(target.dueDate, target.frequency, target.anchorDay);
  const errorText = (err: unknown): string => recurringFailureText(err, tx('appOccFailGeneric'));

  const run = async (action: () => Promise<string>) => {
    setFailure(null);
    try {
      success(await action());
      onClose();
    } catch (err) {
      const message = errorText(err);
      setFailure(message);
      showError(message);
    }
  };

  const linkTo = (transactionId: string) =>
    run(async () => {
      const result = await link.mutateAsync({ recurringId: target.recurringId, transactionId });
      return tx('appOccLinkedToast', { description: target.description, date: dayWithYear(result.nextRunAt) });
    });
  const launchNow = () =>
    run(async () => {
      await payNow.mutateAsync({ recurringId: target.recurringId });
      return tx('appOccPaidToast', { description: target.description });
    });
  const skipIt = () =>
    run(async () => {
      const result = await skip.mutateAsync({ recurringId: target.recurringId, dueDate: target.dueDate });
      return tx('appOccSkippedToast', { description: target.description, date: dayWithYear(result.nextRunAt) });
    });

  const list = candidates.data?.candidates ?? [];
  const Icon = target.kind === 'paid' ? CheckCircle2 : SkipForward;
  const title = target.kind === 'paid' ? tx('appOccPaidTitle') : tx('appOccSkipTitle');

  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-black/40" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className={panel}>
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center min-w-0">
              <Icon className="h-5 w-5 text-blue-500 mr-3 flex-shrink-0" aria-hidden="true" />
              <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white break-words">
                {title}
              </h3>
            </div>
            <button onClick={onClose} disabled={busy} aria-label={tx('appOccClose')} className="text-gray-400 dark:text-gray-500 hover:opacity-70 p-1 flex-shrink-0">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {target.kind === 'skip' ? (
            <>
              <p className="text-sm font-light text-gray-600 dark:text-gray-400 leading-relaxed mb-6">{skipConfirmText(target.description, target.dueDate, nextDay)}</p>
              <div className="flex gap-3 justify-end">
                <button type="button" onClick={onClose} disabled={busy} className={ghostButton}>{tx('appOccCancel')}</button>
                <button type="button" onClick={() => void skipIt()} disabled={busy} className={mainButton}>{skip.isPending ? tx('appOccSkipping') : tx('appOccSkipAction')}</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-light text-gray-600 dark:text-gray-400 leading-relaxed mb-4">
                {tx('appOccWhichEntry', { description: target.description })}
              </p>
              {candidates.isPending ? (
                <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4">{tx('appOccSearching')}</p>
              ) : candidates.isError ? (
                <p className="text-sm font-light text-red-600 dark:text-red-400 mb-4" role="alert">{tx('appOccSearchFail')}</p>
              ) : list.length === 0 ? (
                <p className="text-sm font-light text-gray-500 dark:text-gray-400 mb-4" data-testid="no-candidates">{tx('appOccNoCandidates')}</p>
              ) : (
                <ul className="mb-4 space-y-2" data-testid="candidates">
                  {list.map((candidate) => {
                    const line = candidateLine(candidate, money);
                    return (
                      <li key={candidate.transactionId}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void linkTo(candidate.transactionId)}
                          className="w-full text-left px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors disabled:opacity-50"
                        >
                          <span className="block text-sm text-gray-900 dark:text-white break-words">{line.title}</span>
                          <span className="block text-xs font-light text-gray-500 dark:text-gray-400 break-words">{line.detail}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
                <p className="text-sm font-light text-gray-600 dark:text-gray-400 mb-3">{tx('appOccNotYetPaid')}</p>
                <button type="button" onClick={() => void launchNow()} disabled={busy} className={`${mainButton} w-full`}>
                  {payNow.isPending ? tx('appOccLaunching') : tx('appOccLaunchNow', { amount: money(target.plannedAmount) })}
                </button>
              </div>
            </>
          )}
          {failure && <p className="mt-4 text-sm font-light text-red-600 dark:text-red-400" role="alert">{failure}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default OccurrenceActionDialog;
