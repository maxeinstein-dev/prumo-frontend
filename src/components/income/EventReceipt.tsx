import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToastContext } from '../../context/ToastContext';
import { useCoverPayrollEvent } from '../../hooks/api/usePayroll';
import { useTransactions } from '../../hooks/api/useTransactions';
import { CategoryType } from '../../lib/enums';
import { longDay, shortDay } from '../../utils/income';
import { canMarkReceived, receivedCandidates, receivedLink, receivedSummary, receivedWindow, type PayrollReceived, type ReceivedCandidateRow } from '../../utils/payrollReceived';
import { DialogShell } from '../people/ui';
import { BTN_SECONDARY_TOUCH, MUTED, errorText, useIncomeTexts, useMoney } from './shared';

/** A local Date at midnight for a 'YYYY-MM-DD' (the transaction list formats its dates with local fields). */
const localDate = (day: string): Date => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

export interface EventReceiptProps {
  householdId: string;
  employmentId: string;
  /** Receiving account of the job: "Já recebi" lists its incomes (all accounts when null). */
  accountId: string | null;
  canEdit: boolean;
  today: string;
  /** The key of the event (payrollEventKey). */
  eventKey: string;
  /** Forecast date and net (reais). */
  date: string;
  forecast: number;
  received: PayrollReceived | null | undefined;
}

/**
 * P48 09: under an event of the job (13th installment, vacation, FGTS birthday withdrawal). Covered: "Previsto R$ X ·
 * recebido R$ Y em DD/MM" (the second number only when it differs) and "Ver lançamento". Not covered and close to today:
 * "Já recebi", which links an income that already exists.
 */
export function EventReceipt(props: EventReceiptProps) {
  const tx = useIncomeTexts();
  const money = useMoney();
  const [picking, setPicking] = useState(false);
  const summary = receivedSummary(props.forecast, props.received);
  if (summary) {
    const forecast = money(summary.forecastCents / 100);
    const line = summary.receivedCents === null
      ? tx('incomeReceivedSame', { forecast, date: shortDay(summary.date) })
      : tx('incomeReceivedLine', { forecast, received: money(summary.receivedCents / 100), date: shortDay(summary.date) });
    return (
      <p data-testid="event-received" className={`text-xs ${MUTED}`}>
        {line}
        {' · '}
        <Link to={receivedLink(summary)} className="text-primary-600 underline dark:text-primary-400">{tx('incomeReceivedOpen')}</Link>
      </p>
    );
  }
  if (!props.canEdit || !canMarkReceived({ date: props.date, received: props.received }, props.today)) return null;
  return (
    <>
      <button type="button" data-testid="event-already-received" onClick={() => setPicking(true)} className={`${BTN_SECONDARY_TOUCH} px-3 text-xs`}>
        {tx('incomeAlreadyReceived')}
      </button>
      {picking && <AlreadyReceivedDialog {...props} onClose={() => setPicking(false)} />}
    </>
  );
}

function AlreadyReceivedDialog({ householdId, employmentId, accountId, eventKey, date, onClose }: EventReceiptProps & { onClose: () => void }) {
  const tx = useIncomeTexts();
  const money = useMoney();
  const { success, error: showError } = useToastContext();
  const cover = useCoverPayrollEvent();
  const range = receivedWindow(date);
  const list = useTransactions({ householdId, startDate: localDate(range.from), endDate: localDate(range.to), type: CategoryType.INCOME, limit: 100 });
  const rows = receivedCandidates(((list.data?.data ?? []) as ReceivedCandidateRow[]), date, accountId);
  const pick = async (id: string) => {
    if (cover.isPending) return;
    try {
      await cover.mutateAsync({ transactionId: id, payrollEvent: { employmentId, key: eventKey } });
      success(tx('incomeSaved'));
      onClose();
    } catch (error: unknown) {
      showError(errorText(error, tx));
    }
  };
  return (
    <DialogShell open onClose={onClose} canClose={!cover.isPending} titleId="income-already-received-title" title={tx('incomeAlreadyReceivedTitle')} widthClass="max-w-lg">
      <div className="space-y-3">
        <p className={`text-sm ${MUTED}`}>{tx('incomeAlreadyReceivedHint', { date: longDay(date) })}</p>
        {list.isPending ? (
          <p role="status" className={`text-sm ${MUTED}`}>{tx('incomeLoading')}</p>
        ) : rows.length === 0 ? (
          <p className={`text-sm ${MUTED}`}>{tx('incomeAlreadyReceivedEmpty')}</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  data-testid="already-received-option"
                  disabled={cover.isPending}
                  onClick={() => void pick(r.id)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-sm text-gray-900 hover:opacity-80 dark:text-white"
                  aria-label={tx('incomeAlreadyReceivedPick', { description: r.description ?? '', amount: money(Number(r.amount)), date: longDay(String(r.date).slice(0, 10)) })}
                >
                  <span className="min-w-0 truncate">{r.description}</span>
                  <span className="shrink-0 tabular-nums">{money(Number(r.amount))} · {shortDay(String(r.date).slice(0, 10))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DialogShell>
  );
}
