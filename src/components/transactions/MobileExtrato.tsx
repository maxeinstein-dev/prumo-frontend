import { useState, type ComponentType, type ReactNode } from 'react';
import { ChevronDown, CreditCard, Download, Search } from 'lucide-react';
import type { Transaction } from '../../types';
import { SHORT_FILTERS, activeFilterCount, showDayTotal, type ShortFilter } from '../../utils/extratoMobile';
import { TransactionFilters, type TransactionFiltersProps } from './TransactionFilters';
import { useBackLayer } from '../../hooks/useBackLayer';
import { LoadFailureNotice } from '../LoadFailureNotice';
import { BalanceNoticeStrip, CaptureBacklogStrip } from '../BankNoticeStrip';
import { useI18n } from '../../context/I18nContext';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';

const TOUCH = 'min-h-[44px]';

/** One row of the Extrato, already formatted by the page (the page owns the business rules). */
export interface ExtratoRowView {
  id: string;
  name: string;
  meta: string;
  /** P47 #05: paid with a card (an icon on the second line; a cash account shows nothing). */
  card?: boolean;
  /** P48 ticket 02: "estornada" / "estorno parcial" on a purchase with linked refunds (words, never a second number). */
  seal?: string;
  /** A credit that is not plain income ("estorno", "pagamento da fatura", "desconto na fatura"; utils/cardCredit.ts). */
  creditLabel?: string;
  icon: ComponentType<{ className?: string }>;
  amountText: string;
  positive: boolean;
  transaction: Transaction;
}

/** A day group: its header and the rows of the day. */
export interface ExtratoDayView {
  dayKey: string;
  label: string;
  totalText: string;
  totalPositive: boolean;
  rows: ExtratoRowView[];
}

export interface MobileExtratoProps {
  /** Capture box, rendered on top of the list (the page passes it in). */
  captureBox: ReactNode;
  /** The due-to-confirm panel of the page, shown above the search. */
  dueBox: ReactNode;
  searchInput: string;
  onSearchChange: (value: string) => void;
  shortFilter: ShortFilter;
  onShortFilterChange: (filter: ShortFilter) => void;
  days: ExtratoDayView[];
  loading: boolean;
  /** The list failed to load and there is nothing to show: a failure notice with a retry, never "Nenhum lançamento". */
  failed?: boolean;
  onRetry?: () => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onOpen: (transaction: Transaction) => void;
  onExport: () => void;
  /** The accounts the account filter offers (empty or one: no filter is drawn) and the one chosen ('all' for every one). */
  accountOptions: Array<{ id: string; name: string }>;
  accountId: string;
  onAccountChange: (accountId: string) => void;
  /** The line over the list: how many rows pass the filters and their total, already formatted. */
  summaryText: string | null;
  filters: Omit<TransactionFiltersProps, 'searchInput' | 'onSearchChange' | 'inSheet'>;
  /** P47 #24: "Próximos" (everything dated after today, of any month) is on, and how to turn it on or off. */
  upcoming?: boolean;
  onUpcomingChange?: (upcoming: boolean) => void;
  /** The search is looking at every month (something typed, no range, no "Próximos"): a line under the search says so. */
  searchAllMonths?: boolean;
}

/**
 * The Extrato of the mobile shell: caixa de capturas, busca, pílulas, "Mais filtros" (the page's own filters, plus
 * export and import, which the desktop has as buttons) and the list by day. Shown below 768 px.
 */
const MobileExtrato = ({
  captureBox,
  dueBox,
  searchInput,
  onSearchChange,
  shortFilter,
  onShortFilterChange,
  days,
  loading,
  failed = false,
  onRetry,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onOpen,
  onExport,
  accountOptions,
  accountId,
  onAccountChange,
  summaryText,
  filters,
  upcoming = false,
  onUpcomingChange,
  searchAllMonths = false,
}: MobileExtratoProps) => {
  const { t } = useI18n();
  const tx = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);
  const [moreOpen, setMoreOpen] = useState(false);
  useBackLayer(moreOpen, () => setMoreOpen(false));
  const empty = !loading && !failed && days.length === 0;
  const filterCount = activeFilterCount({ shortFilter, accountId, upcoming });

  return (
    <div>
      <h1 className="text-2xl font-light tracking-tight text-rc-ink">{tx('statementTitle')}</h1>

      {/* P27 L8: a balance different from the bank's is the number of this screen and of the Fluxo. */}
      <BalanceNoticeStrip className="mt-3" />
      {/* P50 ticket 01: the Caixa de capturas over the limit */}
      <CaptureBacklogStrip className="my-3" />

      {/* The 44 px rule reaches the buttons of the panels the Extrato embeds (they are sized for the desktop). */}
      <div className="[&_button]:min-h-[44px]">{dueBox}</div>
      {/* 12 px between the box and the search; the wrapper disappears when the box renders nothing. */}
      <div className="mb-3 empty:hidden">{captureBox}</div>

      {/* P47 #05: the search and "Filtros" on one line; the chips, the account and the total of the month open inside */}
      <div className="flex items-center gap-2">
        <label className={`flex min-h-[48px] min-w-0 flex-1 items-center gap-2 rounded-2xl border border-rc-line bg-rc-card px-3 text-rc-ink3`}>
          <Search className="h-5 w-5 flex-none" aria-hidden="true" />
          <span className="sr-only">{tx('statementSearchTransaction')}</span>
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tx('statementSearchTransaction')}
            aria-label={tx('statementSearchTransaction')}
            className={`${TOUCH} min-w-0 flex-1 border-0 bg-transparent text-base text-rc-ink placeholder:text-rc-ink3 focus:outline-none`}
          />
        </label>
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls="extrato-mais-filtros"
          onClick={() => setMoreOpen((v) => !v)}
          className={`min-h-[48px] flex flex-none items-center gap-1 rounded-2xl border border-rc-line bg-rc-card px-3 text-sm font-medium text-rc-ink2`}
          data-testid="extrato-filters-toggle"
        >
          {tx('statementFiltersButton')}
          {filterCount > 0 && <span className="rounded-full bg-rc-ink px-1.5 text-xs font-semibold text-rc-bg" aria-label={tx('statementFiltersOn', { count: filterCount })}>{filterCount}</span>}
          <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {searchAllMonths && (
        <p className="mt-1.5 px-1 text-[13px] text-rc-ink3" data-testid="extrato-search-scope">{tx('statementSearchAllMonths')}</p>
      )}

      {moreOpen && (
        <div id="extrato-mais-filtros" className="mt-3 space-y-3 rounded-2xl border border-rc-line bg-rc-card p-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label={tx('statementQuickFilters')}>
            {SHORT_FILTERS.map((f) => {
              const pressed = shortFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => onShortFilterChange(f.id)}
                  className={`${TOUCH} flex-none rounded-full border px-3.5 text-sm font-medium whitespace-nowrap ${
                    pressed ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink2'
                  }`}
                >
                  {tx(f.textKey)}
                </button>
              );
            })}
            {onUpcomingChange && (
              <button
                type="button"
                aria-pressed={upcoming}
                onClick={() => onUpcomingChange(!upcoming)}
                data-testid="extrato-upcoming"
                className={`${TOUCH} flex-none rounded-full border px-3.5 text-sm font-medium whitespace-nowrap ${
                  upcoming ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink2'
                }`}
              >
                {tx('statementFilterUpcoming')}
              </button>
            )}
          </div>
          {accountOptions.length > 1 && (
            <label className="flex min-h-[44px] items-center gap-2 rounded-2xl border border-rc-line bg-rc-card px-3 text-sm text-rc-ink2">
              <span className="flex-none">{tx('statementAccountFilter')}</span>
              <select
                value={accountId}
                onChange={(e) => onAccountChange(e.target.value)}
                data-testid="extrato-account-filter"
                className={`${TOUCH} min-w-0 flex-1 border-0 bg-transparent text-base text-rc-ink focus:outline-none`}
              >
                <option value="all">{tx('statementAllAccounts')}</option>
                {accountOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </select>
            </label>
          )}
          {!loading && summaryText && days.length > 0 && (
            <p className="px-0.5 text-[13px] tabular-nums text-rc-ink2" data-testid="extrato-total">{summaryText}</p>
          )}
          <div className="[&_button]:min-h-[44px] [&_input]:min-h-[44px]">
            <TransactionFilters {...filters} searchInput={searchInput} onSearchChange={onSearchChange} inSheet />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onExport} className={`${TOUCH} flex flex-1 items-center justify-center gap-2 rounded-xl border border-rc-line text-sm font-medium text-rc-ink`}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {tx('statementExportCsv')}
            </button>
          </div>
        </div>
      )}

      <div className="mt-2" aria-live="polite">
        {loading && <p role="status" className="py-6 text-center text-sm text-rc-ink3">{tx('statementLoadingTransactions')}</p>}
        {!loading && failed && onRetry && <LoadFailureNotice onRetry={onRetry} />}
        {empty && <p className="py-8 text-center text-sm text-rc-ink2">{tx('statementEmptyFilter')}</p>}
      </div>

      {!loading &&
        days.map((day) => (
          <section key={day.dayKey} aria-label={day.label}>
            <div className="mt-4 flex items-baseline justify-between gap-2 px-0.5 text-[13px] text-rc-ink2">
              <b className="font-semibold text-rc-ink">{day.label}</b>
              {showDayTotal(day.rows.length) && <span className={`font-semibold tabular-nums ${day.totalPositive ? 'text-rc-green' : ''}`}>{day.totalText}</span>}
            </div>
            <ul className="mt-1 rounded-2xl bg-rc-card px-2">
              {day.rows.map((row, index) => {
                const Icon = row.icon;
                return (
                  <li key={row.id} className={index > 0 ? 'border-t border-rc-line' : ''}>
                    <button
                      type="button"
                      onClick={() => onOpen(row.transaction)}
                      className="flex min-h-[56px] w-full min-w-0 items-center gap-3 py-2 text-left"
                    >
                      <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${row.positive ? 'bg-rc-greenSoft text-rc-green' : 'bg-rc-accentSoft text-rc-accentInk'}`}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-rc-ink">{row.name}</span>
                        {(row.meta || row.card || row.seal || row.creditLabel) && (
                          <span className="flex min-w-0 items-center gap-1 text-xs text-rc-ink3">
                            {row.meta && <span className="truncate">{row.meta}</span>}
                            {row.meta && row.card && <span aria-hidden="true">·</span>}
                            {row.card && <CreditCard role="img" className="h-3.5 w-3.5 flex-none" aria-label={tx('statementPaidByCard')} data-testid="extrato-card-icon" />}
                            {row.seal && (
                              <span data-testid="extrato-refund-seal" className="flex-none whitespace-nowrap rounded-full bg-rc-greenSoft px-1.5 py-px font-medium text-rc-green">
                                {row.seal}
                              </span>
                            )}
                            {row.creditLabel && (
                              <span data-testid="extrato-credit-label" className="flex-none whitespace-nowrap rounded-full border border-rc-line px-1.5 font-medium text-rc-ink2">
                                {row.creditLabel}
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                      <span className={`whitespace-nowrap font-semibold tabular-nums ${row.positive ? 'text-rc-green' : 'text-rc-ink'}`}>
                        {row.amountText}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

      {hasMore && !loading && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isLoadingMore}
          className={`${TOUCH} mt-4 w-full rounded-xl border border-rc-line text-sm font-medium text-rc-ink2 disabled:opacity-50`}
        >
          {isLoadingMore ? tx('statementLoading') : tx('statementLoadMore')}
        </button>
      )}
    </div>
  );
};

export default MobileExtrato;
