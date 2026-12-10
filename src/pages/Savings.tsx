import { useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToday } from '../hooks/useToday';
import { useSavingsScreen } from '../hooks/api/useSavingsScreen';
import { useOpenFinancePortfolio } from '../hooks/api/useOpenFinance';
import { usePortfolio } from '../hooks/api/usePortfolio';
import { monthOfDayKey } from '../utils/currentDay';
import { monthNameOf } from '../utils/mobileShell';
import { useI18n } from '../context/I18nContext';
import { homeTx, type HomeTx } from '../utils/homeTexts';
import { formatCurrency } from '../utils/format';
import { isLoadFailure } from '../utils/loadFailure';
import { offlineEmptyText, offlineEmptyTitle, screenLoadState } from '../utils/screenLoadState';
import {
  accumulatedBlock,
  confirmedBlock,
  hasConfirmed,
  incomeBlock,
  savedBlock,
  savingsBlocks,
  type SavingsBlock,
  type SavingsScreenData,
} from '../utils/savingsScreen';
import { savingsIsEmpty } from '../utils/firstUse';

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const MUTED = 'text-sm text-rc-ink2';
const TOUCH = 'min-h-[44px]';
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-rc-ink3';
const MORE = 'flex items-center text-xs font-medium text-rc-accentInk';

/**
 * The Economias tab, P27 L5 (specs/redesign-enxuto.md): at most five blocks, each answering "consegui economizar?".
 * 1. saved this month against the goal; 2. the accumulated (the big number is the Início's) with the lines that lead
 * to Metas, Investimentos, Patrimônio and Cartões; 3. the month's income; 4. the confirmed savings of the Revisão.
 * The month is always the current one: the selector exists only on Início, Extrato and Cartões. Everything comes from
 * GET /dashboard/savings (one request); the portfolio warning reuses the P25 check the Início reads.
 */
export default function Savings() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const hx = homeTx(t);
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();
  const today = useToday();
  const monthKey = monthOfDayKey(today);
  const monthName = monthNameOf(Number(monthKey.slice(5, 7)));
  const query = useSavingsScreen({ householdId: householdId ?? undefined, month: monthKey });
  const portfolios = useOpenFinancePortfolio(householdId ?? undefined);
  const portfolio = usePortfolio({ householdId: householdId ?? undefined }, !!householdId);
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);
  const online = useSyncExternalStore(onlineManager.subscribe.bind(onlineManager), () => onlineManager.isOnline());
  // The saved numbers stay on screen over a failed or paused refresh; with none saved, offline is told, not "Carregando…".
  const state = screenLoadState({ hasData: !!query.data, isError: isLoadFailure(query), fetchStatus: query.fetchStatus, online, unreachable: query.failureCount > 0 && (query.failureReason as { name?: string } | null)?.name === 'NetworkError' });

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4" data-testid="savings-screen">
      <h1 className="sr-only">{hx('savingsTitle')}</h1>
      {state === 'offline' ? (
        <section className={CARD} aria-labelledby="savings-offline-title" data-testid="savings-offline">
          <h2 id="savings-offline-title" className="text-sm font-semibold text-rc-ink">{offlineEmptyTitle()}</h2>
          <p role="status" className={`${MUTED} mt-2`}>{offlineEmptyText()}</p>
          <button type="button" onClick={() => void query.refetch()} className={`${TOUCH} mt-2 rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>{hx('homeRetry')}</button>
        </section>
      ) : state === 'error' ? (
        <section className={CARD} aria-labelledby="savings-error-title" data-testid="savings-error">
          <h2 id="savings-error-title" className="text-sm font-semibold text-rc-ink">{hx('savingsTitle')}</h2>
          <div role="alert" className="mt-2 space-y-2">
            <p className="text-sm text-rc-red">{hx('savingsLoadError')}</p>
            <button type="button" onClick={() => void query.refetch()} className={`${TOUCH} rounded-xl border border-rc-line px-4 text-sm font-medium text-rc-ink`}>{hx('homeRetry')}</button>
          </div>
        </section>
      ) : state === 'loading' || !query.data ? (
        <section className={CARD} data-testid="savings-loading">
          <p role="status" className={MUTED}>{hx('homeLoading')}</p>
        </section>
      ) : (
        <Blocks hx={hx} data={query.data} monthKey={monthKey} monthName={monthName} money={money} portfolios={portfolios.data ?? []} portfolio={portfolio.data ? { profitCents: portfolio.data.summary.profitCents, positionsCount: portfolio.data.summary.positionsCount } : null} onOpen={navigate} />
      )}
    </div>
  );
}

function Blocks({
  hx,
  data,
  monthKey,
  monthName,
  money,
  portfolios,
  portfolio,
  onOpen,
}: {
  hx: HomeTx;
  data: SavingsScreenData;
  /** The current month: the debt line is the debt of today, not of the month the saved copy was made on. */
  monthKey: string;
  monthName: string;
  money: (cents: number) => string;
  portfolios: Parameters<typeof accumulatedBlock>[2];
  portfolio: Parameters<typeof accumulatedBlock>[3];
  onOpen: (to: string) => void;
}) {
  const blocks = savingsBlocks({ hasConfirmed: hasConfirmed(data.confirmed) });

  const render = (block: SavingsBlock) => {
    if (block === 'saved') {
      const v = savedBlock(data.savings, money, hx);
      return (
        <button key={block} type="button" onClick={() => onOpen(v.to)} className={`${CARD} block w-full text-left`} data-testid="savings-block-saved">
          <span className="flex items-center justify-between gap-2">
            <span className={BLOCK_TITLE}>{hx('savingsSavedIn', { month: monthName })}</span>
            <span className={MORE}>{hx('savingsInvestments')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
          </span>
          {v.amount !== null && (
            <span className={`mt-1 block text-3xl font-bold tabular-nums ${v.done ? 'text-rc-green' : 'text-rc-ink'}`} data-testid="savings-saved">{v.amount}</span>
          )}
          {v.percent !== null && (
            <span className="mt-2 block h-2 overflow-hidden rounded-full bg-rc-card2" aria-hidden="true">
              <span className={`block h-full rounded-full ${v.done ? 'bg-rc-green' : 'bg-rc-accent'}`} style={{ width: `${v.percent}%` }} />
            </span>
          )}
          <span className={`${MUTED} mt-2 block`}>{v.line}</span>
        </button>
      );
    }

    if (block === 'accumulated') {
      const v = accumulatedBlock(data.accumulated, money, portfolios, portfolio, hx, { month: monthKey, cardDebt: data.cardDebt });
      return (
        <section key={block} className={CARD} aria-labelledby="savings-acc-title" data-testid="savings-block-accumulated">
          <h2 id="savings-acc-title" className={BLOCK_TITLE}>{hx('savingsAccumulated')}</h2>
          <p className="mt-1 text-3xl font-bold tabular-nums text-rc-ink" data-testid="savings-total">{v.total}</p>
          <p className="mt-1 text-xs text-rc-ink2">{v.note}</p>
          <ul className="mt-2 divide-y divide-rc-line">
            {v.rows.map((row) => (
              <li key={row.id}>
                <button type="button" onClick={() => onOpen(row.to)} className={`flex w-full ${TOUCH} items-center gap-3 py-2 text-left`} data-testid={`savings-row-${row.id}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-rc-ink">{row.title}</span>
                    {row.detail && <span className="block text-xs text-rc-ink2">{row.detail}</span>}
                    {row.warning && (
                      <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-rc-amber" data-testid="savings-portfolio-warning">
                        <AlertTriangle className="h-3.5 w-3.5 flex-none" aria-hidden="true" />{row.warning}
                      </span>
                    )}
                  </span>
                  {row.amount !== null && (
                    <span className={`flex-none text-sm font-semibold tabular-nums ${row.negative ? 'text-rc-red' : 'text-rc-ink'}`}>{row.amount}</span>
                  )}
                  <ChevronRight className="h-4 w-4 flex-none text-rc-ink2" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      );
    }

    if (block === 'income') {
      const v = incomeBlock(data.income, money, hx);
      return (
        <section key={block} className={CARD} aria-labelledby="savings-income-title" data-testid="savings-block-income">
          <h2 id="savings-income-title" className={BLOCK_TITLE}>{hx('savingsIncomeOf', { month: monthName })}</h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-bold tabular-nums text-rc-ink" data-testid="savings-income">{v.received}</span>
            <span className="text-sm text-rc-ink2">{v.expected ?? hx('savingsReceived')}</span>
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {v.links.map((link) => (
              <button key={link.to} type="button" onClick={() => onOpen(link.to)} className={`${TOUCH} rounded-xl bg-rc-card2 px-2 text-sm font-medium text-rc-ink`}>{link.label}</button>
            ))}
          </div>
        </section>
      );
    }

    const v = confirmedBlock(data.confirmed, money, hx);
    if (v.unavailable) {
      return (
        <section key={block} className={CARD} aria-labelledby="savings-conf-title" data-testid="savings-block-confirmed">
          <h2 id="savings-conf-title" className={BLOCK_TITLE}>{hx('savingsConfirmedTitle')}</h2>
          <p className={`${MUTED} mt-2`}>{hx('savingsUnavailable')}</p>
        </section>
      );
    }
    return (
      <button key={block} type="button" onClick={() => onOpen(v.to)} className={`${CARD} block w-full text-left`} data-testid="savings-block-confirmed">
        <span className="flex items-center justify-between gap-2">
          <span className={BLOCK_TITLE}>{hx('savingsConfirmedTitle')}</span>
          <span className={MORE}>{hx('savingsReview')}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
        </span>
        <span className="mt-1 block text-3xl font-bold tabular-nums text-rc-green" data-testid="savings-confirmed-total">{v.total}</span>
        <span className="mt-1 block divide-y divide-rc-line">
          {v.items.map((item) => (
            <span key={item.key} className="flex items-center justify-between gap-3 py-2" data-testid="savings-confirmed-item">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-rc-ink">{item.title}</span>
                <span className="block text-xs text-rc-ink2">{item.detail}</span>
              </span>
              <span className="flex-none text-sm font-semibold tabular-nums text-rc-green">{item.amount}</span>
            </span>
          ))}
        </span>
        {v.more && <span className="block pt-1 text-xs text-rc-ink2">{v.more}</span>}
      </button>
    );
  };

  return (
    <>
      {/* P41 L2: an Economias with nothing yet says how to start (it is not one of the blocks: it goes away by itself) */}
      {savingsIsEmpty(data) && (
        <section className={`${CARD} border-rc-accent`} aria-labelledby="savings-empty-title" data-testid="savings-empty">
          <h2 id="savings-empty-title" className="text-sm font-semibold text-rc-ink">{hx('savingsEmptyTitle')}</h2>
          <p className={`${MUTED} mt-1`}>{hx('savingsEmptyText')}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onOpen('/app/goals?new=1')} className={`${TOUCH} rounded-xl bg-rc-accentSoft px-2 text-sm font-semibold text-rc-accentInk`} data-testid="savings-empty-goal">{hx('savingsEmptyGoal')}</button>
            <button type="button" onClick={() => onOpen('/app/investments')} className={`${TOUCH} rounded-xl border border-rc-line px-2 text-sm font-medium text-rc-ink`} data-testid="savings-empty-invest">{hx('savingsEmptyInvest')}</button>
          </div>
        </section>
      )}
      {blocks.map(render)}
    </>
  );
}
