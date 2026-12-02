import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Scissors, TrendingDown } from 'lucide-react';
import MonthSelector from '../components/mobile/MonthSelector';
import { ReduceCategoryDialog } from '../components/review/ReduceCategoryDialog';
import { ReductionDoneNotice } from '../components/review/ReductionDoneNotice';
import { CeilingDialog, type CeilingTarget } from '../components/spending/CeilingDialog';
import { DecideDialog } from '../components/spending/DecideDialog';
import { IncomeBaseDialog } from '../components/spending/IncomeBaseDialog';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import { useSelectedMonth } from '../context/SelectedMonthContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useIsMobileShell } from '../hooks/useIsMobileShell';
import { useToday } from '../hooks/useToday';
import { useBudgetSummary, useIncomeBase, useSetIncomeBase } from '../hooks/api/useBudgets';
import { useCategories } from '../hooks/api/useCategories';
import { useHomeSummary } from '../hooks/api/useHomeSummary';
import { useDismissSuggestion, useReview, useUndecideSuggestion, useUndismissSuggestion } from '../hooks/api/useReview';
import { useDashboardOverview } from '../hooks/api/useTransactions';
import { getCategoryDisplayName } from '../lib/enums';
import { formatCurrency } from '../utils/format';
import { monthOfDayKey } from '../utils/currentDay';
import {
  canDecide,
  canReduce,
  decisionAllowed,
  decisionLine,
  decisionTitle,
  decisionTone,
  reais,
  suggestionAmount,
  suggestionDetail,
  suggestionTitle,
  type ReductionPreview,
  type ReviewDecision,
  type ReviewSuggestion,
} from '../utils/review';
import { reviewText, type ReviewTextKey } from '../utils/reviewTexts';
import {
  BUDGETS_PATH,
  REPORTS_PATH,
  WATCH_WHY,
  canEditCeilings,
  categoryRows,
  ceilingCategories,
  comparisonView,
  hasCut,
  incomeBaseLine,
  incomeBaseNotice,
  incomeBaseUpdate,
  noCeilingRows,
  spendingBlocks,
  spendingSections,
  type CeilingRow,
  type SpendingBlock,
  type SummaryRow,
} from '../utils/spendingScreen';
import { monthLabelPt } from '../utils/mobileShell';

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
const TONE_CHIP: Record<CeilingRow['tone'], string> = {
  ok: 'bg-rc-card2 text-rc-ink2',
  warn: 'bg-rc-amberSoft text-rc-amber',
  ahead: 'bg-rc-amberSoft text-rc-amber',
  forecast: 'bg-rc-amberSoft text-rc-amber',
  over: 'bg-rc-redSoft text-rc-red',
};
const DECISION_TONE = {
  good: 'text-rc-green',
  bad: 'text-rc-amber',
  neutral: 'text-rc-ink2',
} as const;

/**
 * The Gastos screen, P27 L6 (specs/redesign-enxuto.md section 7): at most five blocks, in the order of the spec.
 * 1. categories against the ceiling (with the income base on top); 2. para olhar; 3. onde cortar, with the confirmed
 * savings at its end; 4. the comparison of the last months; 5. the link to "Mais relatórios".
 * Where the data comes from: GET /budgets/summary (ceilings already resolved in reais), GET /dashboard/home (the same
 * situation the Início shows), GET /review (the P26 suggestions and decisions), GET /budgets/income-base and
 * GET /dashboard/overview (the last months). Nothing is computed here beyond layout; a ceiling that is `null` is
 * "sem teto calculável", never zero.
 */
export default function Spending() {
  const { t } = useI18n();
  const tx: Tx = (key, vars) => reviewText(t, key, vars);
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();
  const { monthKey } = useSelectedMonth();
  const today = useToday();
  const currentMonth = monthOfDayKey(today);
  const isMobile = useIsMobileShell();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);
  const reviewMoney = (cents: number): string => formatCurrency(reais(cents), baseCurrency);
  const editable = canEditCeilings(monthKey, currentMonth);

  const summary = useBudgetSummary({ householdId: householdId ?? '', month: monthKey });
  const home = useHomeSummary({ householdId: householdId ?? undefined, month: monthKey });
  const review = useReview({ householdId: householdId ?? undefined, month: monthKey });
  const incomeBase = useIncomeBase({ householdId: householdId ?? undefined, month: monthKey });
  const overview = useDashboardOverview({ householdId: householdId || undefined, month: monthKey });
  const categories = useCategories({ householdId: householdId ?? undefined });

  const customCategories = useMemo(
    () => (categories.data ?? []).filter((c) => !c.isSystem).map((c) => ({ id: c.id, name: c.name })),
    [categories.data],
  );
  const categoryLabel = (name: string): string =>
    name === 'GENERAL' ? ((t as unknown as Record<string, string>).general ?? 'Geral') : getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories);

  const baseReais = incomeBase.data?.current?.amount ?? null;
  const summaryRows = useMemo(() => (summary.data?.budgets ?? []) as SummaryRow[], [summary.data]);
  const ceilings = useMemo(() => ceilingCategories(summaryRows), [summaryRows]);
  const rows = useMemo(
    () => categoryRows(summaryRows, home.data, categoryLabel, money, baseReais),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summaryRows, home.data, baseReais, categories.data, baseCurrency],
  );
  const sections = useMemo(() => spendingSections(review.data?.suggestions, ceilings), [review.data, ceilings]);
  const noCeiling = useMemo(
    () => noCeilingRows(sections.noCeiling, categoryLabel, reviewMoney),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sections.noCeiling, categories.data, baseCurrency],
  );
  const decisions = review.data?.decisions ?? [];
  const blocks = spendingBlocks({
    hasWatch: sections.watch.length > 0,
    hasCut: hasCut({ cut: sections.cut, decisions }),
  });

  // Edits and decisions
  const dismiss = useDismissSuggestion();
  const undismiss = useUndismissSuggestion();
  const undecide = useUndecideSuggestion();
  const setBase = useSetIncomeBase();
  const busy = dismiss.isPending || undismiss.isPending || undecide.isPending || setBase.isPending;
  const [ceilingTarget, setCeilingTarget] = useState<CeilingTarget | null>(null);
  const [baseOpen, setBaseOpen] = useState(false);
  const [confirmingBase, setConfirmingBase] = useState(false);
  const [deciding, setDeciding] = useState<{ suggestion: ReviewSuggestion; title: string } | null>(null);
  const [reducing, setReducing] = useState<{ suggestion: ReviewSuggestion; title: string } | null>(null);
  const [reduced, setReduced] = useState<{ saved: ReductionPreview; title: string } | null>(null);
  const [undo, setUndo] = useState<{ kind: string; key: string; title: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const canDecideMonth = decisionAllowed(monthKey, today);

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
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
    if (await run(() => dismiss.mutateAsync({ householdId: householdId ?? undefined, kind: s.kind, key: s.key }))) setUndo({ kind: s.kind, key: s.key, title });
  };
  const onUndo = async () => {
    if (!undo) return;
    if (await run(() => undismiss.mutateAsync({ householdId: householdId ?? undefined, kind: undo.kind, key: undo.key }))) setUndo(null);
  };
  const onUndecide = (d: ReviewDecision) => run(() => undecide.mutateAsync({ householdId: householdId ?? undefined, kind: d.kind, key: d.key }));
  const notice = incomeBaseNotice(editable ? incomeBase.data : null, money);
  const confirmBaseUpdate = async () => {
    if (!notice) return;
    const ok = await run(() => setBase.mutateAsync(incomeBaseUpdate(notice.amount, currentMonth, householdId)));
    if (ok) {
      setConfirmingBase(false);
      setSaved(`Renda-base atualizada para ${money(Math.round(notice.amount * 100))}, valendo a partir de ${monthLabelPt(currentMonth)}.`);
    }
  };
  const openCeiling = (row: CeilingRow) => {
    setSaved(null);
    setCeilingTarget({ categoryName: row.categoryName, name: row.name, row: row.source });
  };

  const renderBlock = (block: SpendingBlock) => {
    if (block === 'categories') {
      return (
        <section key={block} className={CARD} aria-labelledby="spending-cat-title" data-testid="spending-block-categories">
          <h2 id="spending-cat-title" className={BLOCK_TITLE}>Categorias contra o teto</h2>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2" data-testid="spending-base">
            <p className="text-sm font-medium text-rc-ink" data-testid="spending-base-line">
              {incomeBase.isError ? 'Renda-base dos tetos: não deu para ler' : incomeBaseLine(incomeBase.data, money)}
            </p>
            {editable && (
              <button type="button" onClick={() => { setSaved(null); setBaseOpen(true); }} className={SMALL_BTN} data-testid="spending-base-edit">
                {incomeBase.data?.current ? 'Editar' : 'Definir'}
              </button>
            )}
          </div>
          {notice && (
            <div className="mt-2 rounded-xl bg-rc-amberSoft p-3 text-sm text-rc-ink" role="status" data-testid="spending-base-notice">
              <p>{notice.text}</p>
              {confirmingBase ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-rc-ink2">
                    Os percentuais passam a usar {money(Math.round(notice.amount * 100))} a partir de {monthLabelPt(currentMonth)}; os meses anteriores não mudam.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void confirmBaseUpdate()} disabled={busy} className={PRIMARY_BTN} data-testid="spending-base-confirm">Confirmar</button>
                    <button type="button" onClick={() => setConfirmingBase(false)} disabled={busy} className={SMALL_BTN}>Agora não</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmingBase(true)} className={`${SMALL_BTN} mt-2`} data-testid="spending-base-update">Atualizar</button>
              )}
            </div>
          )}

          {summary.isError ? (
            <div role="alert" className="mt-3 space-y-2" data-testid="spending-categories-error">
              <p className="text-sm text-rc-red">Não foi possível carregar os tetos.</p>
              <button type="button" onClick={() => void summary.refetch()} className={SMALL_BTN}>Tentar de novo</button>
            </div>
          ) : !summary.data ? (
            <p role="status" className={`${MUTED} mt-3`}>Carregando…</p>
          ) : rows.length === 0 && noCeiling.length === 0 ? (
            <p className={`${MUTED} mt-3`} data-testid="spending-categories-empty">Nenhuma categoria com teto em {monthLabelPt(monthKey)}.</p>
          ) : (
            <>
              <ul className="mt-3 space-y-4">
                {rows.map((row) => (
                  <li key={row.key} data-testid="spending-category">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold text-rc-ink">{row.name}</span>
                      <span className="flex-none text-xs tabular-nums text-rc-ink2">{row.amounts ?? ''}</span>
                    </div>
                    {row.kind === 'limited' && (
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                        <span className={`block h-full rounded-full ${TONE_BAR[row.tone]}`} style={{ width: `${row.percent}%` }} />
                      </span>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${row.kind === 'uncalculable' ? 'bg-rc-amberSoft text-rc-amber' : TONE_CHIP[row.tone]}`} data-testid="spending-situation">{row.situation}</span>
                    </div>
                    <p className="mt-1 text-xs text-rc-ink2" data-testid="spending-form">{row.formText}</p>
                    {editable && (
                      <div className="mt-1 flex flex-wrap gap-2">
                        <button type="button" onClick={() => openCeiling(row)} className={SMALL_BTN} data-testid="spending-edit-ceiling">Editar teto</button>
                        {row.kind === 'uncalculable' && row.form === 'share' && (
                          <button type="button" onClick={() => { setSaved(null); setBaseOpen(true); }} className={SMALL_BTN}>Definir a renda-base</button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {noCeiling.length > 0 && (
                <div className={`${rows.length > 0 ? 'mt-4 border-t border-rc-line pt-3' : 'mt-3'}`} data-testid="spending-no-ceiling">
                  <p className="text-sm font-semibold text-rc-ink">Sem teto e acima do normal</p>
                  <ul className="divide-y divide-rc-line">
                    {noCeiling.map((n) => (
                      <li key={n.key} className="py-3" data-testid="spending-no-ceiling-row">
                        <p className="text-sm font-medium text-rc-ink">{n.name}</p>
                        <p className="text-xs text-rc-ink2">{n.line}</p>
                        {editable && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" onClick={() => { setSaved(null); setCeilingTarget({ categoryName: n.categoryName, name: n.name, row: null }); }} className={PRIMARY_BTN} data-testid="spending-define-ceiling">Definir teto</button>
                            {canReduce(n.suggestion) && (
                              <button type="button" onClick={() => { setReduced(null); setReducing({ suggestion: n.suggestion, title: n.name }); }} disabled={busy} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
                                <TrendingDown className="h-4 w-4" aria-hidden="true" />{tx('reviewReduce')}
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      );
    }

    if (block === 'watch') {
      return (
        <section key={block} className={CARD} aria-labelledby="spending-watch-title" data-testid="spending-block-watch">
          <h2 id="spending-watch-title" className={BLOCK_TITLE}>Para olhar</h2>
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
                  <p className="text-xs font-medium text-rc-amber">{WATCH_WHY[s.kind] ?? ''}</p>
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
        <section key={block} className={CARD} aria-labelledby="spending-cut-title" data-testid="spending-block-cut">
          <h2 id="spending-cut-title" className={BLOCK_TITLE}>Onde cortar</h2>
          {data.totals.yearlyCents > 0 && (
            <p className="mt-1 text-base font-semibold text-rc-ink" data-testid="spending-year-total">{tx('reviewYearTotal', { amount: reviewMoney(data.totals.yearlyCents) })}</p>
          )}
          {!canDecideMonth && sections.cut.length > 0 && <p className="mt-1 text-xs text-rc-ink2">{tx('reviewDecideTooOld')}</p>}
          <ul className="mt-1 divide-y divide-rc-line">
            {sections.cut.map((s) => {
              const title = suggestionTitle(s, categoryLabel);
              const amount = suggestionAmount(s);
              return (
                <li key={`${s.kind}:${s.key}`} className="py-3" data-testid="spending-cut-item">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-sm font-medium text-rc-ink">{title}</span>
                    <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">
                      {amount.period === 'year' ? tx('reviewPerYear', { amount: reviewMoney(amount.cents) }) : tx('reviewOnce', { amount: reviewMoney(amount.cents) })}
                    </span>
                  </div>
                  <p className="text-xs text-rc-ink2">{suggestionDetail(s, tx as never, reviewMoney)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {canDecide(s) && canDecideMonth && (
                      <button type="button" onClick={() => { setActionError(null); setDeciding({ suggestion: s, title }); }} disabled={busy} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
                        <Scissors className="h-4 w-4" aria-hidden="true" />{tx('reviewCancelled')}
                      </button>
                    )}
                    <button type="button" onClick={() => void onDismiss(s, title)} disabled={busy} className={SMALL_BTN}>{tx('reviewDismiss')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {(data.totals.realizedCents > 0 || decisions.length > 0) && (
            <div className={`${sections.cut.length > 0 ? 'mt-2 border-t border-rc-line pt-3' : 'mt-2'}`} data-testid="spending-confirmed">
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
        </section>
      );
    }

    if (block === 'comparison') {
      const v = comparisonView(overview.data?.monthlyComparison, money);
      return (
        <section key={block} className={CARD} aria-labelledby="spending-cmp-title" data-testid="spending-block-comparison">
          <h2 id="spending-cmp-title" className={BLOCK_TITLE}>Gastos dos últimos meses</h2>
          {overview.isError ? (
            <div role="alert" className="mt-2 space-y-2">
              <p className="text-sm text-rc-red">Não foi possível carregar o comparativo.</p>
              <button type="button" onClick={() => void overview.refetch()} className={SMALL_BTN}>Tentar de novo</button>
            </div>
          ) : !overview.data ? (
            <p role="status" className={`${MUTED} mt-2`}>Carregando…</p>
          ) : v.rows.length === 0 ? (
            <p className={`${MUTED} mt-2`}>Ainda não há meses para comparar.</p>
          ) : (
            <>
              {v.change && <p className="mt-1 text-sm font-medium text-rc-ink" data-testid="spending-change">{v.change}</p>}
              <ul className="mt-2 space-y-2">
                {v.rows.map((r) => (
                  <li key={r.month} className="flex items-center gap-3" data-testid="spending-month">
                    <span className="w-10 flex-none text-xs font-medium capitalize text-rc-ink2">{r.month}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                      <span className="block h-full rounded-full bg-rc-accent" style={{ width: `${r.percent}%` }} />
                    </span>
                    <span className="w-24 flex-none text-right text-xs tabular-nums text-rc-ink">{r.expense}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      );
    }

    return (
      <section key={block} className={CARD} aria-label="Mais relatórios" data-testid="spending-block-more">
        <Link to={REPORTS_PATH} className={`flex ${TOUCH} items-center justify-between text-sm font-semibold text-rc-accentInk`} data-testid="spending-more-reports">
          Mais relatórios<ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link to={BUDGETS_PATH} className={`flex ${TOUCH} items-center justify-between border-t border-rc-line text-xs text-rc-ink2`} data-testid="spending-all-budgets">
          Todos os orçamentos<ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>
    );
  };

  const reviewBlocksReady = !!review.data;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4" data-testid="spending-screen">
      <h1 className="sr-only">Gastos</h1>
      {!isMobile && <div className="flex"><MonthSelector /></div>}

      {saved && <p role="status" className="rounded-xl border border-rc-line p-3 text-sm text-rc-ink" data-testid="spending-saved">{saved}</p>}
      {undo && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rc-line p-3 text-sm text-rc-ink">
          <span>{tx('reviewDismissed', { name: undo.title })}</span>
          <button type="button" onClick={() => void onUndo()} disabled={busy} aria-label={tx('reviewUndoDismissLabel', { name: undo.title })} className={SMALL_BTN}>{tx('reviewUndo')}</button>
        </p>
      )}
      {reduced && <ReductionDoneNotice saved={reduced.saved} title={reduced.title} tx={tx} money={reviewMoney} />}
      {actionError && <p role="alert" className="text-sm text-rc-red">{actionError}</p>}
      {review.isError && <p role="alert" className="text-sm text-rc-red" data-testid="spending-review-error">Não foi possível revisar o mês. Os blocos de revisão não aparecem.</p>}

      {blocks.filter((b) => reviewBlocksReady || (b !== 'watch' && b !== 'cut')).map(renderBlock)}

      <CeilingDialog target={ceilingTarget} viewMonth={monthKey} baseReais={baseReais} householdId={householdId ?? undefined} money={money}
        onClose={() => setCeilingTarget(null)} onSaved={(message) => { setCeilingTarget(null); setSaved(message); }} />
      <IncomeBaseDialog open={baseOpen} view={incomeBase.data} currentMonth={currentMonth} householdId={householdId ?? undefined} money={money}
        onClose={() => setBaseOpen(false)} onSaved={(message) => { setBaseOpen(false); setSaved(message); }} />
      <ReduceCategoryDialog target={reducing} householdId={householdId ?? undefined} month={monthKey} tx={tx} money={reviewMoney}
        onClose={() => setReducing(null)}
        onDone={(savedReduction, title) => { setReducing(null); setReduced({ saved: savedReduction, title }); }} />
      <DecideDialog target={deciding} householdId={householdId ?? undefined} month={monthKey} tx={tx} onClose={() => setDeciding(null)} />
    </div>
  );
}
