import { useMemo, useState } from 'react';
import { isLoadFailure } from '../utils/loadFailure';
import MobileCashFlow from '../components/cashflow/MobileCashFlow';
import { usePayerChoice } from '../hooks/usePayerChoice';
import { usePayNow } from '../components/cashflow/EarlyDiscountBits';
import { useKeepNow } from '../components/goals/KeepNow';
import { useI18n } from '../context/I18nContext';
import { useCurrency } from '../context/CurrencyContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useAccounts } from '../hooks/api/useAccounts';
import { useCashFlow } from '../hooks/api/useCashFlow';
import {
  DEFAULT_CASH_FLOW_DAYS,
  allEvents,
  buildDailySeries,
  cashAccounts,
  firstNegativeDate,
  groupEventsByDay,
  lowestPoint,
  normalizePeriod,
  balanceSplit,
  type CashFlowPoint,
  type CashFlowUnassignedInvoice,
} from '../utils/cashFlow';
import { cashFlowText, type CashFlowTextKey } from '../utils/cashFlowTexts';
import type { CashFlowLaunch } from '../utils/cashFlow';
import { launchPrefill, type LaunchPrefill } from '../utils/launchFromFlow';
import { useToday } from '../hooks/useToday';
import TransactionModal from '../components/TransactionModal';

/**
 * The cash flow page: the balance of the cash accounts day by day from today, from what is already known. P47 #21: one
 * screen for every width (the phone screen, MobileCashFlow); from 768 px up it sits in a centered column, like Gastos.
 */
const NO_UNASSIGNED: CashFlowUnassignedInvoice[] = [];

const CashFlow = () => {
  const { t } = useI18n();
  const tx = (key: CashFlowTextKey, vars?: Record<string, string | number>) => cashFlowText(t, key, vars);
  const { householdId } = useDefaultHousehold();
  const { baseCurrency } = useCurrency();

  const [days, setDays] = useState<number>(DEFAULT_CASH_FLOW_DAYS);
  const [accountId, setAccountId] = useState<string>('');
  // One "Pagar agora" at a time across the events of the screen
  const pay = usePayNow();
  // "Marcar como feito" of the planned contributions of the savings goals
  const keepNow = useKeepNow();
  // P48 07: "Lançar a partir deste": the usual form, filled with the forecast of the occurrence
  const todayKey = useToday();
  const [launching, setLaunching] = useState<LaunchPrefill | null>(null);
  const openLaunch = (launch: CashFlowLaunch) => setLaunching(launchPrefill(launch, todayKey));

  const accounts = useAccounts({ householdId: householdId ?? '' });
  const cashList = useMemo(() => cashAccounts(accounts.data?.accounts ?? []), [accounts.data]);
  const query = useCashFlow({ householdId, accountId: accountId || undefined, days });
  const data = query.data;
  const currency = data?.currency ?? baseCurrency;
  // The cards whose invoice has no paying account: the screen asks which account pays each one (saved on the card)
  const payerChoice = usePayerChoice(data?.unassignedInvoices ?? NO_UNASSIGNED);

  const points: CashFlowPoint[] = useMemo(() => (data ? buildDailySeries(data) : []), [data]);
  const pointByDate = useMemo(() => new Map(points.map((p) => [p.date, p])), [points]);
  const lowest = useMemo(() => lowestPoint(points), [points]);
  const negativeDate = useMemo(() => firstNegativeDate(points), [points]);
  // Free / kept / total when savings goals keep money in the accounts (the starting balance is the free one)
  const split = data ? balanceSplit(data) : null;
  const dayGroups = useMemo(() => (data ? groupEventsByDay(allEvents(data)) : []), [data]);

  const selectPeriod = (value: number) => setDays(normalizePeriod(value));

  const loading = !householdId || query.isPending;
  // P47 #21: one screen for every width; from 768 px up it sits in a centered column, like Gastos
  return (
    <div className="mx-auto w-full max-w-2xl">
      <MobileCashFlow
        loading={loading}
        failed={!loading && (isLoadFailure(query) || !data)}
        mismatch={(query.error as { status?: number } | null)?.status === 400}
        onRetry={() => void query.refetch()}
        data={data}
        points={points}
        lowest={lowest}
        negativeDate={negativeDate}
        dayGroups={dayGroups}
        pointByDate={pointByDate}
        currency={currency}
        keepNow={keepNow}
        split={split}
        days={days}
        onSelectDays={selectPeriod}
        accountId={accountId}
        onSelectAccount={setAccountId}
        accounts={cashList.map((account) => ({ id: account.id, name: account.name }))}
        tx={tx}
        pay={pay}
        payerChoice={payerChoice}
        onLaunch={openLaunch}
      />
      {keepNow.dialog}
      {launching && (
        <TransactionModal transaction={null} onClose={() => setLaunching(null)} defaultAccountId={launching.accountId} prefill={launching} />
      )}
    </div>
  );
};

export default CashFlow;
