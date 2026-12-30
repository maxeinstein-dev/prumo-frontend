import { useInvestTx } from '../../utils/investTexts';
import { getErrorMessage } from '../../utils/apiError';
import { useState } from 'react';
import { usePositionRating, useSavePositionRating } from '../../hooks/api/usePortfolio';
import { ratingView } from '../../utils/portfolio';
import { ERROR_CLS } from '../people/ui';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const CHIP = 'min-h-[44px] min-w-[40px] rounded-full px-2 text-sm font-semibold tabular-nums';

/**
 * "Sua nota" of an asset on the exchange (P29 L16b): 0 to 10, given by the user; it splits the value of its type in
 * "Quanto comprar" (0 = buy no more). With the user's own questions for the type, the answers give the rating instead.
 */
export default function PositionRating({ positionId, readOnly }: { positionId: string; readOnly: boolean }) {
  const tx = useInvestTx();
  const query = usePositionRating(positionId);
  const save = useSavePositionRating(positionId);
  const [error, setError] = useState<string | null>(null);
  if (!query.data) return null;
  const v = ratingView(query.data);

  const send = async (body: Parameters<typeof save.mutateAsync>[0]) => {
    setError(null);
    try {
      await save.mutateAsync(body);
    } catch (e) {
      setError(getErrorMessage(e, tx('invRatingSaveFail')));
    }
  };

  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="inv-rating-title">
      <div>
        <h3 id="inv-rating-title" className="text-sm font-medium text-rc-ink">Sua nota{v.value === null ? '' : `: ${v.value}`}</h3>
        <p className="text-xs text-rc-ink3">{v.source}. {tx('invRatingSplitNote')}</p>
        {v.missing && <p role="status" className="mt-1 text-xs font-semibold text-rc-amber">{v.missing}</p>}
      </div>
      {!v.byAnswers && (
        <div role="radiogroup" aria-label={tx('invRatingScoreAria')} className="flex flex-wrap gap-1">
          {v.options.map((n) => {
            const on = query.data.typed === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={readOnly || save.isPending}
                onClick={() => send({ rating: on ? null : n })}
                className={`${CHIP} ${on ? 'bg-rc-accent text-white' : 'bg-rc-card2 text-rc-ink2'}`}
              >
                {n}
              </button>
            );
          })}
        </div>
      )}
      {v.questions.length > 0 && (
        <ul className="divide-y divide-rc-line">
          {v.questions.map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-sm text-rc-ink">
                {q.text}
                {/* L19: where the answer came from (public data, or the user until the next informe), or why it is pending. */}
                {q.note ? (
                  <span className={`block text-xs ${q.missing ? 'font-semibold text-rc-amber' : 'text-rc-ink3'}`}>{q.note}</span>
                ) : (
                  q.missing && <span className="block text-xs font-semibold text-rc-amber">{tx('invNoAnswer')}</span>
                )}
              </span>
              {q.applies && <span className="flex flex-none gap-1" role="group" aria-label={q.text}>
                {([true, false] as const).map((yes) => (
                  <button
                    key={String(yes)}
                    type="button"
                    aria-pressed={q.yes === yes}
                    disabled={readOnly || save.isPending}
                    onClick={() => send({ answers: [{ questionId: q.id, yes: q.yes === yes ? null : yes }] })}
                    className={`${CHIP} px-3 ${q.yes === yes ? 'bg-rc-accent text-white' : 'bg-rc-card2 text-rc-ink2'}`}
                  >
                    {yes ? tx('invYes') : tx('invNo')}
                  </button>
                ))}
              </span>}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
    </section>
  );
}
