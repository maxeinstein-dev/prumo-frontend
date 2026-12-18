import { useState } from 'react';
import { Scissors } from 'lucide-react';
import { BTN_PRIMARY, BTN_SECONDARY, CHECKBOX_CLS, DialogShell, MUTED_CLS, getErrorMessage } from '../people/ui';
import { useDecideSuggestion } from '../../hooks/api/useReview';
import { offersEndRecurrence, type ReviewSuggestion } from '../../utils/review';
import type { ReviewTextKey } from '../../utils/reviewTexts';

type Tx = (key: ReviewTextKey, vars?: Record<string, string | number>) => string;

/** "Cancelei" (P26): the confirmation of a cut, with the same texts and the same request as the review page. */
export function DecideDialog({ target, householdId, month, tx, onClose }: {
  target: { suggestion: ReviewSuggestion; title: string } | null;
  householdId: string | undefined;
  month: string;
  tx: Tx;
  onClose: () => void;
}) {
  const decide = useDecideSuggestion();
  const [endRecurrence, setEndRecurrence] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    setEndRecurrence(true);
    onClose();
  };
  const confirm = async () => {
    if (!target) return;
    const s = target.suggestion;
    setError(null);
    try {
      await decide.mutateAsync({ householdId, kind: s.kind, key: s.key, month, endRecurrence: offersEndRecurrence(s) && endRecurrence });
      close();
    } catch (err) {
      setError(getErrorMessage(err, tx('reviewActionError')));
    }
  };

  return (
    <DialogShell open={!!target} onClose={close} canClose={!decide.isPending} titleId="spending-decide-title" widthClass="max-w-lg"
      title={target ? tx('reviewDecideTitle', { name: target.title }) : ''}
      icon={<Scissors className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {target && (
        <div className="space-y-4">
          <p className={`text-sm ${MUTED_CLS}`}>{tx('reviewDecideBody')}</p>
          {offersEndRecurrence(target.suggestion) && (
            <label className="flex items-start gap-2 text-sm text-gray-900 dark:text-white">
              <input type="checkbox" className={`${CHECKBOX_CLS} mt-0.5`} checked={endRecurrence} disabled={decide.isPending}
                onChange={(e) => setEndRecurrence(e.target.checked)} />
              <span>{tx('reviewDecideEnd')}</span>
            </label>
          )}
          {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} disabled={decide.isPending} className={BTN_SECONDARY}>{tx('reviewDecideCancel')}</button>
            <button type="button" onClick={() => void confirm()} disabled={decide.isPending} className={BTN_PRIMARY}>{tx('reviewDecideConfirm')}</button>
          </div>
        </div>
      )}
    </DialogShell>
  );
}
