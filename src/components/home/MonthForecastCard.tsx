import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { monthForecastView, type ForecastRow, type ForecastRowId, type MonthForecast, type MonthForecastView } from '../../utils/monthForecast';
import type { HomeTx, HomeTextKey } from '../../utils/homeTexts';

const ROW_LABEL: Record<ForecastRowId, HomeTextKey> = {
  salary: 'homeForecastRowSalary',
  benefit: 'homeForecastRowBenefit',
  thirteenth: 'homeForecastRowThirteenth',
  vacation: 'homeForecastRowVacation',
  fgts: 'homeForecastRowFgts',
  income: 'homeForecastRowIncome',
  posted: 'homeForecastRowPosted',
  settlementReceived: 'homeForecastRowSettlementReceived',
  settlementPaid: 'homeForecastRowSettlementPaid',
  recurrence: 'homeForecastRowRecurrence',
  invoice: 'homeForecastRowInvoice',
  pending: 'homeForecastRowPending',
};

const TONE = { positive: 'text-rc-green', negative: 'text-rc-red', zero: 'text-rc-ink' } as const;

/** The two groups of rows (to receive, to pay) of a month forecast, with the voucher on its own line. */
export function ForecastLines({ view, money, hx, testId, withOthers = true }: { view: MonthForecastView; money: (cents: number) => string; hx: HomeTx; testId?: string; withOthers?: boolean }) {
  const rows = (list: ForecastRow[]) =>
    list.map((row) => (
      <div key={`${row.id}-${row.outside ? 'out' : 'in'}`} className={`flex items-baseline justify-between gap-3 ${row.outside ? 'text-rc-ink3' : ''}`}>
        <dt className="min-w-0 break-words">
          {hx(ROW_LABEL[row.id])}
          {row.outside ? ` (${hx('homeForecastOutside')})` : ''}
        </dt>
        <dd className="flex-none tabular-nums">{money(row.cents)}</dd>
      </div>
    ));
  return (
    <div className="space-y-3 rounded-xl bg-rc-card2 p-3 text-sm text-rc-ink2" data-testid={testId}>
      {view.receiveRows.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-rc-ink">{hx('homeForecastReceive')}</p>
          <dl className="space-y-1">{rows(view.receiveRows)}</dl>
        </div>
      )}
      {view.payRows.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-rc-ink">{hx('homeForecastPay')}</p>
          <dl className="space-y-1">{rows(view.payRows)}</dl>
        </div>
      )}
      {withOthers && view.paidByOthersCents > 0 && <p className="text-xs text-rc-ink3">{hx('homeForecastPaidByOthers', { amount: money(view.paidByOthersCents) })}</p>}
    </div>
  );
}

interface Props {
  forecast: MonthForecast | null;
  monthName: string;
  money: (cents: number) => string;
  hx: HomeTx;
}

/**
 * P45 L4: the Início block for a month ahead. Same place as the leftover (it takes its place, so the block ceiling of
 * P27 holds): the expected leftover, what is to receive (salary, the voucher on its own line, other income) and what is
 * to pay (recurring bills, invoices due in the month). What another person pays is a discreet line, outside the total.
 */
export default function MonthForecastCard({ forecast, monthName, money, hx }: Props) {
  const [open, setOpen] = useState(false);
  const view = monthForecastView(forecast);
  return (
    <div data-testid="home-month-forecast">
      <p className={`mt-1 text-3xl font-bold tabular-nums ${TONE[view.tone]}`} data-testid="home-forecast-leftover" aria-label={`${hx('homeForecastLeftover')}: ${money(view.leftoverCents)}`}>
        {money(view.leftoverCents)}
      </p>
      <p className="mt-1 text-sm text-rc-ink2">{hx('homeForecastHint', { month: monthName })}</p>

      <dl className="mt-3 space-y-1 text-sm" data-testid="home-forecast-totals">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-rc-ink2">{hx('homeForecastReceive')}</dt>
          <dd className="font-semibold tabular-nums text-rc-ink" data-testid="home-forecast-receive">{money(view.receiveCents)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-rc-ink2">{hx('homeForecastPay')}</dt>
          <dd className="font-semibold tabular-nums text-rc-ink" data-testid="home-forecast-pay">{money(view.payCents)}</dd>
        </div>
      </dl>

      {(view.receiveRows.length > 0 || view.payRows.length > 0) && (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="home-forecast-lines"
            className="mt-1 flex min-h-[44px] items-center gap-1 text-xs font-medium text-rc-accentInk"
            data-testid="home-forecast-toggle"
          >
            {open ? hx('homeForecastHideLines') : hx('homeForecastSeeLines')}
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {open && <div id="home-forecast-lines"><ForecastLines view={view} money={money} hx={hx} testId="home-forecast-lines" withOthers={false} /></div>}
        </>
      )}

      {view.paidByOthersCents > 0 && (
        <p className="mt-2 text-xs text-rc-ink3" data-testid="home-forecast-others">{hx('homeForecastPaidByOthers', { amount: money(view.paidByOthersCents) })}</p>
      )}
      <p className="mt-2 text-xs text-rc-ink3" data-testid="home-forecast-note">{hx('homeForecastNote')}</p>
    </div>
  );
}
