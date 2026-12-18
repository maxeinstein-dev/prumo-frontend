import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Scissors, TrendingDown } from 'lucide-react';
import { ReduceCategoryDialog } from '../components/review/ReduceCategoryDialog';
import { ReductionDoneNotice } from '../components/review/ReductionDoneNotice';
import { CeilingDialog, type CeilingTarget } from '../components/spending/CeilingDialog';
import { DecideDialog } from '../components/spending/DecideDialog';
import { useCommandMenu } from '../context/CommandMenuContext';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import { useSelectedMonth } from '../context/SelectedMonthContext';
import { useToastContext } from '../context/ToastContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToday } from '../hooks/useToday';
import { useBudgetSummary, useIncomeBase } from '../hooks/api/useBudgets';
import { useCategories } from '../hooks/api/useCategories';
import { useHomeSummary } from '../hooks/api/useHomeSummary';
import { useDismissSuggestion, useReview, useUndecideSuggestion, useUndismissSuggestion } from '../hooks/api/useReview';
import { useDashboardOverview } from '../hooks/api/useTransactions';
import { CategoryType, getCategoryDisplayName, type CustomCategoryInfo } from '../lib/enums';
import { getMergedCategories } from '../utils/categories';
import { formatCurrency } from '../utils/format';
import { getErrorMessage } from '../utils/apiError';
import { monthOfDayKey } from '../utils/currentDay';
import {
  canDecide,
  canReduce,
  decisionAllowed,
  decisionLine,
  decisionTitle,
  decisionTone,
  reais,
  reviewMonthFromParam,
  suggestionAmount,
  suggestionDetail,
  suggestionTitle,
  type ReductionPreview,
  type ReviewDecision,
  type ReviewSuggestion,
} from '../utils/review';
import { reviewText, type ReviewTextKey } from '../utils/reviewTexts';
import {
  watchWhy,
  canEditCeilings,
  categoryRows,
  ceilingCategories,
  ceilingChoices,
  comparisonView,
  hasCut,
  incomeBaseAmount,
  noCeilingRows,
  spendingBlocks,
  spendingSections,
  spentInMonth,
  type CeilingRow,
  type SpendingBlock,
  type SummaryRow,
} from '../utils/spendingScreen';
import { monthLabel } from '../utils/mobileShell';
import { usePeopleTx } from '../utils/peopleTexts';
import { homeTx } from '../utils/homeTexts';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const MUTED = 'text-sm text-rc-ink2';
const TOUCH = 'min-h-[44px]';
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const SMALL_BTN = `${TOUCH} rounded-xl border border-rc-line px-3 text-sm font-medium text-rc-ink disabled:opacity-50`;
const PRIMARY_BTN = `${TOUCH} rounded-xl bg-rc-accent px-3 text-sm font-semibold text-rc-onAccent disabled:opacity-50`;

type Tx = (key: ReviewTextKey, vars?: Record<string, string | number>) => string;

const TONE_BAR: Record<CeilingRow['tone'], string> = {
  ok: 'bg-rc-accent',
  warn: 'bg-rc-amber',
  ahead: 'bg-rc-amber',
  forecast: 'bg-rc-amber',
  over: 'bg-rc-red',
};
const DECISION_TONE = {
  good: 'text-rc-green',
  bad: 'text-rc-amber',
  neutral: 'text-rc-ink2',
} as const;

/**
 * The Gastos screen, P27 L6 (specs/redesign-enxuto.md section 7): at most five blocks, in the order of the spec.
 * 1. categories against the ceiling (with the income base on top); 2. para olhar; 3. onde cortar, with the confirmed
 * savings at its end; 4. the comparison of the last months. P32 L5: the budgets screen left; its measure, last month and
 * delete live in the ceiling dialog.
 * Where the data comes from: GET /budgets/summary (ceilings already resolved in reais), GET /dashboard/home (the same
 * situation the Início shows), GET /review (the P26 suggestions and decisions), GET /budgets/income-base and
 * GET /dashboard/overview (the last months). Nothing is computed here beyond layout; a ceiling that is `null` is
 * "sem teto calculável", never zero.
 */
export default function Spending() {
  const { t, locale } = useI18n();
  const tx: Tx = (key, vars) => reviewText(t, key, vars);
  const px = usePeopleTx();
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();
  const { monthKey, setMonthKey } = useSelectedMonth();
  const today = useToday();
  const currentMonth = monthOfDayKey(today);
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);
  const reviewMoney = (cents: number): string => formatCurrency(reais(cents), baseCurrency);
  const editable = canEditCeilings(monthKey, currentMonth);

  const summary = useBudgetSummary({ householdId: householdId ?? '', month: monthKey });
  const home = useHomeSummary({ householdId: householdId ?? undefined, month: monthKey });
  const review = useReview({ householdId: householdId ?? undefined, month: monthKey });
  const incomeBase = useIncomeBase({ householdId: householdId ?? undefined, month: monthKey });
  const overview = useDashboardOverview({ householdId: householdId || undefined, month: monthKey });
  const categories = useCategories({ householdId: householdId ?? undefined });
  // The link of the Fechamento hands over the month it is about (?month=YYYY-MM), clamped like the old review screen.
  const [searchParams] = useSearchParams();
  const linkedMonth = searchParams.get('month');
  useEffect(() => {
    if (linkedMonth) setMonthKey(reviewMonthFromParam(linkedMonth, today));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedMonth]);
  // The link ends in #spending-cut: the block is drawn once the review loads, so the screen scrolls to it then.
  const location = useLocation();
  useEffect(() => {
    if (location.hash !== '#spending-cut' || !review.data) return;
    setCutOpen(true);
    document.getElementById('spending-cut')?.scrollIntoView({ block: 'start' });
  }, [location.hash, review.data, monthKey]);

  const customCategories = useMemo(
    () => (categories.data ?? []).filter((c) => !c.isSystem).map((c) => ({ id: c.id, name: c.name })),
    [categories.data],
  );
  const categoryLabel = (name: string): string =>
    name === 'GENERAL' ? ((t as unknown as Record<string, string>).general ?? px('pplSpgGeneral')) : getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories);

  const baseReais = incomeBaseAmount(incomeBase.data);
  const summaryRows = useMemo(() => (summary.data?.budgets ?? []) as SummaryRow[], [summary.data]);
  const ceilings = useMemo(() => ceilingCategories(summaryRows), [summaryRows]);
  const rows = useMemo(
    () => categoryRows(summaryRows, home.data, categoryLabel, money, baseReais, homeTx(t)),
    // The rows carry finished texts and money: the language is a dependency, or a switch keeps the old language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summaryRows, home.data, baseReais, categories.data, baseCurrency, locale],
  );
  const sections = useMemo(() => spendingSections(review.data?.suggestions, ceilings), [review.data, ceilings]);
  const noCeiling = useMemo(
    () => noCeilingRows(sections.noCeiling, categoryLabel, reviewMoney),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sections.noCeiling, categories.data, baseCurrency, locale],
  );
  const decisions = review.data?.decisions ?? [];
  const blocks = spendingBlocks({
    hasWatch: sections.watch.length > 0,
    hasCut: hasCut({ cut: sections.cut, decisions, renegotiate: sections.renegotiate }),
  });

  // Edits and decisions
  const dismiss = useDismissSuggestion();
  const undismiss = useUndismissSuggestion();
  const undecide = useUndecideSuggestion();
  const busy = dismiss.isPending || undismiss.isPending || undecide.isPending;
  const [ceilingTarget, setCeilingTarget] = useState<CeilingTarget | null>(null);
  // P47 #01: what is open with a tap (one category, one category without a ceiling, the cut block, one suggestion)
  const [openRow, setOpenRow] = useState<string | null>(null);
  const toggleRow = (key: string) => setOpenRow((current) => (current === key ? null : key));
  const [cutOpen, setCutOpen] = useState(() => location.hash === '#spending-cut');
  const [openSuggestion, setOpenSuggestion] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ suggestion: ReviewSuggestion; title: string } | null>(null);
  const [reducing, setReducing] = useState<{ suggestion: ReviewSuggestion; title: string } | null>(null);
  const [reduced, setReduced] = useState<{ saved: ReductionPreview; title: string } | null>(null);
  const [undo, setUndo] = useState<{ kind: string; key: string; title: string } | null>(null);
  // A saved ceiling or base is told by a toast: the block may be scrolled out of view
  const { success: toastSuccess } = useToastContext();
  const setSaved = (message: string | null) => { if (message) toastSuccess(message); };
  const [actionError, setActionError] = useState<string | null>(null);
  const canDecideMonth = decisionAllowed(monthKey, today);

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(getErrorMessage(err, tx('reviewActionError')));
      return false;
    }
  };
  const onDismiss = async (s: ReviewSuggestion, title: string) => {
    if (await run(() => dismiss.mutateAsync({ householdId: householdId ?? undefined, kind: s.kind, key: s.key }))) setUndo({ kind: s.kind, key: s.key, title });
  };
  const onUndo = async () => {
    if (!undo) return;
    if (await run(() => undismiss.mutateAsync({ householdId: householdId ?? undefined, kind: undo.kind, key: undo.key }))) setUndo(null);
  };
  const onUndecide = (d: ReviewDecision) => run(() => undecide.mutateAsync({ householdId: householdId ?? undefined, kind: d.kind, key: d.key }));
  // P39 L1 "Novo teto": the categories that still have no ceiling this month, and the category chosen inside the dialog
  const openNewCeiling = () => {
    const merged = getMergedCategories(CategoryType.EXPENSE, (categories.data ?? []).filter((c) => !c.isSystem) as CustomCategoryInfo[], t as unknown as Record<string, string>);
    setCeilingTarget({ categoryName: '', name: '', row: null, choices: ceilingChoices(merged, ceilings, categoryLabel('GENERAL')) });
  };
  // Ctrl+K "Novo orçamento" and the onboarding step land here (P32 L5): they open "Novo teto". A past month is for looking at,
  // so from there the screen goes to the current month first and the dialog opens once its ceilings are loaded.
  const { registerHandler, unregisterHandler } = useCommandMenu();
  const [openNewAfterMonth, setOpenNewAfterMonth] = useState(false);
  const newCeilingHandler = useRef<() => void>(() => undefined);
  newCeilingHandler.current = () => {
    if (editable) openNewCeiling();
    else { setMonthKey(currentMonth); setOpenNewAfterMonth(true); }
  };
  useEffect(() => {
    const run = () => newCeilingHandler.current();
    const onTrigger = (event: Event) => { if ((event as CustomEvent).detail?.handlerKey === 'newBudget') run(); };
    registerHandler('newBudget', run);
    window.addEventListener('triggerCommandHandler', onTrigger);
    return () => {
      unregisterHandler('newBudget');
      window.removeEventListener('triggerCommandHandler', onTrigger);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!openNewAfterMonth || !editable || !summary.data || summary.isFetching) return;
    setOpenNewAfterMonth(false);
    openNewCeiling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewAfterMonth, editable, summary.data, summary.isFetching]);
  const openCeiling = (row: CeilingRow) => {
    setCeilingTarget({ categoryName: row.categoryName, name: row.name, row: row.source });
  };

  const renderBlock = (block: SpendingBlock) => {
    if (block === 'categories') {
      return (
        <section key={block} className={CARD} aria-labelledby="spending-cat-title" data-testid="spending-block-categories">
          <div className="flex items-center justify-between gap-2">
            <h2 id="spending-cat-title" className={BLOCK_TITLE}>{px('pplSpgCatTitle')}</h2>
            {editable && summary.data && (
              <button type="button" onClick={openNewCeiling} className={`${TOUCH} flex-none px-2 text-sm font-semibold text-rc-accentInk`} data-testid="spending-new-ceiling">{px('pplSpgNewCeiling')}</button>
            )}
          </div>

          {summary.isError ? (
            <div role="alert" className="mt-3 space-y-2" data-testid="spending-categories-error">
              <p className="text-sm text-rc-red">{px('pplSpgErrCaps')}</p>
              <button type="button" onClick={() => void summary.refetch()} className={SMALL_BTN}>{px('pplSpgRetry')}</button>
            </div>
          ) : !summary.data ? (
            <p role="status" className={`${MUTED} mt-3`}>{px('pplSpgLoading')}</p>
          ) : rows.length === 0 && noCeiling.length === 0 ? (
            <p className={`${MUTED} mt-3`} data-testid="spending-categories-empty">{px('pplSpgNoCapsIn', { month: monthLabel(monthKey) })}</p>
          ) : (
            <>
              <ul className="mt-2 divide-y divide-rc-line">
                {rows.map((row) => {
                  const open = openRow === row.key;
                  return (
                    <li key={row.key} data-testid="spending-category">
                      <button type="button" onClick={() => toggleRow(row.key)} aria-expanded={open} aria-controls={`spending-detail-${row.key}`} className={`${TOUCH} w-full py-2 text-left`} data-testid="spending-category-open">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-semibold text-rc-ink">{row.name}</span>
                          <span className={`flex-none text-sm font-semibold tabular-nums ${row.kind === 'uncalculable' ? 'text-rc-amber' : row.tone === 'ok' ? 'text-rc-ink2' : row.tone === 'over' ? 'text-rc-red' : 'text-rc-amber'}`} data-testid="spending-situation">{row.short}</span>
                        </span>
                        {row.kind === 'limited' && (
                          <span className="mt-1 block h-2 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                            <span className={`block h-full rounded-full ${TONE_BAR[row.tone]}`} style={{ width: `${row.percent}%` }} />
                          </span>
                        )}
                      </button>
                      {open && (
                        <div id={`spending-detail-${row.key}`} className="pb-3" data-testid="spending-category-detail">
                          {row.detail && <p className="text-xs text-rc-ink2">{row.detail}</p>}
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 text-xs text-rc-ink2" data-testid="spending-form">{row.formText}</p>
                            {editable && (
                              <button type="button" onClick={() => openCeiling(row)} className={`${TOUCH} flex-none px-2 text-sm font-semibold text-rc-accentInk`} data-testid="spending-edit-ceiling">{px('pplSpgEditCap')}</button>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
                {noCeiling.map((n) => {
                  const open = openRow === `none:${n.key}`;
                  return (
                    <li key={`none:${n.key}`} data-testid="spending-no-ceiling-row">
                      <button type="button" onClick={() => toggleRow(`none:${n.key}`)} aria-expanded={open} aria-controls={`spending-none-${n.key}`} className={`${TOUCH} flex w-full items-center justify-between gap-2 py-2 text-left`} data-testid="spending-no-ceiling-open">
                        <span className="min-w-0 truncate text-sm font-semibold text-rc-ink">{n.name}</span>
                        <span className="flex flex-none items-center gap-2">
                          <span className="rounded-full bg-rc-amberSoft px-2 py-0.5 text-xs font-semibold text-rc-amber">{px('pplSpgNoCapChip')}</span>
                          <span className="text-sm font-semibold tabular-nums text-rc-ink">{n.spent}</span>
                        </span>
                      </button>
                      {open && (
                        <div id={`spending-none-${n.key}`} className="pb-3" data-testid="spending-no-ceiling-detail">
                          <p className="text-xs text-rc-ink2">{n.line}</p>
                          {editable && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button type="button" onClick={() => { setCeilingTarget({ categoryName: n.categoryName, name: n.name, row: null }); }} className={PRIMARY_BTN} data-testid="spending-define-ceiling">{px('pplSpgDefineCap')}</button>
                              {canReduce(n.suggestion) && (
                                <button type="button" onClick={() => { setReduced(null); setReducing({ suggestion: n.suggestion, title: n.name }); }} disabled={busy} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
                                  <TrendingDown className="h-4 w-4" aria-hidden="true" />{tx('reviewReduce')}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      );
    }

    if (block === 'watch') {
      return (
        <section key={block} className={CARD} aria-labelledby="spending-watch-title" data-testid="spending-block-watch">
          <h2 id="spending-watch-title" className={BLOCK_TITLE}>{px('pplSpgWatchTitle')}</h2>
          <ul className="mt-1 divide-y divide-rc-line">
            {sections.watch.map((s) => {
              const title = suggestionTitle(s, categoryLabel);
              const amount = suggestionAmount(s);
              return (
                <li key={`${s.kind}:${s.key}`} className="py-3" data-testid="spending-watch-item">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-sm font-medium text-rc-ink">{title}</span>
                    <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{reviewMoney(amount.cents)}</span>
                  </div>
                  <p className="text-xs font-medium text-rc-amber">{watchWhy(s.kind)}</p>
                  <p className="text-xs text-rc-ink2">{suggestionDetail(s, tx as never, reviewMoney)}</p>
                  <div className="mt-2">
                    <button type="button" onClick={() => void onDismiss(s, title)} disabled={busy} className={SMALL_BTN}>{tx('reviewDismiss')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      );
    }

    if (block === 'cut') {
      const data = review.data!;
      return (
        <section key={block} id="spending-cut" className={CARD} aria-labelledby="spending-cut-title" data-testid="spending-block-cut">
          <h2 id="spending-cut-title" className={BLOCK_TITLE}>{px('pplSpgCutTitle')}</h2>
          {(() => {
            const count = sections.cut.length + sections.renegotiate.length;
            return (
              <button type="button" onClick={() => setCutOpen((v) => !v)} aria-expanded={cutOpen} aria-controls="spending-cut-list" className={`${TOUCH} mt-1 flex w-full items-center justify-between gap-2 text-left`} data-testid="spending-cut-open">
                <span className="text-base font-semibold text-rc-ink" data-testid="spending-year-total">
                  {data.totals.yearlyCents > 0
                    ? px('pplSpgCutSummary', { amount: reviewMoney(data.totals.yearlyCents) })
                    : data.totals.realizedCents > 0
                      ? tx('reviewRealizedTotal', { amount: reviewMoney(data.totals.realizedCents) })
                      : tx('reviewDecisionsTitle')}
                </span>
                <span className="flex flex-none items-center gap-1 text-xs text-rc-ink2">
                  {count > 0 && (count === 1 ? px('pplSpgCutCountOne') : px('pplSpgCutCount', { count }))}
                  <ChevronDown className={`h-4 w-4 transition-transform ${cutOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </span>
              </button>
            );
          })()}
          {cutOpen && (<div id="spending-cut-list">
          {!canDecideMonth && sections.cut.length > 0 && <p className="mt-1 text-xs text-rc-ink2">{tx('reviewDecideTooOld')}</p>}
          <ul className="mt-1 divide-y divide-rc-line">
            {sections.cut.map((s) => {
              const title = suggestionTitle(s, categoryLabel);
              const amount = suggestionAmount(s);
              const key = `${s.kind}:${s.key}`;
              const open = openSuggestion === key;
              return (
                <li key={key} data-testid="spending-cut-item">
                  <button type="button" onClick={() => setOpenSuggestion(open ? null : key)} aria-expanded={open} aria-controls={`spending-suggestion-${key}`} className={`${TOUCH} flex w-full items-baseline justify-between gap-3 py-2 text-left`} data-testid="spending-cut-item-open">
                    <span className="min-w-0 break-words text-sm font-medium text-rc-ink">{title}</span>
                    <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">
                      {amount.period === 'year' ? tx('reviewPerYear', { amount: reviewMoney(amount.cents) }) : tx('reviewOnce', { amount: reviewMoney(amount.cents) })}
                    </span>
                  </button>
                  {open && (
                    <div id={`spending-suggestion-${key}`} className="pb-3">
                      <p className="text-xs text-rc-ink2">{suggestionDetail(s, tx as never, reviewMoney)}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {canDecide(s) && canDecideMonth && (
                          <button type="button" onClick={() => { setActionError(null); setDeciding({ suggestion: s, title }); }} disabled={busy} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
                            <Scissors className="h-4 w-4" aria-hidden="true" />{tx('reviewCancelled')}
                          </button>
                        )}
                        <button type="button" onClick={() => void onDismiss(s, title)} disabled={busy} className={SMALL_BTN}>{tx('reviewDismiss')}</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {sections.renegotiate.length > 0 && (
            <div className={sections.cut.length > 0 ? 'mt-2 border-t border-rc-line pt-3' : 'mt-2'} data-testid="spending-renegotiate">
              <h3 className="text-sm font-semibold text-rc-ink">{tx('reviewRenegotiateTitle')}</h3>
              <p className="text-xs text-rc-ink2">{tx('reviewRenegotiateHint')}</p>
              <ul className="divide-y divide-rc-line">
                {sections.renegotiate.map((s) => {
                  const title = suggestionTitle(s, categoryLabel);
                  return (
                    <li key={`${s.kind}:${s.key}`} className="py-3" data-testid="spending-renegotiate-item">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 break-words text-sm font-medium text-rc-ink">{title}</span>
                        <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{tx('reviewPerMonth', { amount: reviewMoney(s.monthlyCents ?? 0) })}</span>
                      </div>
                      <p className="text-xs text-rc-ink2">{suggestionDetail(s, tx as never, reviewMoney)}</p>
                      <div className="mt-2">
                        <button type="button" onClick={() => void onDismiss(s, title)} disabled={busy} className={SMALL_BTN}>{tx('reviewDismiss')}</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {(data.totals.realizedCents > 0 || decisions.length > 0) && (
            <div className={`${sections.cut.length > 0 || sections.renegotiate.length > 0 ? 'mt-2 border-t border-rc-line pt-3' : 'mt-2'}`} data-testid="spending-confirmed">
              <p className="text-sm font-semibold text-rc-green" data-testid="spending-realized">
                {data.totals.realizedCents > 0 ? tx('reviewRealizedTotal', { amount: reviewMoney(data.totals.realizedCents) }) : tx('reviewDecisionsTitle')}
              </p>
              <ul className="divide-y divide-rc-line">
                {decisions.map((d) => {
                  const name = decisionTitle(d, categoryLabel);
                  const tone = decisionTone(d.status);
                  const Icon = tone === 'good' ? CheckCircle2 : tone === 'bad' ? AlertTriangle : Clock;
                  return (
                    <li key={`${d.kind}:${d.key}`} className="py-3" data-testid="spending-decision">
                      <p className="text-sm font-medium text-rc-ink">{name}</p>
                      <p className={`flex items-start gap-2 text-xs ${DECISION_TONE[tone]}`}>
                        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{decisionLine(d, tx as never, reviewMoney)}</span>
                      </p>
                      <button type="button" onClick={() => void onUndecide(d)} disabled={busy} aria-label={tx('reviewUndoDecisionLabel', { name })} className={`${SMALL_BTN} mt-2`}>{tx('reviewUndoDecision')}</button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          </div>)}
        </section>
      );
    }

    if (block === 'comparison') {
      const v = comparisonView(overview.data?.monthlyComparison, money);
      return (
        <section key={block} className={CARD} aria-labelledby="spending-cmp-title" data-testid="spending-block-comparison">
          <h2 id="spending-cmp-title" className={BLOCK_TITLE}>{px('pplSpgComparisonTitle')}</h2>
          {overview.isError ? (
            <div role="alert" className="mt-2 space-y-2">
              <p className="text-sm text-rc-red">{px('pplSpgErrComparison')}</p>
              <button type="button" onClick={() => void overview.refetch()} className={SMALL_BTN}>{px('pplSpgRetry')}</button>
            </div>
          ) : !overview.data ? (
            <p role="status" className={`${MUTED} mt-2`}>{px('pplSpgLoading')}</p>
          ) : (
            <p className="mt-1 text-sm font-medium text-rc-ink" data-testid="spending-change">{v.change ?? px('pplSpgNoMonths')}</p>
          )}
        </section>
      );
    }

    return null;
  };

  const reviewBlocksReady = !!review.data;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4" data-testid="spending-screen">
      <h1 className="sr-only">{px('pplSpgScreenTitle')}</h1>

      {undo && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rc-line p-3 text-sm text-rc-ink">
          <span>{tx('reviewDismissed', { name: undo.title })}</span>
          <button type="button" onClick={() => void onUndo()} disabled={busy} aria-label={tx('reviewUndoDismissLabel', { name: undo.title })} className={SMALL_BTN}>{tx('reviewUndo')}</button>
        </p>
      )}
      {reduced && <ReductionDoneNotice saved={reduced.saved} title={reduced.title} tx={tx} money={reviewMoney} />}
      {actionError && <p role="alert" className="text-sm text-rc-red">{actionError}</p>}
      {review.isError && <p role="alert" className="text-sm text-rc-red" data-testid="spending-review-error">{px('pplSpgErrReview')}</p>}

      {blocks.filter((b) => reviewBlocksReady || (b !== 'watch' && b !== 'cut')).map(renderBlock)}

      <CeilingDialog target={ceilingTarget} viewMonth={monthKey} baseReais={baseReais} householdId={householdId ?? undefined} money={money}
        spentOf={(name) => spentInMonth(name, summaryRows, overview.data?.categoryBreakdown, summary.data?.usualMeasure)}
        usualMeasure={summary.data?.usualMeasure}
        onClose={() => setCeilingTarget(null)} onSaved={(message) => { setCeilingTarget(null); setSaved(message); }} />
      <ReduceCategoryDialog target={reducing} householdId={householdId ?? undefined} month={monthKey} tx={tx} money={reviewMoney}
        onClose={() => setReducing(null)}
        onDone={(savedReduction, title) => { setReducing(null); setReduced({ saved: savedReduction, title }); }} />
      <DecideDialog target={deciding} householdId={householdId ?? undefined} month={monthKey} tx={tx} onClose={() => setDeciding(null)} />
    </div>
  );
}
