import { useState } from 'react';
import { useCurrency } from '../../context/CurrencyContext';
import { useToastContext } from '../../context/ToastContext';
import { useIncomeBase } from '../../hooks/api/useBudgets';
import { formatCurrency } from '../../utils/format';
import { incomeBaseAmount, incomeBaseLine, incomeBaseOrigin } from '../../utils/spendingScreen';
import { usePeopleTx } from '../../utils/peopleTexts';
import { IncomeBaseDialog } from './IncomeBaseDialog';

/**
 * P47 #01: the income base of the month the percentage ceilings use, edited in Ajustes › Recorrentes e tetos (it left the
 * top of Gastos; the category by percentage still shows it with a tap). The same dialog Gastos used.
 */
export function IncomeBaseCard({ householdId, month, canEdit }: { householdId: string | undefined; month: string; canEdit: boolean }) {
  const px = usePeopleTx();
  const { baseCurrency } = useCurrency();
  const { success } = useToastContext();
  const money = (cents: number): string => formatCurrency(cents / 100, baseCurrency);
  const incomeBase = useIncomeBase({ householdId, month });
  const [open, setOpen] = useState(false);

  const text = incomeBase.isError ? px('pplSpgBaseError') : incomeBase.isPending ? px('pplSpgBaseLoading') : incomeBaseLine(incomeBase.data, month, money);
  const origin = incomeBase.isError || incomeBase.isPending ? null : incomeBaseOrigin(incomeBase.data);
  const ready = !incomeBase.isPending && !incomeBase.isError;

  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2" data-testid="settings-income-base">
      <span className="min-w-0">
        <span className="block text-sm text-rc-ink">{text}</span>
        {origin && <span className="block text-xs text-rc-ink3">{origin}</span>}
      </span>
      {canEdit && ready && (
        <button type="button" onClick={() => setOpen(true)} className="min-h-[44px] flex-none px-2 text-sm font-semibold text-rc-accentInk" data-testid="settings-income-base-edit">
          {incomeBaseAmount(incomeBase.data) === null ? px('pplSpgSet') : px('pplSpgEdit')}
        </button>
      )}
      <IncomeBaseDialog open={open} view={incomeBase.data} month={month} householdId={householdId} money={money}
        onClose={() => setOpen(false)} onSaved={(message) => { setOpen(false); if (message) success(message); }} />
    </div>
  );
}
