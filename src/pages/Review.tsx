import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Scissors, TrendingDown } from 'lucide-react';
import { ReduceCategoryDialog } from '../components/review/ReduceCategoryDialog';
import { PageHeader } from '../components/PageHeader';
import { BTN_PRIMARY, BTN_SECONDARY, CHECKBOX_CLS, DialogShell, MUTED_CLS } from '../components/people/ui';
import { useI18n } from '../context/I18nContext';
import { useCurrency } from '../context/CurrencyContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useCategories } from '../hooks/api/useCategories';
import { useDecideSuggestion, useDismissSuggestion, useReview, useUndecideSuggestion, useUndismissSuggestion } from '../hooks/api/useReview';
import { getCategoryDisplayName } from '../lib/enums';
import { formatCurrency } from '../utils/format';
import { monthLabel } from '../utils/cashFlow';
import {
  canDecide,
  canReduce,
  decisionAllowed,
  decisionLine,
  decisionTitle,
  decisionTone,
  offersEndRecurrence,
  reais,
  reviewGroups,
  reviewMonthFromParam,
  shiftReviewMonth,
  suggestionAmount,
  suggestionDetail,
  suggestionTitle,
  type ReductionPreview,
  type ReviewDecision,
  type ReviewSuggestion,
} from '../utils/review';
import { reviewText, type ReviewTextKey } from '../utils/reviewTexts';

const CARD_CLS = 'rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-2';
const BTN_CLS = 'min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white disabled:opacity-50';
const SMALL_BTN_CLS = 'min-h-[40px] rounded-lg border border-gray-200 dark:border-gray-800 px-3 text-sm text-gray-900 dark:text-white disabled:opacity-50';

type Tx = (key: ReviewTextKey, vars?: Record<string, string | number>) => string;

const todayKey = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const TONE_CLS = {
  good: 'text-emerald-700 dark:text-emerald-400',
  bad: 'text-amber-800 dark:text-amber-300',
  neutral: 'text-gray-600 dark:text-gray-400',
} as const;

interface Pending {
  suggestion: ReviewSuggestion;
  title: string;
}

const Review = () => {
  const { t } = useI18n();
  const tx: Tx = (key, vars) => reviewText(t, key, vars);
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();
  const money = (cents: number) => formatCurrency(reais(cents), baseCurrency);
  const today = todayKey();
  const currentMonth = today.slice(0, 7);

  const [searchParams, setSearchParams] = useSearchParams();
  const month = reviewMonthFromParam(searchParams.get('month'), today);
  const setMonth = (next: string) => {
    setSearchParams({ month: next }, { replace: true });
    setUndo(null);
    setReduced(null);
    setActionError(null);
  };

  const query = useReview({ householdId, month });
  const categories = useCategories({ householdId });
  const customCategories = useMemo(
    () => (categories.data ?? []).filter((c) => !c.isSystem).map((c) => ({ id: c.id, name: c.name })),
    [categories.data],
  );
  const categoryLabel = (name: string) => getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories);

  const dismiss = useDismissSuggestion();
  const undismiss = useUndismissSuggestion();
  const decide = useDecideSuggestion();
  const undecide = useUndecideSuggestion();
  const busy = dismiss.isPending || undismiss.isPending || decide.isPending || undecide.isPending;

  const [undo, setUndo] = useState<{ kind: string; key: string; title: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [endRecurrence, setEndRecurrence] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reducing, setReducing] = useState<Pending | null>(null);
  const [reduced, setReduced] = useState<{ saved: ReductionPreview; title: string } | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
      return true;
    } catch {
      setActionError(tx('reviewActionError'));
      return false;
    }
  };

  const onDismiss = async (s: ReviewSuggestion, title: string) => {
    if (await run(() => dismiss.mutateAsync({ householdId, kind: s.kind, key: s.key }))) setUndo({ kind: s.kind, key: s.key, title });
  };
  const onUndo = async () => {
    if (!undo) return;
    if (await run(() => undismiss.mutateAsync({ householdId, kind: undo.kind, key: undo.key }))) setUndo(null);
  };
  const openDecide = (s: ReviewSuggestion, title: string) => {
    setActionError(null);
    setEndRecurrence(true);
    setPending({ suggestion: s, title });
  };
  const closeDecide = () => {
    setActionError(null);
    setPending(null);
  };
  const onConfirmDecide = async () => {
    if (!pending) return;
    const s = pending.suggestion;
    const ok = await run(() =>
      decide.mutateAsync({ householdId, kind: s.kind, key: s.key, month, endRecurrence: offersEndRecurrence(s) && endRecurrence }),
    );
    if (ok) setPending(null);
  };
  const onUndecide = (d: ReviewDecision) => run(() => undecide.mutateAsync({ householdId, kind: d.kind, key: d.key }));

  const data = query.data;
  const canDecideMonth = decisionAllowed(month, today);

  let body;
  if (!householdId || query.isPending) {
    body = <p role="status" className="text-sm font-light text-gray-500 dark:text-gray-400">{tx('reviewLoading')}</p>;
  } else if (query.isError || !data) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{tx('reviewLoadError')}</p>
        <button type="button" onClick={() => void query.refetch()} className={BTN_CLS}>{tx('reviewRetry')}</button>
      </div>
    );
  } else {
    const groups = reviewGroups(data.suggestions);
    body = (
      <div className="space-y-6">
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-1" role="status">
          {data.totals.yearlyCents > 0 && (
            <p className="text-base font-medium text-gray-900 dark:text-white">{tx('reviewYearTotal', { amount: money(data.totals.yearlyCents) })}</p>
          )}
          {data.totals.oneOffCents > 0 && (
            <p className={`text-sm font-light ${MUTED_CLS}`}>{tx('reviewOneOffTotal', { amount: money(data.totals.oneOffCents) })}</p>
          )}
          {groups.length === 0 && <p className="text-sm font-light text-gray-700 dark:text-gray-300">{tx('reviewNothing')}</p>}
          {data.totals.realizedCents > 0 && (
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{tx('reviewRealizedTotal', { amount: money(data.totals.realizedCents) })}</p>
          )}
          {data.partial && <p className={`text-xs font-light ${MUTED_CLS}`}>{tx('reviewPartial')}</p>}
          {data.hiddenCount > 0 && <p className={`text-xs font-light ${MUTED_CLS}`}>{tx('reviewHiddenCount', { count: data.hiddenCount })}</p>}
        </div>

        {undo && (
          <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-sm text-gray-800 dark:text-gray-200">
            <span>{tx('reviewDismissed', { name: undo.title })}</span>
            <button type="button" onClick={() => void onUndo()} disabled={busy} aria-label={tx('reviewUndoDismissLabel', { name: undo.title })} className={SMALL_BTN_CLS}>{tx('reviewUndo')}</button>
          </p>
        )}
        {reduced && (
          <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-sm text-gray-800 dark:text-gray-200">
            <span className="min-w-0 break-words">
              {tx('reviewReduceDone', { name: reduced.title, limit: money(reduced.saved.limitCents), start: `${reduced.saved.startMonth.slice(5, 7)}/${reduced.saved.startMonth.slice(0, 4)}` })}
            </span>
            <Link to="/app/budgets" className={`${SMALL_BTN_CLS} inline-flex items-center`}>{tx('reviewReduceGoBudgets')}</Link>
          </p>
        )}
        {actionError && !pending && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{actionError}</p>}
        {!canDecideMonth && groups.some((g) => g.kind === 'FIXED' || g.kind === 'ANT') && (
          <p className={`text-xs font-light ${MUTED_CLS}`}>{tx('reviewDecideTooOld')}</p>
        )}

        {groups.map((group) => (
          <section key={group.kind} className="space-y-3" aria-label={tx(`reviewKind${group.kind}` as ReviewTextKey)}>
            <h2 className="text-sm font-medium text-gray-900 dark:text-white">{tx(`reviewKind${group.kind}` as ReviewTextKey)}</h2>
            {group.items.map((s) => {
              const title = suggestionTitle(s, categoryLabel);
              const amount = suggestionAmount(s);
              return (
                <article key={`${s.kind}:${s.key}`} className={CARD_CLS} aria-label={title}>
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="min-w-0 break-words text-sm font-medium text-gray-900 dark:text-white">{title}</h3>
                    <p className="text-base font-medium text-gray-900 dark:text-white">
                      {amount.period === 'year' ? tx('reviewPerYear', { amount: money(amount.cents) }) : tx('reviewOnce', { amount: money(amount.cents) })}
                    </p>
                  </header>
                  <p className={`text-sm font-light ${MUTED_CLS}`}>{suggestionDetail(s, tx as never, money)}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canReduce(s) && canDecideMonth && (
                      <button type="button" onClick={() => { setReduced(null); setReducing({ suggestion: s, title }); }} disabled={busy} className={`${SMALL_BTN_CLS} inline-flex items-center gap-1.5`}>
                        <TrendingDown className="h-4 w-4" aria-hidden="true" />
                        {tx('reviewReduce')}
                      </button>
                    )}
                    {canDecide(s) && canDecideMonth && (
                      <button type="button" onClick={() => openDecide(s, title)} disabled={busy} className={`${SMALL_BTN_CLS} inline-flex items-center gap-1.5`}>
                        <Scissors className="h-4 w-4" aria-hidden="true" />
                        {tx('reviewCancelled')}
                      </button>
                    )}
                    <button type="button" onClick={() => void onDismiss(s, title)} disabled={busy} className={SMALL_BTN_CLS}>{tx('reviewDismiss')}</button>
                  </div>
                </article>
              );
            })}
          </section>
        ))}

        {data.decisions.length > 0 && (
          <section className="space-y-3" aria-label={tx('reviewDecisionsTitle')}>
            <h2 className="text-sm font-medium text-gray-900 dark:text-white">{tx('reviewDecisionsTitle')}</h2>
            {data.decisions.map((d) => {
              const name = decisionTitle(d, categoryLabel);
              const tone = decisionTone(d.status);
              const Icon = tone === 'good' ? CheckCircle2 : tone === 'bad' ? AlertTriangle : Clock;
              return (
                <article key={`${d.kind}:${d.key}`} className={CARD_CLS} aria-label={name}>
                  <h3 className="min-w-0 break-words text-sm font-medium text-gray-900 dark:text-white">{name}</h3>
                  <p className={`flex items-start gap-2 text-sm font-light ${TONE_CLS[tone]}`}>
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{decisionLine(d, tx as never, money)}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button type="button" onClick={() => void onUndecide(d)} disabled={busy} aria-label={tx('reviewUndoDecisionLabel', { name })} className={SMALL_BTN_CLS}>{tx('reviewUndoDecision')}</button>
                    {d.recurrenceId && <span className={`text-xs font-light ${MUTED_CLS}`}>{tx('reviewUndoDecisionHint')}</span>}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={tx('reviewTitle')} description={tx('reviewDescription')} />
      <div className="mb-4 flex max-w-2xl items-center justify-between gap-2" role="group" aria-label={tx('reviewTitle')}>
        <button type="button" onClick={() => setMonth(shiftReviewMonth(month, -1))} aria-label={tx('reviewPrevious')} className={`${BTN_CLS} w-11 px-0`}>
          <ChevronLeft className="mx-auto h-5 w-5" aria-hidden="true" />
        </button>
        <p className="text-base font-medium capitalize text-gray-900 dark:text-white" aria-live="polite">{monthLabel(month)}</p>
        <button type="button" onClick={() => setMonth(shiftReviewMonth(month, 1))} disabled={month >= currentMonth} aria-label={tx('reviewNext')} className={`${BTN_CLS} w-11 px-0`}>
          <ChevronRight className="mx-auto h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="max-w-2xl">{body}</div>

      <ReduceCategoryDialog target={reducing} householdId={householdId} month={month} tx={tx} money={money}
        onClose={() => setReducing(null)}
        onDone={(saved, title) => { setReducing(null); setReduced({ saved, title }); }} />

      <DialogShell open={!!pending} onClose={closeDecide} canClose={!decide.isPending} titleId="review-decide-title" widthClass="max-w-lg"
        title={pending ? tx('reviewDecideTitle', { name: pending.title }) : ''}
        icon={<Scissors className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
        {pending && (
          <div className="space-y-4">
            <p className={`text-sm ${MUTED_CLS}`}>{tx('reviewDecideBody')}</p>
            {offersEndRecurrence(pending.suggestion) && (
              <label className="flex items-start gap-2 text-sm text-gray-900 dark:text-white">
                <input type="checkbox" className={`${CHECKBOX_CLS} mt-0.5`} checked={endRecurrence} disabled={decide.isPending}
                  onChange={(e) => setEndRecurrence(e.target.checked)} />
                <span>{tx('reviewDecideEnd')}</span>
              </label>
            )}
            {actionError && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400">{actionError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={closeDecide} disabled={decide.isPending} className={BTN_SECONDARY}>{tx('reviewDecideCancel')}</button>
              <button type="button" onClick={() => void onConfirmDecide()} disabled={decide.isPending} className={BTN_PRIMARY}>{tx('reviewDecideConfirm')}</button>
            </div>
          </div>
        )}
      </DialogShell>
    </div>
  );
};

export default Review;
