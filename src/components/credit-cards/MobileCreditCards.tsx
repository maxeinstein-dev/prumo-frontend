import { useId, useMemo, useRef, useState } from 'react';
import { isLoadFailure } from '../../utils/loadFailure';
import { MoreVertical, X } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import type { Account, Transaction } from '../../types';
import { useCardCommitment } from '../../hooks/api/useCardCommitment';
import { formatCurrency, parseDateFromAPI } from '../../utils/format';
import { format } from 'date-fns';
import {
  buildCommitmentRows,
  CHART_PAST_INVOICES,
  invoiceColumns,
  invoiceComparison,
  firstRiseRow,
  percentText,
  commitmentState,
  type CommitmentBadge,
  type CommitmentRow,
} from '../../utils/cardCommitment';
import { cardCommitmentText, type CardCommitmentTextKey } from '../../utils/cardCommitmentTexts';
import { installmentsLeftLine } from '../../utils/creditVsDebit';
import { monthLabel } from '../../utils/mobileShell';
import { appLocale } from '../../utils/locale';
import { makeCardsTx } from '../../utils/cardsTexts';
import { cardCreditKind, cardCreditLabel } from '../../utils/cardCredit';
import { statementText } from '../../utils/statementTexts';
import {
  approxPrefix,
  cardVisual,
  shadeHex,
  percentPt,
  shortAmount,
  shortMonthLabel,
  bestDayToBuyText,
  cardSituation,
  cardsScreenState,
  carouselIndex,
  columnHeights,
  usageBarWidth,
  usageTone,
} from '../../utils/cardsMobile';
import { openInvoiceLines, type StatementView } from '../../utils/invoiceStatement';
import { TransactionType } from '../../lib/enums';
import { TransactionActionsMenu } from '../TransactionActionsMenu';
import CardBankCheck from './CardBankCheck';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useOpenFinanceCards } from '../../hooks/api/useOpenFinance';
import { cardOptionsSections } from '../../utils/cardsScreen';
import { coveredLabel, mobileInvoiceAction, paidInvoiceHeadline, previousOpenLine } from '../../utils/invoicePayment';
import { useAppTx } from '../../utils/appTexts';
import { dayMonth } from '../../utils/locale';
import { cardDebtLine, cardDebtOf, debtFigures, type CardDebtData } from '../../utils/moneyDefinitions';
import { homeTx } from '../../utils/homeTexts';
import { useToday } from '../../hooks/useToday';
import { monthOfDayKey } from '../../utils/currentDay';

/** Limit figures of one card, from the same calculation the desktop page uses. */
export interface CardLimitFigures {
  available: number;
  limit: number;
  usagePercent: number;
  overLimit?: boolean;
}

export interface MobileCreditCardsProps {
  loading: boolean;
  /** The invoice request failed (the cards themselves loaded). */
  invoiceError: boolean;
  onRetryInvoice: () => void;
  cards: Account[];
  selectedAccount: Account | undefined;
  onSelectCard: (accountId: string) => void;
  limitsOf: (accountId: string) => CardLimitFigures | null;
  effectiveClosing: number | null;
  /** Null while the invoice is loading or when there is no statement for the month. */
  statementView: StatementView | null;
  invoiceLoading: boolean;
  /** What is left to pay of the invoice on screen (reais): 0 hides the "Pagar fatura" action. */
  invoiceTotal: number;
  isPaid: boolean;
  /** The invoice has payments tied to it (a partial payment leaves it open, and it can still be undone). */
  hasPayments?: boolean;
  /** What is still open of the earlier invoices (reais); 0 hides the line. */
  previousOpenAmount?: number;
  /** Months ('YYYY-MM') of the payments of other invoices that covered this one (it has no payment of its own to undo). */
  coveredByMonths?: string[];
  /** Tap on that line: opens the previous invoice. */
  onGoToPreviousOpen?: () => void;
  /** Name of the account that paid this statement, when the backend says so. */
  paidWithName: string | null;
  monthName: string;
  purchases: Transaction[];
  purchasesCount: number;
  hasMorePurchases: boolean;
  loadingMorePurchases: boolean;
  onLoadMorePurchases: () => void;
  onPay: () => void;
  onUndoPayment: () => void;
  onEditTransaction: (transaction: Transaction) => void;
  onDeleteTransaction: (transaction: Transaction) => void;
  onMarkAsPaid: (id: string, paid: boolean) => void;
  onViewTransaction: (transaction: Transaction) => void;
  onSplitShares?: (transaction: Transaction) => void;
  onNewCard: () => void;
  onEditCard: (account: Account) => void;
  onDeleteCard: (account: Account) => void;
  onNewPurchase: () => void;
  onImport: () => void;
  /** Review of the card's lines without receipt; undefined when the user cannot review. */
  onReview?: () => void;
  householdId?: string;
  baseCurrency: string;
  /** P36: the card debt of the household and of each card (parcels included, the invoice of the month apart); null or absent on an older backend. */
  cardDebt?: CardDebtData | null;
}

const money = (value: number, currency: string) => formatCurrency(value, currency);

const BTN_PRIMARY =
  'min-h-[44px] w-full rounded-md bg-rc-accent px-4 text-sm font-semibold text-rc-onAccent disabled:opacity-50';
const BTN_GHOST =
  'min-h-[44px] rounded-md border border-rc-line px-4 text-sm font-medium text-rc-ink';
const CARD_BLOCK = 'rounded-2xl bg-rc-card p-4';

/**
 * The Cartões screen below 768 px (P27 L8, four blocks): a carousel of cards (one at a time, snapping), the statement of
 * the card selected, its purchases and the next invoices. Limit and dates, the check with the bank and the list of all
 * the cards live in "Opções do cartão" (the three-dot sheet, with the card actions). A difference from the bank shows as
 * one strip per card above the carousel. Only presents; the numbers come from the page, which takes them from the same
 * hooks and calculations as the desktop page.
 */
export default function MobileCreditCards(props: MobileCreditCardsProps) {
  const { t } = useI18n();
  const ax = useAppTx();
  const cx = makeCardsTx(t);
  const locale = appLocale();
  const {
    loading,
    invoiceError,
    onRetryInvoice,
    cards,
    selectedAccount,
    onSelectCard,
    limitsOf,
    effectiveClosing,
    statementView,
    invoiceLoading,
    invoiceTotal,
    isPaid,
    hasPayments = false,
    previousOpenAmount = 0,
    coveredByMonths = [],
    paidWithName,
    monthName,
    purchases,
    purchasesCount,
    hasMorePurchases,
    loadingMorePurchases,
    onLoadMorePurchases,
    householdId,
    baseCurrency,
    cardDebt = null,
  } = props;
  const hx = homeTx(t);
  // The invoice told in the debt lines is the one of the current month, whatever month the header shows.
  const debtMonth = monthOfDayKey(useToday());
  const debtMoney = (cents: number): string => money(cents / 100, baseCurrency);
  const householdDebt = cardDebtLine(debtFigures(cardDebt, null), debtMonth, debtMoney, hx);
  const cardDebtText = selectedAccount?.id ? cardDebtLine(cardDebtOf(cardDebt, selectedAccount.id), debtMonth, debtMoney, hx) : null;

  // Under an open or a closed invoice: pay it (an open one counts as a payment of that invoice); a partial payment leaves
  // it open, so the payments already made can still be undone.
  const invoiceAction = mobileInvoiceAction({ state: statementView?.state ?? null, isPaid, amountToPay: invoiceTotal }, cx, locale);
  const [purchasesOpen, setPurchasesOpen] = useState(false);
  // P47 #03: "N compras" beside "Pagar fatura"; the list opens under them
  const purchasesToggle = (
    <button
      type="button"
      onClick={() => setPurchasesOpen((open) => !open)}
      aria-expanded={purchasesOpen}
      aria-controls="card-purchases"
      className={`${BTN_GHOST} flex-1`}
      data-testid="card-purchases-toggle"
    >
      {cx(purchasesCount === 1 ? 'cardsPurchaseOne' : 'cardsPurchaseOther', { count: purchasesCount })}
    </button>
  );
  const purchasesList = (
    <div id="card-purchases" hidden={!purchasesOpen}>
      {purchasesOpen && (
        <PurchaseList
          purchases={purchases}
          loading={invoiceLoading}
          hasMore={hasMorePurchases}
          loadingMore={loadingMorePurchases}
          onLoadMore={onLoadMorePurchases}
          baseCurrency={baseCurrency}
          onEdit={props.onEditTransaction}
          onDelete={props.onDeleteTransaction}
          onMarkAsPaid={props.onMarkAsPaid}
          onView={props.onViewTransaction}
          onSplitShares={props.onSplitShares}
        />
      )}
    </div>
  );
  const payActions = (
    <>
      <div className="flex gap-2">
        {invoiceAction.kind === 'pay' && (
          <button type="button" onClick={props.onPay} className={`${BTN_PRIMARY} flex-1`}>
            {invoiceAction.label}
          </button>
        )}
        {purchasesToggle}
      </div>
      {hasPayments && (
        <button type="button" onClick={props.onUndoPayment} className={`${BTN_GHOST} w-full text-rc-red`}>
          {cx('cardsUndoPayment')}
        </button>
      )}
      {purchasesList}
    </>
  );
  const [index, setIndex] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  // The Android back button closes the three-dot menu and "Ver compras" before it leaves the screen (below 768 px).
  useBackLayer(moreOpen, () => setMoreOpen(false));
  useBackLayer(purchasesOpen, () => setPurchasesOpen(false));
  const scrollerRef = useRef<HTMLDivElement>(null);
  const screen = cardsScreenState({ loading, error: false, cardCount: cards.length });

  if (screen === 'loading') {
    return (
      <p role="status" className="py-10 text-center text-sm text-rc-ink2">
        {cx('cardsLoading')}
      </p>
    );
  }

  if (screen === 'empty') {
    return (
      <div className="space-y-4 py-6 text-center">
        <h1 className="text-xl font-semibold text-rc-ink">{cx('cardsTitle')}</h1>
        <p className="text-sm text-rc-ink2">{cx('cardsEmpty')}</p>
        <button type="button" onClick={props.onNewCard} className={`${BTN_PRIMARY} max-w-xs mx-auto`}>
          {cx('cardsRegister')}
        </button>
      </div>
    );
  }

  const onScroll = () => {
    const el = scrollerRef.current;
    const first = el?.firstElementChild as HTMLElement | null | undefined;
    if (!el || !first) return;
    const slide = first.offsetWidth + 12;
    setIndex(carouselIndex(el.scrollLeft, slide, cards.length));
  };

  const limits = selectedAccount ? limitsOf(selectedAccount.id!) : null;
  const situation = statementView
    ? cardSituation({ state: statementView.state, dueLabel: statementView.dueLabel, closingLabel: statementView.closingLabel }, cx)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-rc-ink">{cx('cardsTitle')}</h1>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label={cx('cardsMoreOptionsAria')}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className="flex h-11 w-11 items-center justify-center rounded-full text-rc-ink2"
        >
          <MoreVertical className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* P47 #03: the difference with the bank is told by the home screen; the check stays in the card options. */}

      {/* Carrossel: um cartão por vez, com o próximo na borda. Rola por dentro; a página não rola na horizontal. */}
      <div
        data-block="carousel"
        ref={scrollerRef}
        onScroll={onScroll}
        role="group"
        aria-label={cx('cardsCarouselAria')}
        className="-mx-4 -my-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {cards.map((card, cardIndex) => {
          const figures = limitsOf(card.id!);
          const selected = card.id === selectedAccount?.id;
          const tone = figures ? usageTone(figures.usagePercent) : 'normal';
          const bar = figures ? usageBarWidth(figures.usagePercent) : 0;
          const visual = cardVisual({ name: card.name, color: card.color });
          const dark = visual.text === 'dark';
          const ink = dark ? '#111111' : '#ffffff';
          const soft = dark ? 'rgba(17,17,17,0.75)' : 'rgba(255,255,255,0.82)';
          const track = dark ? 'rgba(17,17,17,0.2)' : 'rgba(255,255,255,0.3)';
          const single = cards.length === 1;
          return (
            <button
              key={card.id}
              type="button"
              onClick={(event) => {
                // Choosing a card also brings it to the middle of the carousel, so the "Cartão N de M" line tells the truth.
                event.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                setIndex(cardIndex);
                onSelectCard(card.id!);
              }}
              aria-pressed={selected}
              aria-label={`${card.name}${figures ? cx('cardsCardAria', { available: money(figures.available, baseCurrency), limit: money(figures.limit, baseCurrency) }) : ''}`}
              className={`relative flex aspect-[1.586/1] shrink-0 snap-start flex-col items-stretch overflow-hidden rounded-[20px] p-4 text-left shadow-md ${single ? 'w-full' : 'w-[85%]'} ${selected ? 'ring-2 ring-rc-ink ring-offset-2 ring-offset-rc-bg' : 'opacity-85'}`}
              style={{ color: ink, background: `linear-gradient(135deg, ${visual.color} 0%, ${shadeHex(visual.color, 0.25)} 100%)` }}
            >
              {/* Brilho suave, só forma. */}
              <span aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-white/10" />
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-semibold">{card.name}</span>
                {selected && situation && (
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: track }}>
                    {situation.label}
                  </span>
                )}
              </div>
              {/* Chip e número: o cadastro não guarda os quatro últimos dígitos, então aparecem quatro grupos de pontos. */}
              <div className="mt-3 flex items-center gap-3" aria-hidden="true">
                <svg width="38" height="28" viewBox="0 0 38 28">
                  <rect x=".5" y=".5" width="37" height="27" rx="5" fill="#e8d9a6" stroke="#b8974a" />
                  <path d="M13 .5v27M25 .5v27M.5 10h12.5M25 10h12.5M.5 18h12.5M25 18h12.5" stroke="#b8974a" fill="none" />
                </svg>
                <span className="text-[13px] tracking-[0.2em]" style={{ color: soft }}>•••• •••• •••• ••••</span>
              </div>
              <div className="absolute inset-x-4 bottom-4">
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px]" style={{ color: soft }}>{cx('cardsLimitFree')}</div>
                    <div className="text-2xl font-semibold leading-tight tabular-nums">
                      {figures ? money(figures.available, baseCurrency) : '—'}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[11px]" style={{ color: soft }}>{cx('cardsLimit')}</div>
                    <div className="text-sm font-medium tabular-nums">{figures ? money(figures.limit, baseCurrency) : '—'}</div>
                    {figures?.overLimit && <div className="text-[11px] font-medium" style={{ color: soft }}>{ax('appOverLimit')}</div>}
                  </div>
                </div>
                <div
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
                  style={{ background: track }}
                  role="img"
                  aria-label={cx('cardsUsageAria', { percent: percentPt(bar, locale) }) + (tone === 'danger' ? cx('cardsUsageDanger') : tone === 'warn' ? cx('cardsUsageWarn') : '')}
                >
                  <div className="h-full rounded-full" style={{ width: `${bar}%`, background: ink }} />
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {cards.length > 1 && (
        <p className="text-center text-xs text-rc-ink3" aria-live="polite">
          {cx('cardsOfCount', { n: index + 1, total: cards.length })}
        </p>
      )}

      {householdDebt && cards.length > 1 && (
        // Part of the carousel block (the screen keeps its four blocks, specs/redesign-enxuto.md): a note under the cards, not a block.
        <div role="group" aria-label={hx('cardsDebtTitle')} className="rounded-2xl border border-rc-line px-4 py-3" data-testid="cards-debt">
          <p className="text-xs font-semibold uppercase tracking-wide text-rc-ink3">{hx('cardsDebtTitle')}</p>
          <p className="mt-1 text-sm tabular-nums text-rc-ink" data-testid="cards-debt-total">{householdDebt}</p>
          {cardDebtText && cards.length > 1 && selectedAccount && (
            <p className="mt-2 text-sm tabular-nums text-rc-ink2" data-testid="cards-debt-card">{selectedAccount.name}: {cardDebtText}</p>
          )}
        </div>
      )}

      {selectedAccount && (
        <div className="space-y-4">
          {/* Fatura: estado da fatura do cartão escolhido, no mês do cabeçalho. */}
          <section aria-label={cx('cardsInvoiceAria', { month: monthName })} data-block="invoice" className={CARD_BLOCK}>
            {invoiceLoading ? (
              <p role="status" className="text-sm text-rc-ink2">{cx('cardsInvoiceLoading')}</p>
            ) : invoiceError ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm text-rc-red">{cx('cardsInvoiceError')}</p>
                <button type="button" onClick={onRetryInvoice} className={BTN_GHOST}>
                  {cx('cardsRetry')}
                </button>
              </div>
            ) : !statementView ? (
              <p className="text-sm text-rc-ink2">{cx('cardsNoInvoice')}</p>
            ) : statementView.state === 'paid' || isPaid ? (
              <div className="space-y-3">
                {(() => {
                  const headline = paidInvoiceHeadline(statementView, cx);
                  return (
                    <>
                      <p className="text-2xl font-semibold tabular-nums text-rc-ink">{money(headline.amount, baseCurrency)}</p>
                      {headline.caption && <p className="text-sm text-rc-ink2">{cx('cardsPaidCaptionLine', { caption: headline.caption, amount: money(statementView.statementTotal, baseCurrency) })}</p>}
                    </>
                  );
                })()}
                {paidWithName && <p className="text-sm text-rc-ink2">{cx('cardsPaidWith', { name: paidWithName })}</p>}
                {hasPayments ? (
                  <button type="button" onClick={props.onUndoPayment} className={`${BTN_GHOST} w-full text-rc-red`}>
                    {cx('cardsUndoPayment')}
                  </button>
                ) : (
                  <p className="text-sm text-rc-ink2">{coveredLabel(coveredByMonths, cx, locale)}</p>
                )}
                <div className="flex gap-2">{purchasesToggle}</div>
                {purchasesList}
              </div>
            ) : (
              <div className="space-y-4">
                <OpenStatement
                  view={statementView}
                  baseCurrency={baseCurrency}
                  monthName={monthName}
                />
                {payActions}
              </div>
            )}
            {previousOpenAmount > 0 && statementView && !invoiceLoading && !invoiceError && (
              <button type="button" onClick={props.onGoToPreviousOpen} className="mt-3 min-h-[44px] text-left text-sm text-rc-accent underline-offset-2 hover:underline">
                {previousOpenLine(previousOpenAmount, cx)}: {money(previousOpenAmount, baseCurrency)}
              </button>
            )}
          </section>

          <CommitmentSection householdId={householdId} accountId={selectedAccount.id!} baseCurrency={baseCurrency} />
        </div>
      )}

      {moreOpen && (
        <OptionsSheet
          onClose={() => setMoreOpen(false)}
          hasSelected={!!selectedAccount}
          selectedAccount={selectedAccount}
          limits={limits}
          effectiveClosing={effectiveClosing}
          baseCurrency={baseCurrency}
          onNewCard={() => {
            setMoreOpen(false);
            props.onNewCard();
          }}
          onEditCard={() => {
            setMoreOpen(false);
            if (selectedAccount) props.onEditCard(selectedAccount);
          }}
          onDeleteCard={() => {
            setMoreOpen(false);
            if (selectedAccount) props.onDeleteCard(selectedAccount);
          }}
          onNewPurchase={() => {
            setMoreOpen(false);
            props.onNewPurchase();
          }}
          onImport={() => {
            setMoreOpen(false);
            props.onImport();
          }}
          onReview={
            props.onReview
              ? () => {
                  setMoreOpen(false);
                  props.onReview?.();
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function OpenStatement({
  view,
  baseCurrency,
  monthName,
}: {
  view: StatementView;
  baseCurrency: string;
  monthName: string;
}) {
  const { t } = useI18n();
  const cx = makeCardsTx(t);
  const lines = openInvoiceLines(view);
  return (
    <div className="space-y-1">
      <p className="text-xs text-rc-ink2">{cx('cardsInvoiceOf', { month: monthName })}</p>
      <p className="text-2xl font-semibold tabular-nums text-rc-ink">{money(view.statementTotal, baseCurrency)}</p>
      {lines.forecast !== null && (
        <p className="text-sm tabular-nums text-rc-ink2" data-testid="card-forecast-line">{cx('cardsForecastExtra', { amount: money(lines.forecast, baseCurrency) })}</p>
      )}
      {lines.debt !== null && (
        <p className="text-sm tabular-nums text-rc-ink2" data-testid="card-debt-line">{cx('cardsDebtTotalLine', { amount: money(lines.debt, baseCurrency) })}</p>
      )}
      {(view.closingLabel || view.dueLabel) && (
        <p className="text-xs text-rc-ink3">{cx('cardsDatesLine', { closing: view.closingLabel ?? '—', due: view.dueLabel ?? '—' })}</p>
      )}
    </div>
  );
}

function PurchaseList({
  purchases,
  loading,
  hasMore,
  loadingMore,
  onLoadMore,
  baseCurrency,
  onEdit,
  onDelete,
  onMarkAsPaid,
  onView,
  onSplitShares,
}: {
  purchases: Transaction[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  baseCurrency: string;
  onEdit: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
  onMarkAsPaid: (id: string, paid: boolean) => void;
  onView: (t: Transaction) => void;
  onSplitShares?: (t: Transaction) => void;
}) {
  const { t } = useI18n();
  const cx = makeCardsTx(t);
  if (loading) return <p role="status" className="mt-3 text-sm text-rc-ink2">{cx('cardsLoadingPurchases')}</p>;
  if (purchases.length === 0) return <p className="mt-3 text-sm text-rc-ink2">{cx('cardsNoPurchases')}</p>;
  return (
    <div className="mt-3">
      <ul className="divide-y divide-rc-line">
        {purchases.map((item) => {
          const isPayment = !!item.attachmentUrl && item.attachmentUrl.startsWith('invoice_pay:');
          const when = safeDayMonth(item.date);
          // A credit that is not a purchase: "estorno", "pagamento da fatura", "desconto na fatura" (a word, no number)
          const creditLabel = cardCreditLabel(cardCreditKind({ type: item.type, description: item.description, isRefund: item.isRefund, onCard: true }), (key, vars) => statementText(t, key, vars));
          return (
            <li key={item.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-rc-ink">{item.description}</div>
                <div className="truncate text-xs text-rc-ink2">
                  {when} · {item.category}
                  {item.installmentNumber ? ` · ${item.installmentNumber}/${item.totalInstallments}` : ''}
                  {creditLabel && (
                    <>
                      {' · '}
                      <span data-testid="card-credit-label" className="whitespace-nowrap rounded-full border border-rc-line px-1.5 font-medium">
                        {creditLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <span className={`shrink-0 text-sm font-medium tabular-nums ${isPayment ? 'text-rc-green' : 'text-rc-ink'}`}>
                {isPayment ? '-' : ''}
                {money(item.amount, baseCurrency)}
              </span>
              <TransactionActionsMenu
                transaction={item}
                onEdit={onEdit}
                onDelete={(id: string) => {
                  const found = purchases.find((p) => p.id === id);
                  if (found) onDelete(found);
                }}
                onMarkAsPaid={onMarkAsPaid}
                onView={onView}
                onSplitShares={onSplitShares && !isPayment && item.type === TransactionType.EXPENSE ? onSplitShares : undefined}
              />
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <button type="button" onClick={onLoadMore} disabled={loadingMore} className={`${BTN_GHOST} mt-3 w-full`}>
          {loadingMore ? cx('cardsLoadingShort') : cx('cardsLoadMorePurchases')}
        </button>
      )}
    </div>
  );
}

function safeDayMonth(date: Transaction['date'] | string): string {
  try {
    const parsed = date instanceof Date ? date : parseDateFromAPI(String(date));
    if (isNaN(parsed.getTime())) return '';
    return dayMonth(format(parsed, 'yyyy-MM-dd'));
  } catch {
    return '';
  }
}

function CommitmentSection({ householdId, accountId, baseCurrency }: { householdId?: string; accountId: string; baseCurrency: string }) {
  const { t } = useI18n();
  const tx = (key: CardCommitmentTextKey, vars?: Record<string, string | number>) => cardCommitmentText(t, key, vars);
  const cx = makeCardsTx(t);
  const locale = appLocale();
  const [months, setMonths] = useState<number>(6);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const detailId = useId();
  const query = useCardCommitment({ householdId, accountId, months, past: CHART_PAST_INVOICES });
  const rows = useMemo(() => buildCommitmentRows(query.data), [query.data]);
  // P47 #03: the invoices before (grey), the current one (highlighted) and the next ones (faded), and the comparison
  const columns = useMemo(() => invoiceColumns(query.data), [query.data]);
  const comparison = invoiceComparison(query.data);
  const state = commitmentState(rows);
  const left = installmentsLeftLine(query.data?.installments);
  const rise = useMemo(() => firstRiseRow(rows), [rows]);
  const heights = columnHeights(columns.map((column) => column.totalCents / 100));
  const selected: CommitmentRow | undefined = rows.find((row) => row.month === selectedMonth);
  const badgeText = (badge: CommitmentBadge) => tx(badge === 'paid' ? 'cardCommitPaid' : 'cardCommitClosed');

  return (
    <section aria-label={cx('cardsNextInvoices')} data-block="nextInvoices" className={CARD_BLOCK}>
      <h2 className="text-base font-semibold text-rc-ink">{cx('cardsInvoicesChart')}</h2>

      <div role="group" aria-label={cx('cardsHowManyMonths')} className="mt-3 flex gap-1 rounded-lg bg-rc-card2 p-1">
        {[3, 6, 12].map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={months === option}
            onClick={() => {
              setMonths(option);
              setSelectedMonth(null);
            }}
            className={`min-h-[44px] flex-1 rounded px-2 text-xs font-medium ${months === option ? 'bg-rc-card text-rc-ink shadow-sm' : 'text-rc-ink2'}`}
          >
            {tx('cardCommitMonthsOption', { count: option })}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {query.isPending ? (
          <p role="status" className="text-sm text-rc-ink2">{cx('cardsNextLoading')}</p>
        ) : isLoadFailure(query) || !query.data ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-rc-red">{cx('cardsNextError')}</p>
            <button type="button" onClick={() => query.refetch()} className={BTN_GHOST}>
              {cx('cardsRetry')}
            </button>
          </div>
        ) : state === 'empty' ? (
          <p className="text-sm text-rc-ink2">{cx('cardsNextEmpty')}</p>
        ) : (
          <>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="group" aria-label={cx('cardsMonthsGroupAria')}>
              {columns.map((column, i) => {
                const row = rows.find((r) => r.month === column.month);
                const tone = column.kind === 'current' ? 'bg-rc-accent' : column.kind === 'past' ? 'bg-rc-ink3' : 'bg-rc-accentSoft';
                const bar = (
                  <>
                    <span className="whitespace-nowrap text-[11px] font-medium text-rc-ink2" aria-hidden="true">{shortMonthLabel(column.month, new Date().getFullYear(), locale)}</span>
                    <span className="flex h-20 w-full items-end justify-center" aria-hidden="true">
                      <span className={`w-3/5 rounded-t ${tone}`} style={{ height: `${heights[i]}%` }} />
                    </span>
                    <span className="whitespace-nowrap text-[11px] tabular-nums text-rc-ink" aria-hidden="true">{shortAmount(column.totalCents / 100)}</span>
                  </>
                );
                if (!row) {
                  return (
                    <div key={column.month} data-kind={column.kind} role="img" aria-label={`${monthLabel(column.month)}: ${money(column.totalCents / 100, baseCurrency)}`} className="flex min-h-[44px] min-w-[56px] flex-1 flex-col items-center gap-1 px-1 py-1">
                      {bar}
                    </div>
                  );
                }
                const on = row.month === selectedMonth;
                return (
                  <button
                    key={row.month}
                    type="button"
                    data-kind={column.kind}
                    aria-pressed={on}
                    aria-controls={detailId}
                    aria-label={`${monthLabel(row.month)}: ${money(row.total, baseCurrency)}${row.badge ? ` (${badgeText(row.badge)})` : ''}`}
                    onClick={() => setSelectedMonth(on ? null : row.month)}
                    className={`flex min-h-[44px] min-w-[56px] flex-1 flex-col items-center gap-1 rounded-md px-1 py-1 ${on ? 'bg-rc-accentSoft' : ''}`}
                  >
                    {bar}
                  </button>
                );
              })}
            </div>

            <div id={detailId} className="mt-3">
              {selected ? (
                <div className="space-y-2 rounded-lg bg-rc-card2 p-3 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex flex-wrap items-baseline gap-2">
                      <span className="font-semibold text-rc-ink">{cx('cardsInvoiceOf', { month: selected.label })}</span>
                      {selected.badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            selected.badge === 'paid' ? 'bg-rc-greenSoft text-rc-green' : 'bg-rc-card text-rc-ink2'
                          }`}
                        >
                          {badgeText(selected.badge)}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold tabular-nums text-rc-ink">{money(selected.total, baseCurrency)}</span>
                  </div>
                  <dl className="space-y-1 text-rc-ink2">
                    <Line label={tx('cardCommitInstallments')} value={money(selected.installments, baseCurrency)} />
                    <Line label={tx('cardCommitRecurrences')} value={money(selected.recurrences, baseCurrency)} />
                    <Line label={tx('cardCommitPurchases')} value={money(selected.purchases, baseCurrency)} />
                    <Line label={tx('cardCommitForecast')} value={`${approxPrefix(selected.forecast > 0)}${money(selected.forecast, baseCurrency)}`} />
                  </dl>
                  <p className="text-xs text-rc-ink2">
                    {selected.share !== null
                      ? tx('cardCommitShareOfIncome', { share: percentText(selected.share, appLocale()) })
                      : tx('cardCommitNoIncome')}
                  </p>
                  {selected.overIncome && <p className="text-xs font-semibold text-rc-red">{tx('cardCommitOverIncome')}</p>}
                </div>
              ) : comparison ? (
                <p className="text-sm font-medium text-rc-ink" data-testid="cards-comparison">
                  {cx(comparison.direction === 'below' ? 'cardsCompareBelow' : comparison.direction === 'above' ? 'cardsCompareAbove' : 'cardsCompareSame', { percent: comparison.percent, month: monthNameOf(comparison.month, locale) })}
                </p>
              ) : null}
            </div>

            {rise && (
              <p role="note" className="mt-3 rounded-md bg-rc-amberSoft px-3 py-2 text-xs text-rc-amber">
                {tx('cardCommitRiseWarning', { month: rise.label, amount: money(rise.total, baseCurrency), base: rows[0].label })}
              </p>
            )}
            {left && (
              <p data-testid="installments-left" className="mt-2 text-sm text-rc-ink">
                {tx(left.one ? 'cardCommitInstallmentsLeftOne' : 'cardCommitInstallmentsLeft', { amount: money(left.cents / 100, baseCurrency), count: left.count, month: left.lastLabel })}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** "novembro", "November": the month of a 'YYYY-MM' key, for the comparison of the chart. */
function monthNameOf(key: string, locale: string): string {
  const date = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
  return date.toLocaleDateString(locale, { month: 'long' });
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tabular-nums text-rc-ink">{value}</dd>
    </div>
  );
}

function OptionsSheet({
  onClose,
  hasSelected,
  selectedAccount,
  limits,
  effectiveClosing,
  baseCurrency,
  onNewCard,
  onEditCard,
  onDeleteCard,
  onNewPurchase,
  onImport,
  onReview,
}: {
  onClose: () => void;
  hasSelected: boolean;
  selectedAccount: Account | undefined;
  limits: CardLimitFigures | null;
  effectiveClosing: number | null;
  baseCurrency: string;
  onNewCard: () => void;
  onEditCard: () => void;
  onDeleteCard: () => void;
  onNewPurchase: () => void;
  onImport: () => void;
  onReview?: () => void;
}) {
  const { t } = useI18n();
  const ax = useAppTx();
  const cx = makeCardsTx(t);
  const titleId = useId();
  // A window like the others (P47 #22): the focus goes in and comes back, Esc closes it
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, onClose);
  const { householdId } = useDefaultHousehold();
  const checks = useOpenFinanceCards(householdId ?? undefined);
  const hasBankLink = !!selectedAccount?.id && (checks.data ?? []).some((c) => c.prumoAccountId === selectedAccount.id);
  const sections = cardOptionsSections({ hasSelected, hasLimits: !!limits, hasBankLink });
  const items: { label: string; onClick: () => void; show: boolean; danger?: boolean }[] = [
    { label: cx('cardsNewPurchase'), onClick: onNewPurchase, show: hasSelected },
    { label: cx('cardsImportInvoice'), onClick: onImport, show: hasSelected },
    { label: cx('cardsReviewNoReceipt'), onClick: onReview ?? (() => {}), show: !!onReview && hasSelected },
    { label: cx('cardsEditCard'), onClick: onEditCard, show: hasSelected },
    { label: cx('cardsNewCard'), onClick: onNewCard, show: true },
    { label: cx('cardsDeleteCard'), onClick: onDeleteCard, show: hasSelected, danger: true },
  ];
  return (
    // A sheet from below on the phone; from 768 px up a centered window (P47 #22)
    <div className="fixed inset-0 z-[55] flex items-end md:items-center md:justify-center md:p-6 bg-black/40" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl md:rounded-2xl md:max-w-md bg-rc-card p-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] md:pb-4 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 id={titleId} className="text-base font-semibold text-rc-ink">{cx('cardsOptionsTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={cx('cardsClose')} className="flex h-11 w-11 items-center justify-center text-rc-ink2">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {sections.includes('actions') && (
          <ul className="space-y-1">
            {items
              .filter((item) => item.show)
              .map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.onClick}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-left text-sm ${item.danger ? 'text-rc-red' : 'text-rc-ink'}`}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
          </ul>
        )}

        <div className="mt-4 space-y-4">
          {/* Limite e datas do cartão escolhido. */}
          {sections.includes('limitDates') && limits && selectedAccount && (
            <section aria-label={cx('cardsLimitAndDates')} className="rounded-2xl bg-rc-card2 p-4">
              <h3 className="mb-3 text-sm font-semibold text-rc-ink">{cx('cardsLimitAndDates')}</h3>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-rc-ink2">{cx('cardsDueDate')}</dt>
                  <dd className="font-medium tabular-nums text-rc-ink">{selectedAccount.dueDay ? cx('cardsDayN', { day: selectedAccount.dueDay }) : cx('cardsNotInformed')}</dd>
                </div>
                <div>
                  <dt className="text-xs text-rc-ink2">{cx('cardsClosing')}</dt>
                  <dd className="font-medium tabular-nums text-rc-ink">{effectiveClosing ? cx('cardsDayN', { day: effectiveClosing }) : cx('cardsNotInformed')}</dd>
                </div>
                <div>
                  <dt className="text-xs text-rc-ink2">{cx('cardsTotalLimit')}</dt>
                  <dd className="font-medium tabular-nums text-rc-ink">{money(limits.limit, baseCurrency)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-rc-ink2">{cx('cardsLimitUsage')}</dt>
                  <dd className="font-medium tabular-nums text-rc-ink">
                    {percentPt(limits.usagePercent, appLocale())}
                    {limits.overLimit && <span className="ml-1 text-rc-red">{ax('appOverLimit')}</span>}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-rc-ink2">{cx('cardsBestDay')}</dt>
                  <dd className="font-medium tabular-nums text-rc-ink">{bestDayToBuyText(effectiveClosing, cx) ?? cx('cardsNotInformed')}</dd>
                </div>
              </dl>
            </section>
          )}

          {/* Conferência com o banco (Open Finance): só para cartão vinculado, com ou sem diferença. */}
          {sections.includes('bankCheck') && selectedAccount?.id && <CardBankCheck accountId={selectedAccount.id} />}

        </div>
      </div>
    </div>
  );
}
