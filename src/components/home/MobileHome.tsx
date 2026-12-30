import { useMemo, useState, type ReactNode } from 'react';
import BillOccurrenceActions from '../recurring/BillOccurrenceActions';
import FirstUseGuide from './FirstUseGuide';
import { useFirstUse } from '../../hooks/useFirstUse';
import { isLoadFailure } from '../../utils/loadFailure';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Circle, Clock, Inbox, Loader2, X } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { useI18n } from '../../context/I18nContext';
import { useSelectedMonth } from '../../context/SelectedMonthContext';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useAccounts } from '../../hooks/api/useAccounts';
import { useCaptureBacklog, useCaptures, useCapturesCount } from '../../hooks/api/useCaptures';
import { useCategories } from '../../hooks/api/useCategories';
import { useHomeSummary } from '../../hooks/api/useHomeSummary';
import { useOpenFinanceBalances, useOpenFinanceCards, useOpenFinancePortfolio } from '../../hooks/api/useOpenFinance';
import { useDashboardOverview, useTransactions } from '../../hooks/api/useTransactions';
import { useCashFlow } from '../../hooks/api/useCashFlow';
import { useMonthForecast } from '../../hooks/api/useMonthForecast';
import MonthForecastCard from './MonthForecastCard';
import { monthForecastOf } from '../../utils/monthForecast';
import { useBillsCashFlow, useBillsRecurrences, usePaidMonthExpenses } from '../../hooks/api/useBillsChecklist';
import { useBillPayments } from '../../hooks/useBillPayments';
import { getCategoryDisplayName } from '../../lib/enums';
import { formatCurrency } from '../../utils/format';
import { addDays, allEvents, buildDailySeries, cashAccounts, firstNegativeDate } from '../../utils/cashFlow';
import {
  FILTER_ALL,
  FILTER_OVERDUE,
  billAction,
  billsProgress,
  billsTotalCents,
  buildBills,
  buildDayPills,
  dayNumber,
  filterBills,
  monthEnd,
  monthStart,
  normalizeFilter,
  paidIds,
  recurrenceMap,
  type Bill,
} from '../../utils/billsChecklist';
import {
  USAGE_DAYS,
  accountUsage,
  balanceCells,
  billA11yName,
  billAmountText,
  billName,
  billDetail,
  billSituation,
  billsHeadline,
  billsHint,
  capturesLine,
  dayPillName,
  forecastPlan,
  homeBlocks,
  homeNotice,
  homeNoticeUrgent,
  leftoverHint,
  leftoverNote,
  leftoverTitle,
  projectedLeftover,
  leftoverBase,
  overduePillName,
  paidCounterText,
  savingsView,
  warningStrips,
  watchTarget,
  watchView,
  type BillSituationKind,
  type HomeBlock,
  type WarningStrip,
} from '../../utils/homeMobile';
import { monthLabel, monthNameOf } from '../../utils/mobileShell';
import { homeCount, homeTx, type HomeTx } from '../../utils/homeTexts';
import { EarlyDiscountNotice } from '../cashflow/EarlyDiscountBits';
import { CaptureBacklogStrip } from '../BankNoticeStrip';
import { appLocale } from '../../utils/locale';
import { leftoverWorking, moneyInAccounts } from '../../utils/moneyDefinitions';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const MUTED = 'text-sm text-rc-ink2';
const TOUCH = 'min-h-[44px]';
const PILL = `${TOUCH} min-w-[44px] shrink-0 rounded-xl border px-3 text-sm font-medium tabular-nums transition-colors`;
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
/** Pending bills shown inside the block; the sheet has all of them. */
const BILLS_SHOWN = 3;

/** Today as 'YYYY-MM-DD' in local time. */
const localDayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 'YYYY-MM-DD' as a local Date at midnight (the transaction list formats its dates with local fields). */
const localDate = (day: string): Date => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** An amount without the currency sign, for the narrow balance cells (the accessible name carries the full one). */
const plainAmount = (cents: number): string => new Intl.NumberFormat(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);

const SITUATION_CLS: Record<BillSituationKind, string> = {
  overdue: 'bg-rc-redSoft text-rc-red',
  pending: 'bg-rc-card2 text-rc-ink2',
  paid: 'bg-rc-greenSoft text-rc-green',
};

/**
 * The Início tab below 768 px, P27 L2 (specs/redesign-enxuto.md): at most four blocks, one notice line above them.
 * 1. the month's leftover with the balances and the captures still waiting (they are not in it yet);
 * 2. "Paguei todas as contas?": how many are left, the first ones, and a sheet with the full list and the payment;
 * 3. "Consegui economizar?": saved against the Investimentos budget, and the accumulated;
 * 4. "Para olhar": possible mistakes and the categories over or ahead of their budget, drawn only when there is one.
 * On desktop (P27 L9) the same component is the Início with `wide`: the blocks sit in two columns, nothing else changes.
 * The blocks come from `homeBlocks`, which keeps the ceiling. Blocks 3 and 4 come from GET /dashboard/home; the rest
 * from the same routes as before (cash flow, bills checklist, accounts, Open Finance checks).
 */
export default function MobileHome({ wide = false }: { wide?: boolean } = {}) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const hx = homeTx(t);
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();
  const { monthKey } = useSelectedMonth();
  const payments = useBillPayments();
  const { tx, doneKeys, markedIds } = payments;
  const [billsOpen, setBillsOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [mathOpen, setMathOpen] = useState(false);
  // P47 #06: the amount of each account opens with a tap on "Nas contas"
  const [accountsOpen, setAccountsOpen] = useState(false);

  const overview = useDashboardOverview({ householdId: householdId || undefined, month: monthKey });
  const accountsQuery = useAccounts({ householdId: householdId ?? '' });
  const cashFlow = useBillsCashFlow({ householdId: householdId ?? undefined });
  const captures = useCapturesCount(householdId ?? undefined);
  const captureList = useCaptures({ householdId: householdId ?? undefined, status: 'PENDING' });
  // P50 13: with the Caixa over the limit its line on top says the count; the leftover block does not repeat it
  const captureBacklog = useCaptureBacklog(householdId ?? undefined);
  const summary = useHomeSummary({ householdId: householdId ?? undefined, month: monthKey });
  const categories = useCategories({ householdId: householdId ?? undefined });
  const firstUse = useFirstUse(householdId);
  const data = cashFlow.data;
  const today = data?.period.from;
  const currency = data?.currency ?? baseCurrency;
  const money = (cents: number): string => formatCurrency(cents / 100, currency);

  const customCategories = useMemo(
    () => (categories.data ?? []).filter((c) => !c.isSystem).map((c) => ({ id: c.id, name: c.name })),
    [categories.data],
  );
  const categoryLabel = (name: string) => getCategoryDisplayName(name, t as unknown as Record<string, string>, customCategories);

  // The 30 days of transactions that rank the accounts by use (first page of 100: a ranking, not a ledger)
  const usageQuery = useTransactions({
    householdId: today ? householdId ?? undefined : undefined,
    startDate: today ? localDate(addDays(today, -(USAGE_DAYS - 1))) : undefined,
    endDate: today ? localDate(today) : undefined,
    limit: 100,
  });
  const paidQuery = usePaidMonthExpenses({ householdId: householdId ?? undefined, today });
  const recurrences = useBillsRecurrences(householdId ?? undefined);
  const recurrenceById = useMemo(() => recurrenceMap(recurrences.data), [recurrences.data]);

  const accounts = useMemo(() => cashAccounts(accountsQuery.data?.accounts ?? []), [accountsQuery.data]);
  const usage = useMemo(() => (today ? accountUsage(usageQuery.data?.data ?? [], today) : new Map<string, number>()), [usageQuery.data, today]);
  const cells = useMemo(
    () => balanceCells(accounts.filter((a) => a.id).map((a) => ({ id: a.id as string, name: a.name, balance: Number(a.balance) || 0 })), usage),
    [accounts, usage],
  );

  // P36: the total in the accounts is the server's definition (corrente, poupança, carteira); the old sum of the balances
  // listed here stays as the reserve for a backend that does not send it yet. Held back while the summary loads.
  const totalSettled = !(summary.isPending && !isLoadFailure(summary));
  const totalInAccountsCents = totalSettled && accounts.length > 0
    ? moneyInAccounts(summary.data?.moneyInAccountsCents, accounts.reduce((sum, a) => sum + Math.round((Number(a.balance) || 0) * 100), 0))
    : null;

  const events = useMemo(() => (data ? allEvents(data) : []), [data]);
  const bills = useMemo(() => (data && today ? buildBills(events, today, doneKeys, data.unassignedInvoices ?? []) : []), [data, today, events, doneKeys]);
  const negativeDate = useMemo(() => (data ? firstNegativeDate(buildDailySeries(data)) : null), [data]);
  const balances = useOpenFinanceBalances(householdId ?? undefined);
  const portfolios = useOpenFinancePortfolio(householdId ?? undefined);
  const cardChecks = useOpenFinanceCards(householdId ?? undefined);
  const notice = homeNotice(
    warningStrips({
      captures: 0,
      negativeDate,
      balances: balances.data ?? [],
      portfolios: portfolios.data ?? [],
      cards: cardChecks.data ?? [],
    }, hx),
    hx,
  );
  const noticeUrgent = notice ? homeNoticeUrgent(notice) : false;
  const waiting = capturesLine(
    captures.data ?? 0,
    (captureList.data?.pages ?? []).flatMap((p) => p.data).map((c) => ({ type: c.suggestion?.type ?? null, amount: c.suggestion?.amount ?? null, parsed: c.parsed })),
    money,
    hx,
    captureBacklog.data ?? null,
  );

  // The leftover is a cash forecast: what moved in the cash accounts in the month (the invoice paid counts, a card
  // purchase does not) plus what the cash flow still projects for it (recurrences, payroll, invoices). The current month reuses the 30-day answer above; a future month asks the shortest period that
  // reaches its end; a past month, or one past 90 days, shows only what was posted.
  const plan = forecastPlan(localDayKey(), monthKey);
  const monthFlow = useCashFlow({ householdId: plan.kind === 'flow' ? householdId ?? undefined : undefined, days: plan.kind === 'flow' ? plan.days : 30 });
  // A month ahead (up to 12) comes from the month forecast route and replaces the leftover card (P45 L4): same block,
  // so the ceiling of P27 holds. If the route fails the card falls back to the posted leftover, with the notice.
  const forecast = useMonthForecast({ householdId: plan.kind === 'month' ? householdId ?? undefined : undefined, from: monthKey, months: 1 });
  const forecastFailed = plan.kind === 'month' && isLoadFailure(forecast);
  const forecastLoading = plan.kind === 'month' && !forecastFailed && (!householdId || forecast.isPending);
  const showForecast = plan.kind === 'month' && !forecastFailed;
  const flowFailed = (plan.kind === 'flow' && isLoadFailure(monthFlow)) || forecastFailed;
  const flowLoading = plan.kind === 'flow' && !isLoadFailure(monthFlow) && (!householdId || monthFlow.isPending);
  const projected =
    overview.data && !flowLoading
      ? projectedLeftover({
          ...leftoverBase(overview.data),
          events: monthFlow.data && !flowFailed ? allEvents(monthFlow.data) : [],
          today: monthFlow.data?.period.from ?? localDayKey(),
          monthKey,
        })
      : null;
  const leftover = projected?.leftover ?? null;
  const reach = flowFailed ? 'beyond' : projected?.reach ?? 'forecast';
  const monthWord = monthNameOf(Number(monthKey.slice(5, 7)));
  const monthName = monthKey.slice(0, 4) === String(new Date().getFullYear()) ? monthWord : hx('homeMonthWithYear', { month: monthWord, year: monthKey.slice(0, 4) });
  const note = flowFailed
    ? hx('homeForecastUnavailable')
    : projected
      ? leftoverNote(projected.reach, monthName, projected.addedIncomeCents, projected.addedExpenseCents, money, hx)
      : null;

  const paidCount = today && !paidQuery.isPending && !isLoadFailure(paidQuery) ? paidIds(paidQuery.data?.data ?? [], monthStart(today), monthEnd(today), markedIds, recurrenceById).size : null;
  const watch = summary.data ? watchView(summary.data, categoryLabel, money, hx) : null;
  const blocks = homeBlocks({ hasWatch: !!watch && (watch.items.length > 0 || watch.categories.length > 0) });

  const renderBlock = (block: HomeBlock) => {
    if (block === 'leftover') {
      return (
        <section key={block} className={CARD} aria-labelledby="home-balance-title" data-testid="home-block-leftover">
          <h2 id="home-balance-title" className="text-sm font-semibold text-rc-ink">{showForecast ? hx('homeForecastTitle') : leftoverTitle(reach, hx)}</h2>
          <p className="sr-only">{monthLabel(monthKey)}</p>
          {showForecast ? (
            forecastLoading ? (
              <p role="status" className={`${MUTED} mt-2`}>{hx('homeLoading')}</p>
            ) : (
              <MonthForecastCard forecast={monthForecastOf(forecast.data, monthKey)} monthName={monthName} money={money} hx={hx} />
            )
          ) : (overview.isPending && !isLoadFailure(overview)) || flowLoading ? (
            <p role="status" className={`${MUTED} mt-2`}>{hx('homeLoading')}</p>
          ) : isLoadFailure(overview) || !leftover ? (
            <div role="alert" className="mt-2 space-y-2">
              <p className="text-sm text-rc-red">{hx('homeMonthLoadError')}</p>
              <button type="button" onClick={() => void overview.refetch()} className={`${TOUCH} rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>{hx('homeRetry')}</button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMathOpen((open) => !open)}
                aria-expanded={mathOpen}
                aria-controls="home-leftover-math"
                className={`${TOUCH} mt-1 block w-full text-left`}
                data-testid="home-leftover-toggle"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className={`block text-3xl font-bold tabular-nums ${leftover.tone === 'negative' ? 'text-rc-red' : leftover.tone === 'positive' ? 'text-rc-green' : 'text-rc-ink'}`} data-testid="home-leftover">
                    {money(leftover.cents)}
                  </span>
                  <span className="mt-2 flex flex-none items-center text-xs font-medium text-rc-accentInk">
                    {mathOpen ? hx('homeLeftoverHideMath') : hx('homeLeftoverSeeMath')}
                    <ChevronDown className={`h-4 w-4 transition-transform ${mathOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </span>
                </span>
              </button>
              {/* P47 #06: the sentences of the leftover open with "Ver a conta", with the math */}
              {mathOpen && (
                <div className="mt-1 space-y-1">
                  <p className="text-sm text-rc-ink2">{leftoverHint(leftover, money, hx)}</p>
                  {note && <p className="text-xs text-rc-ink2" data-testid="home-leftover-note">{note}</p>}
                </div>
              )}
              {mathOpen && projected && (
                <dl id="home-leftover-math" className="mt-2 space-y-1 rounded-xl bg-rc-card2 p-3 text-sm" data-testid="home-leftover-math">
                  {leftoverWorking(projected, money, hx).map((row) => (
                    <div key={row.id} className={`flex items-baseline justify-between gap-3 ${row.id === 'result' ? 'border-t border-rc-line pt-1 font-semibold text-rc-ink' : 'text-rc-ink2'}`}>
                      <dt>{row.label}</dt>
                      <dd className="tabular-nums">{row.amount}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          )}

          {totalInAccountsCents !== null && (
            <button type="button" onClick={() => setAccountsOpen((open) => !open)} aria-expanded={accountsOpen} aria-controls="home-balance-row"
              className={`${TOUCH} mt-3 flex w-full items-center justify-between gap-3 text-left text-sm text-rc-ink2`} data-testid="home-total-accounts">
              <span>{hx('homeInAccounts')}</span>
              <span className="flex items-center gap-1">
                <span className={`font-semibold tabular-nums ${totalInAccountsCents < 0 ? 'text-rc-red' : 'text-rc-ink'}`}>{money(totalInAccountsCents)}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${accountsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </span>
            </button>
          )}
          {cells.length > 0 && (accountsOpen || totalInAccountsCents === null) && (
            <div id="home-balance-row" role="group" aria-label={hx('homeBalancesGroup')} className={`${totalInAccountsCents !== null ? 'mt-2' : 'mt-4'} grid grid-cols-3 gap-2`} data-testid="home-balance-row">
              {cells.map((cell) => {
                const name = cell.kind === 'account' ? cell.name : homeCount(hx, 'homeMoreAccounts', cell.count);
                return (
                  <button
                    key={cell.kind === 'account' ? cell.id : 'more'}
                    type="button"
                    onClick={() => navigate('/app/accounts')}
                    aria-label={`${name}: ${money(cell.cents)}`}
                    className={`${TOUCH} min-w-0 rounded-xl bg-rc-card2 px-2 py-2 text-left`}
                  >
                    <span className="block truncate text-xs text-rc-ink2">{name}</span>
                    <span className={`block truncate text-sm font-semibold tabular-nums ${cell.cents < 0 ? 'text-rc-red' : 'text-rc-ink'}`}>{plainAmount(cell.cents)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {waiting && (
            <button
              type="button"
              onClick={() => navigate('/app/transactions')}
              data-testid="home-captures"
              className={`mt-3 flex w-full ${TOUCH} items-center gap-2 rounded-xl bg-rc-accentSoft px-3 text-left text-sm font-medium text-rc-accentInk`}
            >
              <Inbox className="h-4 w-4 flex-none" aria-hidden="true" />
              <span className="min-w-0 flex-1">{waiting}</span>
              <span className="flex-none text-xs font-semibold">{hx('homeConfirm')}</span>
            </button>
          )}
        </section>
      );
    }

    if (block === 'bills') {
      const headline = paidCount === null ? null : billsHeadline(billsProgress(bills, paidCount), hx);
      return (
        <button key={block} type="button" onClick={() => setBillsOpen(true)} className={`${CARD} block w-full text-left`} data-testid="home-block-bills">
          <span className="flex items-center justify-between gap-2">
            <span className={BLOCK_TITLE}>{hx('homeBillsQuestion')}</span>
            <span className="flex items-center text-xs font-medium text-rc-accentInk">{hx('homeSeeAll')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
          </span>
          {isLoadFailure(cashFlow) ? (
            <span className="mt-2 block text-sm text-rc-red">{tx('billsLoadError')}</span>
          ) : !headline || cashFlow.isPending ? (
            <span role="status" className={`${MUTED} mt-2 block`}>{tx('billsLoading')}</span>
          ) : headline.done ? (
            <span className="mt-2 flex items-center gap-2 font-semibold text-rc-ink" data-testid="home-bills-headline">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rc-greenSoft text-rc-green"><Check className="h-4 w-4" aria-hidden="true" /></span>
              {headline.title}
            </span>
          ) : (
            <>
              <span className="mt-1 block text-3xl font-bold text-rc-ink" data-testid="home-bills-headline">
                {headline.title} <span className="text-base font-medium text-rc-ink2">{headline.of}</span>
              </span>
              <span className="block text-sm tabular-nums text-rc-ink2">{hx('homeToPay', { amount: money(billsTotalCents(bills)) })}</span>
              <span className="mt-2 block divide-y divide-rc-line">
                {bills.slice(0, BILLS_SHOWN).map((bill) => (
                  <span key={bill.key} className="flex items-center justify-between gap-3 py-2" data-testid="home-bill">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-rc-ink">{billName(bill, hx)}</span>
                      <span className={`block truncate text-xs ${bill.overdue ? 'text-rc-red' : 'text-rc-ink2'}`}>{bill.overdue ? `${billSituation(bill, false, hx).label} · ` : ''}{billDetail(bill, hx)}</span>
                    </span>
                    <span className={`flex-none text-sm font-semibold tabular-nums ${bill.overdue ? 'text-rc-red' : 'text-rc-ink'}`}>{billAmountText(bill, money)}</span>
                  </span>
                ))}
              </span>
              {bills.length > BILLS_SHOWN && <span className="block pt-1 text-xs text-rc-ink2">{hx('homeAndMore', { count: bills.length - BILLS_SHOWN })}</span>}
            </>
          )}
        </button>
      );
    }

    if (block === 'savings') {
      const view = summary.data ? savingsView(summary.data.savings, money, hx) : null;
      if (isLoadFailure(summary)) {
        // Its own section, so the retry is not a button inside the block's button
        return (
          <section key={block} className={CARD} aria-labelledby="home-savings-title" data-testid="home-block-savings">
            <h2 id="home-savings-title" className={BLOCK_TITLE}>{hx('homeSavingsQuestion')}</h2>
            <div role="alert" className="mt-2 space-y-2">
              <p className="text-sm text-rc-red">{hx('homeSavingsLoadError')}</p>
              <button type="button" onClick={() => void summary.refetch()} className={`${TOUCH} rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>{hx('homeRetry')}</button>
            </div>
          </section>
        );
      }
      return (
        <button key={block} type="button" onClick={() => navigate('/app/savings')} className={`${CARD} block w-full text-left`} data-testid="home-block-savings">
          <span className="flex items-center justify-between gap-2">
            <span className={BLOCK_TITLE}>{hx('homeSavingsQuestion')}</span>
            <span className="flex items-center text-xs font-medium text-rc-accentInk">{hx('homeSavingsLink')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
          </span>
          {!view ? (
            <span role="status" className={`${MUTED} mt-2 block`}>{hx('homeLoading')}</span>
          ) : (
            <>
              {view.amount !== null && (
                <span className={`mt-1 block text-3xl font-bold tabular-nums ${view.done ? 'text-rc-green' : 'text-rc-ink'}`} data-testid="home-saved">{view.amount}</span>
              )}
              {view.percent !== null && (
                <span className="mt-2 block h-2 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                  <span className={`block h-full rounded-full ${view.done ? 'bg-rc-green' : 'bg-rc-accent'}`} style={{ width: `${view.percent}%` }} />
                </span>
              )}
              {/* P47 #06: a badge when the goal was hit; the accumulated left the front (it is in Economias) */}
              {view.done ? (
                <span className="mt-2 inline-block rounded-full bg-rc-greenSoft px-2 py-0.5 text-xs font-semibold text-rc-green" data-testid="home-goal-hit">{hx('homeSavingsHitBadge')}</span>
              ) : (
                <span className="mt-2 block text-sm text-rc-ink2">{view.line}</span>
              )}
            </>
          )}
        </button>
      );
    }

    // 'watch' is drawn only when it has something (homeBlocks), so `watch` is set here
    const w = watch!;
    return (
      <button key={block} type="button" onClick={() => navigate(watchTarget(summary.data!.watch))} className={`${CARD} block w-full text-left`} data-testid="home-block-watch">
        <span className="flex items-center justify-between gap-2">
          <span className={BLOCK_TITLE}>{hx('homeWatchTitle')}</span>
          <span className="flex items-center text-xs font-medium text-rc-accentInk">{hx('homeWatchLink')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
        </span>
        {w.itemsTitle && <span className="mt-1 block font-semibold text-rc-ink">{w.itemsTitle}</span>}
        {w.items.length > 0 && (
          <span className="block divide-y divide-rc-line">
            {w.items.map((item) => (
              <span key={item.key} className="flex items-center justify-between gap-3 py-2" data-testid="home-watch-item">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-rc-ink">{item.title}</span>
                  <span className="block truncate text-xs text-rc-ink2">{item.why}</span>
                </span>
                <span className="flex-none text-sm font-semibold tabular-nums text-rc-ink">{item.amount}</span>
              </span>
            ))}
          </span>
        )}
        {w.moreItems > 0 && <span className="block pb-1 text-xs text-rc-ink2">{hx('homeAndMore', { count: w.moreItems })}</span>}
        {w.categories.length > 0 && (
          <span className={`block space-y-3 ${w.items.length > 0 ? 'mt-2 border-t border-rc-line pt-3' : 'mt-2'}`}>
            {w.categories.map((c) => (
              <span key={c.key} className="block" data-testid="home-watch-category">
                {/* P47 #06: one value per category (how much passes); spent and ceiling are in Gastos */}
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-rc-ink">{c.name}</span>
                </span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
                  <span className={`block h-full rounded-full ${c.tone === 'over' ? 'bg-rc-red' : 'bg-rc-amber'}`} style={{ width: `${c.percent}%` }} />
                </span>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${c.tone === 'over' ? 'bg-rc-redSoft text-rc-red' : 'bg-rc-amberSoft text-rc-amber'}`}>{c.text}</span>
              </span>
            ))}
          </span>
        )}
      </button>
    );
  };

  // One notice: red on top when urgent (a balance), a discreet line at the end otherwise (P47 #06)
  const noticeNode = notice ? (
    <button
      type="button"
      onClick={() => (notice.to ? navigate(notice.to) : setNoticesOpen(true))}
      data-testid="home-notice"
      className={noticeUrgent
        ? `flex w-full ${TOUCH} items-center gap-3 rounded-2xl bg-rc-redSoft p-3 text-left`
        : `flex w-full ${TOUCH} items-center gap-2 rounded-2xl border border-rc-line px-3 text-left text-sm text-rc-ink2`}
    >
      <AlertTriangle className={noticeUrgent ? 'h-5 w-5 flex-none text-rc-red' : 'h-4 w-4 flex-none text-rc-amber'} aria-hidden="true" />
      {noticeUrgent ? (
        <span className="min-w-0 flex-1 text-sm text-rc-ink">
          <b className="block font-semibold">{notice.title}</b>
          <span className="block text-rc-ink2">{notice.subtitle}</span>
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate">{notice.title}</span>
      )}
      <ChevronRight className="h-4 w-4 flex-none text-rc-ink2" aria-hidden="true" />
    </button>
  ) : null;

  return (
    <div className={wide ? 'mx-auto w-full max-w-5xl space-y-4' : 'space-y-4'} data-testid="mobile-home">
      <h1 className="sr-only">{hx('homeScreenTitle')}</h1>

      {noticeUrgent && noticeNode}

      {/* P50 ticket 01: the Caixa de capturas over the limit, one line that opens it */}
      <CaptureBacklogStrip />

      {firstUse.steps && <FirstUseGuide steps={firstUse.steps} onNoCard={firstUse.dismissCard} />}

      {wide ? <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" data-testid="home-grid">{blocks.map(renderBlock)}</div> : blocks.map(renderBlock)}

      {/* P47 #06: a difference with the bank that is not about a balance is a discreet line at the end */}
      {!noticeUrgent && noticeNode}

      <HomeSheet open={billsOpen} onClose={() => setBillsOpen(false)} title={hx('homeSheetBills')} testId="home-bills-sheet" closeLabel={hx('homeClose')}>
        <BillsCard
          loading={!householdId || cashFlow.isPending}
          failed={isLoadFailure(cashFlow) || (!cashFlow.isPending && !data)}
          onRetry={() => void cashFlow.refetch()}
          bills={bills}
          today={today}
          currency={currency}
          money={money}
          recurrenceById={recurrenceById}
          payments={payments}
          paidCount={paidCount}
          onInvoice={(bill) => {
            const params = new URLSearchParams({ card: bill.sourceId });
            if (bill.invoiceMonth) params.set('month', bill.invoiceMonth);
            navigate(`/app/credit-cards?${params.toString()}`);
          }}
          tx={tx}
          hx={hx}
        />
      </HomeSheet>
      <HomeSheet open={noticesOpen} onClose={() => setNoticesOpen(false)} title={notice?.title ?? hx('homeSheetNotices')} testId="home-notices-sheet" closeLabel={hx('homeClose')}>
        <NoticeList
          items={notice?.items ?? []}
          onOpen={(to) => {
            setNoticesOpen(false);
            navigate(to);
          }}
        />
      </HomeSheet>

      {payments.dialog}
    </div>
  );
}

/** A sheet from the bottom; the Android back button closes it (useBackLayer), as the other sheets of the shell. */
function HomeSheet({ open, onClose, title, testId, closeLabel, children }: { open: boolean; onClose: () => void; title: string; testId: string; closeLabel: string; children: ReactNode }) {
  useBackLayer(open, onClose);
  if (!open) return null;
  const titleId = `${testId}-title`;
  return (
    <div className="fixed inset-0 z-[55] flex items-end bg-black/40 md:items-center md:justify-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-rc-bg p-4 md:max-w-xl md:rounded-2xl pb-[calc(env(safe-area-inset-bottom,0px)+16px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 id={titleId} className="text-base font-semibold text-rc-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="flex h-11 w-11 items-center justify-center text-rc-ink2">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The notices behind the "N diferenças com o banco" line; each one opens the screen whose number it changes. */
function NoticeList({ items, onOpen }: { items: readonly WarningStrip[]; onOpen: (to: string) => void }) {
  return (
    <ul className="divide-y divide-rc-line rounded-2xl border border-rc-line bg-rc-card">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => onOpen(item.to)} className={`flex w-full ${TOUCH} items-center gap-3 p-3 text-left`}>
            <span className="min-w-0 flex-1 text-sm">
              <b className="block font-semibold text-rc-ink">{item.title}</b>
              <span className="block text-rc-ink2">{item.subtitle}</span>
            </span>
            <ChevronRight className="h-4 w-4 flex-none text-rc-ink2" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface BillsCardProps {
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  bills: Bill[];
  today: string | undefined;
  currency: string;
  money: (cents: number) => string;
  recurrenceById: ReturnType<typeof recurrenceMap>;
  payments: ReturnType<typeof useBillPayments>;
  /** Paid bills of the month; null while it is not known (the counter is then left out). */
  paidCount: number | null;
  onInvoice: (bill: Bill) => void;
  tx: ReturnType<typeof useBillPayments>['tx'];
  hx: HomeTx;
}

/** "Contas a pagar": opens on "Todas" with the overdue ones on top; one tap on the circle pays a bill. */
function BillsCard({ loading, failed, onRetry, bills, today, currency, money, recurrenceById, payments, paidCount, onInvoice, tx, hx }: BillsCardProps) {
  const [filter, setFilter] = useState<string>(FILTER_ALL);
  const pills = useMemo(() => buildDayPills(bills), [bills]);
  const active = normalizeFilter(filter, bills);
  const visible = useMemo(() => filterBills(bills, active), [bills, active]);
  const progress = billsProgress(bills, paidCount ?? 0);
  const monthName = today ? monthNameOf(Number(today.slice(5, 7))) : '';
  const hint = billsHint(bills, monthName, hx);
  const counter = paidCount === null ? '' : paidCounterText(progress.paid, progress.total, hx);

  return (
    <section className={CARD} aria-labelledby="home-bills-title" data-testid="home-bills">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-bills-title" className="text-sm font-semibold text-rc-ink">{hx('homeBillsCardTitle')}</h2>
        {counter && <span className="text-xs tabular-nums text-rc-ink2">{counter}</span>}
      </div>

      {loading ? (
        <p role="status" className={`${MUTED} mt-2`}>{tx('billsLoading')}</p>
      ) : failed ? (
        <div role="alert" className="mt-2 space-y-2">
          <p className="text-sm text-rc-red">{tx('billsLoadError')}</p>
          <button type="button" onClick={onRetry} className={`${TOUCH} rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>{tx('billsRetry')}</button>
        </div>
      ) : (
        <>
          <p className="mt-1 text-2xl font-bold tabular-nums text-rc-ink" data-testid="home-bills-total">{money(billsTotalCents(bills))}</p>
          <p className="text-sm text-rc-ink2">
            {hint.lead}
            {hint.overdue && (
              <>
                {' · '}
                <span className="font-semibold text-rc-red">{hint.overdue}</span>
              </>
            )}
          </p>

          {bills.length > 0 && (
            <div role="group" aria-label={hx('homeDueDaysGroup')} className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
              <button type="button" aria-pressed={active === FILTER_ALL} onClick={() => setFilter(FILTER_ALL)} aria-label={hx('homeAllBillsAria')} className={`${PILL} ${active === FILTER_ALL ? 'border-rc-accent bg-rc-accent text-rc-onAccent' : 'border-rc-line text-rc-ink'}`}>
                {hx('homeFilterAll')}
              </button>
              {pills.overdue && (
                <button type="button" aria-pressed={active === FILTER_OVERDUE} aria-label={overduePillName(pills.overdue.count, hx)} onClick={() => setFilter(FILTER_OVERDUE)} className={`${PILL} ${active === FILTER_OVERDUE ? 'border-rc-red bg-rc-red text-rc-onRed' : 'border-rc-red text-rc-red'}`}>
                  {hx('homeFilterOverdue', { count: pills.overdue.count })}
                </button>
              )}
              {pills.days.map((pill) => (
                <button key={pill.date} type="button" aria-pressed={active === pill.date} aria-label={dayPillName(pill.date, pill.count, hx)} onClick={() => setFilter(pill.date)} className={`${PILL} ${active === pill.date ? 'border-rc-accent bg-rc-accent text-rc-onAccent' : 'border-rc-line text-rc-ink'}`}>
                  {dayNumber(pill.date)}
                </button>
              ))}
            </div>
          )}

          <ul className="mt-2 divide-y divide-rc-line">
            {visible.map((bill) => {
              const action = billAction(bill, recurrenceById);
              const payable = action.type === 'pay' || action.type === 'execute' || action.type === 'payNext' || action.type === 'reserve';
              const situation = billSituation(bill, false, hx);
              const name = billName(bill, hx);
              const busy = payments.busyKey === bill.key;
              return (
                <li key={bill.key} className="flex items-start gap-2 py-2" data-testid="home-bill">
                  <div className="flex h-11 w-11 flex-none items-center justify-center">
                    {payable ? (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={false}
                        disabled={payments.busy}
                        aria-label={billA11yName(bill, money, false, hx)}
                        onClick={() => void payments.mark(bill, action, today)}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-rc-ink3 disabled:opacity-60"
                      >
                        {busy ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : <Circle className="h-6 w-6" aria-hidden="true" />}
                      </button>
                    ) : (
                      <Clock className="h-5 w-5 text-rc-ink3" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 pt-2.5">
                    <p className="truncate text-sm font-medium text-rc-ink">{name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-rc-ink2">
                      <span className={`inline-flex flex-none items-center rounded-full px-2 py-0.5 font-semibold ${SITUATION_CLS[situation.kind]}`}>{situation.label}</span>
                      <span>{billDetail(bill, hx)}</span>
                    </p>
                    <EarlyDiscountNotice quote={bill.earlyDiscount} today={today} currency={currency} variant="rc" />
                    <BillOccurrenceActions bill={bill} recurrences={recurrenceById} variant="rc" />
                    {action.type === 'payNext' && (
                      <button
                        type="button"
                        disabled={payments.busy}
                        aria-label={hx('homePayNowAria', { name })}
                        onClick={() => void payments.mark(bill, action, today)}
                        className={`mt-2 inline-flex ${TOUCH} items-center justify-center gap-2 rounded-xl bg-rc-accent px-4 text-sm font-semibold text-rc-onAccent disabled:opacity-60`}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        {busy ? hx('homePaying') : hx('homePayNow')}
                      </button>
                    )}
                    {action.type === 'none' && <p className="mt-1 text-xs text-rc-ink2">{action.reason === 'later' ? tx('billsRecurrenceLater') : tx('billsNoAction')}</p>}
                    {action.type === 'invoice' && (
                      <button type="button" aria-label={hx('homePayInvoiceAria', { name })} onClick={() => onInvoice(bill)} className={`mt-2 ${TOUCH} rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>
                        {hx('homePayInvoice')}
                      </button>
                    )}
                  </div>
                  <p className={`flex-none whitespace-nowrap pt-2.5 text-sm font-semibold tabular-nums ${bill.overdue ? 'text-rc-red' : 'text-rc-ink'}`}>{billAmountText(bill, money)}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
