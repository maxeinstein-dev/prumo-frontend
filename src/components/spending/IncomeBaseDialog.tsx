import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, INPUT_CLS, MUTED_CLS, getErrorMessage } from '../people/ui';
import { useRevertIncomeBase, useSetIncomeBase } from '../../hooks/api/useBudgets';
import MoneyInput from '../MoneyInput';
import { moneyFieldText } from '../../utils/moneyField';
import { monthLabel } from '../../utils/mobileShell';
import { usePeopleTx } from '../../utils/peopleTexts';
import {
  canRevertIncomeBase,
  incomeBaseAccount,
  incomeBaseAmount,
  incomeBaseAutomaticAmount,
  incomeBaseLine,
  incomeBaseOrigin,
  incomeBaseScope,
  incomeBaseUpdate,
  validateIncomeBase,
  type IncomeBaseView,
} from '../../utils/spendingScreen';

const asText = (amount: number): string => moneyFieldText(Math.round(amount * 100));

/**
 * The income base of ONE month the percentage ceilings apply to: shows the automatic account (salary + cash benefits),
 * lets the user type another value that holds for that month only, and (new server) go back to the automatic one.
 */
export function IncomeBaseDialog({
  open,
  view,
  month,
  householdId,
  money,
  onClose,
  onSaved,
}: {
  open: boolean;
  view: IncomeBaseView | null | undefined;
  month: string;
  householdId: string | undefined;
  money: (cents: number) => string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const px = usePeopleTx();
  return (
    <DialogShell open={open} onClose={onClose} canClose titleId="spending-base-title" widthClass="max-w-lg" title={px('pplIbTitle')}
      icon={<Wallet className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {open && <BaseForm view={view} month={month} householdId={householdId} money={money} onClose={onClose} onSaved={onSaved} />}
    </DialogShell>
  );
}

function BaseForm({ view, month, householdId, money, onClose, onSaved }: {
  view: IncomeBaseView | null | undefined;
  month: string;
  householdId: string | undefined;
  money: (cents: number) => string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const px = usePeopleTx();
  const amount = incomeBaseAmount(view);
  const [text, setText] = useState(amount !== null ? asText(amount) : '');
  const [error, setError] = useState<string | null>(null);
  const set = useSetIncomeBase();
  const revert = useRevertIncomeBase();
  const pending = set.isPending || revert.isPending;
  const account = incomeBaseAccount(view, money);
  const origin = incomeBaseOrigin(view);
  const automatic = incomeBaseAutomaticAmount(view);

  const save = async () => {
    const check = validateIncomeBase(text);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    try {
      await set.mutateAsync(incomeBaseUpdate(check.amount, month, householdId));
      onSaved(px('pplIbSaved', { month: monthLabel(month), amount: money(Math.round(check.amount * 100)), scope: incomeBaseScope(view, month) }));
    } catch (err) {
      setError(getErrorMessage(err, px('pplIbErrSave')));
    }
  };

  const backToAutomatic = async () => {
    setError(null);
    try {
      await revert.mutateAsync({ householdId, month });
      onSaved(px('pplIbReverted', { month: monthLabel(month) }));
    } catch (err) {
      setError(getErrorMessage(err, px('pplIbErrRevert')));
    }
  };

  return (
    <div className="space-y-4">
      <p className={`text-sm ${MUTED_CLS}`} data-testid="base-summary">
        {incomeBaseLine(view, month, money)}{origin ? ` (${origin})` : ''}{px('pplIbSummaryTail')}
      </p>
      {account ? (
        <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-900 dark:bg-gray-800 dark:text-white" data-testid="base-account">
          <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">{px('pplIbAutoHeader')}</p>
          <ul className="space-y-0.5">
            {account.lines.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-1 font-semibold">= {account.total}</p>
        </div>
      ) : automatic !== null ? (
        <p className={`text-sm ${MUTED_CLS}`} data-testid="base-habitual">{px('pplIbHabitual', { amount: money(Math.round(automatic * 100)) })}</p>
      ) : (
        <p className={`text-sm ${MUTED_CLS}`} data-testid="base-no-automatic">{px('pplIbNoAutomatic')}</p>
      )}
      <div>
        <label htmlFor="spending-base-field" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">{px('pplIbSetOther', { scope: incomeBaseScope(view, month) })}</label>
        <MoneyInput id="spending-base-field" autoComplete="off" value={text} disabled={pending}
          onValueChange={(next) => { setText(next); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
          placeholder={px('pplIbPlaceholder')} className={INPUT_CLS} data-testid="base-field" />
      </div>
      {automatic !== null && !account && (
        <button type="button" disabled={pending} onClick={() => { setText(asText(automatic)); setError(null); }}
          className="min-h-[44px] rounded-lg border border-gray-200 px-3 text-sm text-gray-900 dark:border-gray-800 dark:text-white">
          {px('pplIbUseHabitual', { amount: money(Math.round(automatic * 100)) })}
        </button>
      )}
      <p className={`text-xs ${MUTED_CLS}`}>{px('pplIbHolds', { scope: incomeBaseScope(view, month) })}</p>
      {error && <p role="alert" className="text-sm font-light text-red-600 dark:text-red-400" data-testid="base-error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {canRevertIncomeBase(view) && (
          <button type="button" onClick={() => void backToAutomatic()} disabled={pending} className={BTN_SECONDARY} data-testid="base-revert">
            {revert.isPending ? px('pplIbReverting') : px('pplIbBackAuto')}
          </button>
        )}
        <button type="button" onClick={onClose} disabled={pending} className={BTN_SECONDARY}>{px('pplIbCancel')}</button>
        <button type="button" onClick={() => void save()} disabled={pending} className={BTN_PRIMARY} data-testid="base-save">{set.isPending ? px('pplIbSaving') : px('pplIbSetMonth')}</button>
      </div>
    </div>
  );
}
