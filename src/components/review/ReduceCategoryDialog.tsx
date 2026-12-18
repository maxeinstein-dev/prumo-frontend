import { useState } from 'react';
import { AlertTriangle, TrendingDown } from 'lucide-react';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, MUTED_CLS, getErrorMessage } from '../people/ui';
import { useReduceCategory, useReductionPreview } from '../../hooks/api/useReview';
import {
  REDUCE_DEFAULT_PERCENT,
  REDUCE_PERCENTS,
  reductionBlocked,
  reductionBody,
  reductionConfirmLabel,
  reductionSummary,
  reductionWarning,
  type ReductionPreview,
  type ReviewSuggestion,
} from '../../utils/review';
import type { ReviewTextKey } from '../../utils/reviewTexts';

type Tx = (key: ReviewTextKey, vars?: Record<string, string | number>) => string;

const WARNING_CLS = {
  blocked: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-800 dark:text-amber-300',
  note: 'text-gray-600 dark:text-gray-400',
} as const;

/**
 * P26 L4: "Reduzir" on a category above its normal. Shows the preview of the server (average, new limit, the budget
 * already there) for the chosen percent; a lower budget in force is warned before the button that raises it, and a
 * budget set for a later month blocks the reduction.
 */
export function ReduceCategoryDialog({
  target,
  householdId,
  month,
  tx,
  money,
  onClose,
  onDone,
}: {
  target: { suggestion: ReviewSuggestion; title: string } | null;
  householdId: string | undefined;
  month: string;
  tx: Tx;
  money: (cents: number) => string;
  onClose: () => void;
  onDone: (saved: ReductionPreview, title: string) => void;
}) {
  const [percent, setPercent] = useState(REDUCE_DEFAULT_PERCENT);
  const [error, setError] = useState<string | null>(null);
  const categoryName = target?.suggestion.categoryName ?? null;
  const preview = useReductionPreview(target && categoryName ? { householdId, categoryName, month, percent } : null);
  const reduce = useReduceCategory();
  const p = preview.data;
  const warning = p ? reductionWarning(p, tx as never, money) : null;

  const close = () => {
    if (reduce.isPending) return;
    setError(null);
    setPercent(REDUCE_DEFAULT_PERCENT);
    onClose();
  };
  const confirm = async () => {
    if (!target || !p) return;
    setError(null);
    try {
      const saved = await reduce.mutateAsync(reductionBody(householdId, target.suggestion, month, percent, p));
      setPercent(REDUCE_DEFAULT_PERCENT);
      onDone(saved, target.title);
    } catch (err) {
      // The budget may have changed since the preview (another tab, another person): read it again so the warning and
      // the button follow the server, instead of repeating the same refusal. The reason is the app's text of the code.
      setError(getErrorMessage(err, tx('reviewActionError')));
      void preview.refetch();
    }
  };

  return (
    <DialogShell open={!!target} onClose={close} canClose={!reduce.isPending} titleId="review-reduce-title" widthClass="max-w-lg"
      title={target ? tx('reviewReduceTitle', { name: target.title }) : ''}
      icon={<TrendingDown className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {target && (
        <div className="space-y-4">
          <p className={`text-sm ${MUTED_CLS}`}>{tx('reviewReduceBody')}</p>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-gray-900 dark:text-white">{tx('reviewReducePercentLabel')}</legend>
            <div className="flex flex-wrap gap-2">
              {REDUCE_PERCENTS.map((value) => (
                <button key={value} type="button" aria-pressed={percent === value} disabled={reduce.isPending} onClick={() => { setError(null); setPercent(value); }}
                  className={`min-h-[44px] min-w-[64px] rounded-lg border px-3 text-sm disabled:opacity-50 ${percent === value
                    ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                    : 'border-gray-200 text-gray-900 dark:border-gray-800 dark:text-white'}`}>
                  {value === 0 ? tx('reviewReducePercentZero') : tx('reviewReducePercentOption', { percent: value })}
                </button>
              ))}
            </div>
          </fieldset>
          <div aria-live="polite" className="space-y-2">
            {preview.isPending && <p className={`text-sm ${MUTED_CLS}`}>{tx('reviewReduceLoading')}</p>}
            {preview.isError && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-red-600 dark:text-red-400">
                <span>{tx('reviewActionError')}</span>
                <button type="button" onClick={() => void preview.refetch()} className="min-h-[40px] rounded-lg border border-gray-200 dark:border-gray-800 px-3 text-sm text-gray-900 dark:text-white">{tx('reviewRetry')}</button>
              </p>
            )}
            {p && <p className="text-sm text-gray-900 dark:text-white">{reductionSummary(p, tx as never, money)}</p>}
            {warning && (
              <p className={`flex items-start gap-2 text-sm ${WARNING_CLS[warning.tone]}`}>
                {warning.tone !== 'note' && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                <span>{warning.text}</span>
              </p>
            )}
          </div>
          {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} disabled={reduce.isPending} className={BTN_SECONDARY}>{tx('reviewDecideCancel')}</button>
            <button type="button" onClick={() => void confirm()} disabled={!p || reduce.isPending || preview.isFetching || reductionBlocked(p)} className={BTN_PRIMARY}>
              {p ? reductionConfirmLabel(p, tx as never) : tx('reviewReduceCreate')}
            </button>
          </div>
        </div>
      )}
    </DialogShell>
  );
}
