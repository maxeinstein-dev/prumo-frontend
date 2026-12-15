import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useMonthForecast } from '../../hooks/api/useMonthForecast';
import { useI18n } from '../../context/I18nContext';
import { formatCurrency } from '../../utils/format';
import { MONTH_BY_MONTH_COUNT, monthByMonth, type MonthForecastView } from '../../utils/monthForecast';
import { cashFlowText, type CashFlowTextKey } from '../../utils/cashFlowTexts';
import { homeTx } from '../../utils/homeTexts';
import { monthNameOf } from '../../utils/mobileShell';
import { isLoadFailure } from '../../utils/loadFailure';
import { ForecastLines } from '../home/MonthForecastCard';

const TONE = { positive: 'text-rc-green', negative: 'text-rc-red', zero: 'text-rc-ink' } as const;

/**
 * P45 L5: "Mês a mês" of the Fluxo. The next six months from the current one, each with what is to receive, to pay and the
 * leftover, from the same route as the "Previsto no mês" of the Início (so the two screens agree). A month opens to its
 * lines. The route is for the whole household, so the screens draw it only with all the cash accounts selected.
 */
/**
 * `embedded` (P47 #04): drawn inside the tab "Por mês" of the phone, without its own card, title or help (the tab names
 * it; the help is in the "i" of "Pode gastar").
 */
export default function CashFlowMonthByMonth({ from, currency, embedded = false }: { from: string; currency: string; embedded?: boolean }) {
  const { t } = useI18n();
  const tx = (key: CashFlowTextKey, vars?: Record<string, string | number>) => cashFlowText(t, key, vars);
  const hx = homeTx(t);
  const { householdId } = useDefaultHousehold();
  const query = useMonthForecast({ householdId: householdId ?? undefined, from, months: MONTH_BY_MONTH_COUNT });
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const money = (cents: number): string => formatCurrency(cents / 100, currency);
  const label = (month: string): string => {
    const name = monthNameOf(Number(month.slice(5, 7)));
    const text = month.slice(0, 4) === from.slice(0, 4) ? name : hx('homeMonthWithYear', { month: name, year: month.slice(0, 4) });
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  let body;
  if (!householdId || query.isPending) {
    body = <p role="status" className="text-sm text-rc-ink2">{tx('cashFlowLoading')}</p>;
  } else if (isLoadFailure(query)) {
    body = (
      <div role="alert" className="space-y-2">
        <p className="text-sm text-rc-red">{tx('cashFlowMonthsLoadError')}</p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-[44px] rounded-xl border border-rc-line bg-rc-card px-4 text-sm font-medium text-rc-ink">{tx('cashFlowRetry')}</button>
      </div>
    );
  } else {
    const views: MonthForecastView[] = monthByMonth(query.data);
    body = (
      <ul className="divide-y divide-rc-line" data-testid="cash-flow-months-list">
        {views.map((view) => {
          const open = openMonth === view.month;
          return (
            <li key={view.month}>
              <button
                type="button"
                onClick={() => setOpenMonth(open ? null : view.month)}
                aria-expanded={open}
                className="flex min-h-[44px] w-full items-start justify-between gap-3 py-2.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-rc-ink">{label(view.month)}</span>
                  <span className="block text-xs tabular-nums text-rc-ink2">
                    {hx('homeForecastReceive')} {money(view.receiveCents)} · {hx('homeForecastPay')} {money(view.payCents)}
                  </span>
                </span>
                <span className="flex flex-none items-center gap-1">
                  <span className={`text-sm font-semibold tabular-nums ${TONE[view.tone]}`}>{money(view.leftoverCents)}</span>
                  <ChevronDown className={`h-4 w-4 text-rc-ink3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </span>
              </button>
              {open && (
                <div className="pb-3">
                  <ForecastLines view={view} money={money} hx={hx} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  if (embedded) return <div data-testid="cash-flow-months">{body}</div>;
  return (
    <section className="rounded-2xl border border-rc-line bg-rc-card p-4" aria-labelledby="cash-flow-months-title" data-testid="cash-flow-months">
      <h2 id="cash-flow-months-title" className="text-sm font-semibold text-rc-ink">{tx('cashFlowMonthsTitle')}</h2>
      <p className="mt-1 text-xs text-rc-ink2">{tx('cashFlowMonthsHint')}</p>
      <div className="mt-2">{body}</div>
    </section>
  );
}
