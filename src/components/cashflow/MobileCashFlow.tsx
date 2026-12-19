import { useState, type ReactNode } from 'react';
import CashFlowChart from './CashFlowChart';
import SpendableCard from './SpendableCard';
import CashFlowMonthByMonth from './CashFlowMonthByMonth';
import { formatCurrency } from '../../utils/format';
import {
  CASH_FLOW_PERIODS,
  certaintyTextKey,
  estimatedNotice,
  eventTone,
  isEstimated,
  monthLabel,
  overdueDetail,
  reasonTextKey,
  shortDate,
  sourceTextKey,
  type CashFlowDayGroup,
  type CashFlowEvent,
  type CashFlowPoint,
  type CashFlowResponse,
} from '../../utils/cashFlow';
import type { CashFlowTextKey } from '../../utils/cashFlowTexts';
import { EarlyDiscountNotice, PayNowButton, type usePayNow } from './EarlyDiscountBits';
import { ReserveDoneButton, type useKeepNow } from '../goals/KeepNow';
import { reserveText } from '../../utils/savingsGoalsPlan';
import { BalanceNoticeStrip } from '../BankNoticeStrip';
import PayerChoice, { type PayerChoiceProps } from './PayerChoice';
import { launchOf } from '../../utils/launchFromFlow';
import type { CashFlowLaunch } from '../../utils/cashFlow';

export interface MobileCashFlowProps {
  /** Which account pays each card that has none (P30 L3); the page builds it with usePayerChoice. */
  payerChoice?: PayerChoiceProps;
  /** Still waiting for the household or the projection. */
  loading: boolean;
  /** The projection failed (or came back empty). */
  failed: boolean;
  /** The request answered 400: the cash accounts use different currencies. */
  mismatch: boolean;
  onRetry: () => void;
  data: CashFlowResponse | undefined;
  points: CashFlowPoint[];
  lowest: { date: string; amount: number } | null;
  negativeDate: string | null;
  dayGroups: CashFlowDayGroup[];
  pointByDate: Map<string, CashFlowPoint>;
  currency: string;
  days: number;
  onSelectDays: (days: number) => void;
  accountId: string;
  onSelectAccount: (accountId: string) => void;
  accounts: Array<{ id: string; name: string }>;
  /** The "Pagar agora" of an event with an early-payment discount (one call at a time). */
  pay: ReturnType<typeof usePayNow>;
  /** "Marcar como feito" of a planned contribution of a savings goal (source `reserve`). */
  keepNow: ReturnType<typeof useKeepNow>;
  /** Free / kept / total of today when goals keep money in the accounts; null otherwise. */
  split: { free: number; allocated: number; total: number } | null;
  /** P48 07: "Lançar a partir deste" on the next occurrence of a recurrence (the page opens the filled form). */
  onLaunch?: (launch: CashFlowLaunch) => void;
  tx: (key: CashFlowTextKey, vars?: Record<string, string | number>) => string;
}

const CARD = 'rounded-2xl border border-rc-line bg-rc-card p-4';
const MUTED = 'text-sm text-rc-ink2';
const CHIP = 'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium';
const TOUCH = 'min-h-[44px]';

const signedAmount = (amount: number, currency: string): string => {
  const tone = eventTone(amount);
  const sign = tone === 'income' ? '+' : tone === 'expense' ? '-' : '';
  return `${sign}${formatCurrency(Math.abs(amount), currency)}`;
};

/** A balance: negative in red (with the sign in the text), the rest in the normal ink. */
const moneyTone = (amount: number): string => (amount < 0 ? 'text-rc-red' : 'text-rc-ink');

/**
 * The Fluxo tab below 768 px (lote R4): the balance day by day from today, for 30, 60 or 90 days, and under the chart
 * only the facts of the warning. The data and the calculations come from the page (CashFlow.tsx); this only shows them.
 */
export default function MobileCashFlow({
  payerChoice,
  loading,
  failed,
  mismatch,
  onRetry,
  data,
  points,
  lowest,
  negativeDate,
  dayGroups,
  pointByDate,
  currency,
  days,
  onSelectDays,
  accountId,
  onSelectAccount,
  accounts,
  pay,
  keepNow,
  split,
  onLaunch,
  tx,
}: MobileCashFlowProps) {
  // P47 #04: "Por dia" and "Por mês" are tabs (only one list mounted); a day item opens with a tap
  const [tab, setTab] = useState<'days' | 'months'>('days');
  const [openItem, setOpenItem] = useState<string | null>(null);

  let body: ReactNode;
  if (loading) {
    body = <p role="status" className={MUTED}>{tx('cashFlowLoading')}</p>;
  } else if (failed || !data) {
    body = (
      <div role="alert" className="space-y-3">
        <p className="text-sm text-rc-red">{mismatch ? tx('cashFlowCurrencyMismatch') : tx('cashFlowLoadError')}</p>
        <button type="button" onClick={onRetry} className={`${TOUCH} rounded-xl border border-rc-line bg-rc-card px-4 text-sm font-medium text-rc-ink`}>
          {tx('cashFlowRetry')}
        </button>
      </div>
    );
  } else {
    const notice = estimatedNotice(data.summary.estimatedCount);
    // The help of the screen behind the "i" of "Pode gastar" (the description, the estimated values, what is left out)
    const lastPoint = points[points.length - 1];
    const help = [
      // P47 #21: today's balance and the balance at the end of the period (the cards of the old computer screen)
      `${tx('cashFlowTodayBalance')} ${formatCurrency(data.startingBalance, currency)}`,
      ...(lastPoint ? [`${tx('cashFlowEndBalance', { date: shortDate(lastPoint.date) })} ${formatCurrency(lastPoint.balance, currency)}`] : []),
      tx('cashFlowDescription'),
      ...(notice ? [tx(notice.key, notice.vars)] : []),
      tx('cashFlowNotIncluded'),
      ...(!accountId ? [tx('cashFlowMonthsHint')] : []),
      ...(split ? [tx('cashFlowFreeBalance', { total: formatCurrency(split.total, currency), kept: formatCurrency(split.allocated, currency) })] : []),
    ];
    const estimated = data.summary.estimatedCount;
    const showMonths = !accountId; // P45 L5: the route is for the whole household, so one account hides the list
    const dayList = (
      <ul className="divide-y divide-rc-line" data-testid="cash-flow-days">
        {dayGroups.length === 0 ? (
          <li className={`${MUTED} py-2`}>{tx('cashFlowNoEvents')}</li>
        ) : (
          dayGroups.flatMap((group) =>
            group.events.map((event) => {
              const key = `${event.source}:${event.sourceId}:${event.date}:${event.amount}:${event.description}`;
              return (
                <DayItem key={key} event={event} open={openItem === key} onToggle={() => setOpenItem(openItem === key ? null : key)}
                  endOfDay={pointByDate.get(group.date)?.balance ?? 0} currency={currency} today={data.period.from} pay={pay} keepNow={keepNow} onLaunch={onLaunch} tx={tx} />
              );
            }),
          )
        )}
      </ul>
    );
    body = (
      <div className="space-y-4">
        <SpendableCard data={data} currency={currency} tx={tx} variant="shell" simulator infoHelp={help}>
          <p className={`mt-2 text-sm font-medium ${negativeDate ? 'text-rc-red' : 'text-rc-ink2'}`} data-testid="cash-flow-situation">
            {negativeDate
              ? tx('cashFlowSituationNegative', { date: shortDate(negativeDate) })
              : `${tx('cashFlowNoNegativeDay')}${estimated > 0 ? ` · ${tx('cashFlowSituationEstimated', { count: estimated })}` : ''}`}
          </p>
          <div className="mt-3">
            <CashFlowChart
              points={points}
              lowest={lowest}
              currency={currency}
              label={tx('cashFlowChartLabel', {
                amount: lowest ? formatCurrency(lowest.amount, currency) : '-',
                date: lowest ? shortDate(lowest.date) : '',
              })}
            />
          </div>
        </SpendableCard>

        <section className={CARD} aria-label={tx('cashFlowEventsTitle')}>
          {showMonths && (
            <div role="tablist" aria-label={tx('cashFlowEventsTitle')} className="mb-2 flex gap-1 rounded-xl bg-rc-card2 p-1">
              {(['days', 'months'] as const).map((id) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} aria-controls="cash-flow-tabpanel" onClick={() => setTab(id)}
                  className={`${TOUCH} flex-1 rounded-lg px-2 text-sm font-medium ${tab === id ? 'bg-rc-card text-rc-ink shadow-sm' : 'text-rc-ink2'}`}>
                  {tx(id === 'days' ? 'cashFlowTabDays' : 'cashFlowTabMonths')}
                </button>
              ))}
            </div>
          )}
          <div id="cash-flow-tabpanel" role={showMonths ? 'tabpanel' : undefined}>
            {showMonths && tab === 'months' ? !accountId && <CashFlowMonthByMonth from={data.period.from.slice(0, 7)} currency={currency} embedded /> : dayList}
          </div>
        </section>

        {data.unassignedInvoices.length > 0 && (
          <section className={`${CARD} space-y-2`} aria-labelledby="cash-flow-unassigned-title">
            <h2 id="cash-flow-unassigned-title" className="text-sm font-semibold text-rc-ink">{tx('cashFlowUnassignedTitle')}</h2>
            <p className={`${MUTED} text-xs`}>{tx('cashFlowUnassignedIntro')}</p>
            {payerChoice && <PayerChoice {...payerChoice} />}
            <ul className="divide-y divide-rc-line">
              {data.unassignedInvoices.map((invoice) => (
                <li key={`${invoice.accountId}:${invoice.month}`} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-rc-ink">
                      {tx('cashFlowUnassignedLine', { card: invoice.accountName, month: monthLabel(invoice.month) })}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {invoice.dueDate && (
                        <span className={`${CHIP} bg-rc-card2 text-rc-ink2`}>{tx('cashFlowUnassignedDue', { date: shortDate(invoice.dueDate) })}</span>
                      )}
                      <span className={`${CHIP} bg-rc-amberSoft text-rc-amber`}>{tx(reasonTextKey(invoice.reason))}</span>
                    </div>
                  </div>
                  <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-rc-ink">{formatCurrency(invoice.amount, currency)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* P27 L8: a balance different from the bank's is the number of this screen and of the Extrato. */}
      <BalanceNoticeStrip />
      <div className="flex items-center gap-2">
        <div role="radiogroup" aria-label={tx('cashFlowPeriodLabel')} className="flex flex-1 gap-1 rounded-xl bg-rc-card2 p-1">
          {CASH_FLOW_PERIODS.map((option) => {
            const active = days === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${option} ${tx('cashFlowDaysUnit')}`}
                onClick={() => onSelectDays(option)}
                className={`${TOUCH} flex-1 rounded-lg px-1 text-sm font-medium transition-colors ${active ? 'bg-rc-card text-rc-ink shadow-sm' : 'text-rc-ink2'}`}
              >
                {tx('cashFlowDaysShort', { days: option })}
              </button>
            );
          })}
        </div>
        <select
          value={accountId}
          aria-label={tx('cashFlowAccountLabel')}
          onChange={(event) => onSelectAccount(event.target.value)}
          className={`${TOUCH} w-[38%] flex-none rounded-xl border border-rc-line bg-rc-card px-2 text-sm text-rc-ink`}
        >
          <option value="">{tx('cashFlowAllAccounts')}</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.name}</option>
          ))}
        </select>
      </div>

      {body}
    </div>
  );
}

/**
 * P47 #04: one event of a day on one line: description, day, "≈" when estimated, signed amount (and the overdue mark, a
 * problem). The balance at the end of the day, the source and the actions open with a tap.
 */
function DayItem({ event, open, onToggle, endOfDay, currency, today, pay, keepNow, onLaunch, tx }: {
  event: CashFlowEvent; open: boolean; onToggle: () => void; endOfDay: number; currency: string; today: string;
  pay: MobileCashFlowProps['pay']; keepNow: MobileCashFlowProps['keepNow']; onLaunch: MobileCashFlowProps['onLaunch']; tx: MobileCashFlowProps['tx'];
}) {
  const overdue = overdueDetail(event);
  const tone = eventTone(event.amount);
  const name = event.source === 'reserve' ? reserveText(event.description, null) : event.description || tx('cashFlowNoDescription');
  return (
    <li data-testid="cash-flow-day-item">
      <button type="button" onClick={onToggle} aria-expanded={open} className={`${TOUCH} flex w-full items-center justify-between gap-3 py-2 text-left`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-rc-ink">{name}</span>
          <span className="block text-xs text-rc-ink2">
            {shortDate(event.date)}
            {event.overdue && <span className="ml-1 font-medium text-rc-red">· {tx('cashFlowBadgeOverdue')}</span>}
          </span>
        </span>
        <span className={`whitespace-nowrap text-sm font-semibold tabular-nums ${tone === 'income' ? 'text-rc-green' : tone === 'expense' ? 'text-rc-red' : 'text-rc-ink'}`}>
          {isEstimated(event) && <span title={tx(certaintyTextKey(event.certainty))} className="mr-1 text-rc-amber">≈</span>}
          {signedAmount(event.amount, currency)}
        </span>
      </button>
      {open && (
        <div className="pb-3 text-xs text-rc-ink2">
          <p className="tabular-nums">
            {tx('cashFlowEndOfDay')} <span className={moneyTone(endOfDay)}>{formatCurrency(endOfDay, currency)}</span>
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className={`${CHIP} bg-rc-card2 text-rc-ink2`}>{tx(sourceTextKey(event.source))}</span>
            {overdue && <span className={`${CHIP} bg-rc-redSoft text-rc-red`}>{tx('cashFlowOverdueFrom', { date: overdue.date })}</span>}
          </div>
          <EarlyDiscountNotice quote={event.earlyDiscount} today={today} currency={currency} variant="rc" />
          <div className="flex flex-wrap gap-2">
            <PayNowButton discount={event.earlyDiscount} name={name} pay={pay} variant="rc" />
            <LaunchButton event={event} name={name} onLaunch={onLaunch} tx={tx} />
            <ReserveDoneButton event={event} keepNow={keepNow} variant="rc" />
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * P48 07/08: "Lançar a partir deste": only on the event the server marked with `launch` (the next occurrence of a recurrence;
 * a 13th, vacation or FGTS birthday withdrawal of an employment, never a benefit).
 * An older server sends no `launch`, so the button never shows there.
 */
function LaunchButton({ event, name, onLaunch, tx }: {
  event: CashFlowEvent; name: string; onLaunch: MobileCashFlowProps['onLaunch']; tx: MobileCashFlowProps['tx'];
}) {
  const launch = launchOf(event);
  if (!launch || !onLaunch) return null;
  return (
    <button
      type="button"
      aria-label={tx('cashFlowLaunchFromThisFor', { name })}
      onClick={() => onLaunch(launch)}
      className={`${TOUCH} mt-2 inline-flex items-center justify-center rounded-lg border border-rc-line bg-rc-card px-4 text-sm font-medium text-rc-ink`}
    >
      {tx('cashFlowLaunchFromThis')}
    </button>
  );
}
