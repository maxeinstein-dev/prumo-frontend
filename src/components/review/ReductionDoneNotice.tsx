import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { ReductionPreview } from '../../utils/review';
import type { ReviewTextKey } from '../../utils/reviewTexts';

type Tx = (key: ReviewTextKey, vars?: Record<string, string | number>) => string;

/**
 * P26 L4: after "Reduzir", where the budget went, with a link to it. Takes the focus when it appears: the card that
 * opened the dialog leaves the list (its suggestion is hidden), so the focus would otherwise be lost.
 */
export function ReductionDoneNotice({ saved, title, tx, money }: { saved: ReductionPreview; title: string; tx: Tx; money: (cents: number) => string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [saved]);
  const start = `${saved.startMonth.slice(5, 7)}/${saved.startMonth.slice(0, 4)}`;
  return (
    <p ref={ref} tabIndex={-1} role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-sm text-gray-800 dark:text-gray-200 outline-none">
      <span className="min-w-0 break-words">{tx('reviewReduceDone', { name: title, limit: money(saved.limitCents), start })}</span>
      <Link to="/app/spending" className="min-h-[40px] rounded-lg border border-gray-200 dark:border-gray-800 px-3 text-sm text-gray-900 dark:text-white inline-flex items-center">
        {tx('reviewReduceGoBudgets')}
      </Link>
    </p>
  );
}
