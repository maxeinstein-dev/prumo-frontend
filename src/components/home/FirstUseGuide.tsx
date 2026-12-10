import { Check, ChevronRight, Circle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../context/I18nContext';
import { homeTx, type HomeTextKey } from '../../utils/homeTexts';
import type { FirstUseStep, FirstUseStepId } from '../../utils/firstUse';

const TITLE: Record<FirstUseStepId, HomeTextKey> = {
  account: 'firstUseAccount',
  card: 'firstUseCard',
  income: 'firstUseIncome',
  expense: 'firstUseExpense',
};
const ACTION: Record<FirstUseStepId, HomeTextKey> = {
  account: 'firstUseDoAccount',
  card: 'firstUseDoCard',
  income: 'firstUseDoIncome',
  expense: 'firstUseDoExpense',
};

/**
 * P41 L2: "Comece por aqui", the first block of the Início while an account, a card, an income or the first expense is
 * missing. Every pending step has a button to its registration; "Não uso cartão" finishes the card step. It is not one of
 * the four blocks of the Início (HOME_MAX_BLOCKS): it goes away by itself, and the page is the usual one without it.
 */
export default function FirstUseGuide({ steps, onNoCard }: { steps: readonly FirstUseStep[]; onNoCard: () => void }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const hx = homeTx(t);
  const done = steps.filter((s) => s.done).length;
  return (
    <section className="rounded-2xl border border-rc-accent bg-rc-card p-4" aria-labelledby="home-first-use-title" data-testid="home-first-use">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-first-use-title" className="text-sm font-semibold text-rc-ink">{hx('firstUseTitle')}</h2>
        <span className="text-xs tabular-nums text-rc-ink2">{hx('firstUseProgress', { done, total: steps.length })}</span>
      </div>
      <p className="mt-1 text-sm text-rc-ink2">{hx('firstUseIntro')}</p>
      <ul className="mt-2 divide-y divide-rc-line">
        {steps.map((step) => (
          <li key={step.id} className="flex min-h-[44px] items-center gap-3 py-2" data-testid={`first-use-${step.id}`} data-done={step.done ? 'true' : 'false'}>
            {step.done ? (
              <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-rc-greenSoft text-rc-green"><Check className="h-4 w-4" aria-hidden="true" /></span>
            ) : (
              <Circle className="h-6 w-6 flex-none text-rc-ink3" aria-hidden="true" />
            )}
            <span className={`min-w-0 flex-1 text-sm ${step.done ? 'text-rc-ink2 line-through' : 'font-medium text-rc-ink'}`}>
              {hx(TITLE[step.id])}
              {step.done && <span className="sr-only"> ({hx('firstUseDone')})</span>}
            </span>
            {!step.done && (
              <span className="flex flex-none items-center gap-1">
                {step.id === 'card' && (
                  <button type="button" onClick={onNoCard} className="min-h-[44px] rounded-xl px-2 text-xs font-medium text-rc-ink2" data-testid="first-use-no-card">{hx('firstUseNoCard')}</button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(step.to)}
                  className="flex min-h-[44px] items-center rounded-xl bg-rc-accentSoft px-3 text-sm font-semibold text-rc-accentInk"
                >
                  {hx(ACTION[step.id])}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
