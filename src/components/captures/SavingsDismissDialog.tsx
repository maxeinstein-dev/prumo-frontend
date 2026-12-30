import { useEffect, useState } from 'react';
import { PiggyBank } from 'lucide-react';
import { DialogShell, BTN_PRIMARY, BTN_SECONDARY, ERROR_CLS } from '../people/ui';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useAvailableAccounts } from '../../hooks/api/useAccounts';
import { useConfirmSavingsMove, useDismissCapture } from '../../hooks/api/useCaptures';
import { useAppTx } from '../../utils/appTexts';
import { captureFailureText } from '../../utils/captureFailure';
import type { CaptureItem } from '../../utils/captureInbox';
import { readingOf } from '../../utils/captureReading';
import { savingsMoveOf } from '../../utils/captureSavings';
import { captureText } from '../../utils/captureTexts';
import { formatCurrency } from '../../utils/format';

interface Props {
  item: CaptureItem | null;
  householdId: string | undefined;
  onClose: () => void;
}

const TOUCH = 'min-h-[44px]';

/**
 * Before the draft of a savings move is dismissed. The savings already has the money in it, so leaving the account balance
 * as it is would count it twice (or, taken back, not at all): the user confirms the move, or says the balance is already
 * right. The server refuses a dismissal without that answer.
 */
const SavingsDismissDialog = ({ item, householdId, onClose }: Props) => {
  const { t } = useI18n();
  const ax = useAppTx();
  const { success } = useToastContext();
  const { data: available } = useAvailableAccounts(householdId ?? '', false);
  const confirm = useConfirmSavingsMove();
  const dismiss = useDismissCapture();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [item?.id]);

  const move = item ? savingsMoveOf(item.parsed) : null;
  if (!item || !move) return null;

  const amount = formatCurrency(readingOf(item).amount ?? 0);
  const account = available?.accounts.find((a) => a.id === item.suggestion.accountId);
  const busy = confirm.isPending || dismiss.isPending;

  const send = async (settled: boolean) => {
    setError(null);
    try {
      if (settled) await dismiss.mutateAsync({ id: item.id, householdId, balanceSettled: true });
      else await confirm.mutateAsync({ id: item.id, householdId });
      success(ax(settled ? 'appSavDismissed' : 'appSavConfirmed'));
      onClose();
    } catch (failure) {
      setError(captureFailureText(failure, captureText(t, 'captureActionFailed')));
    }
  };

  return (
    <DialogShell
      open
      onClose={onClose}
      canClose={!busy}
      titleId="savings-dismiss-title"
      title={ax('appSavAskTitle')}
      icon={<PiggyBank className="h-5 w-5" aria-hidden="true" />}
      widthClass="max-w-lg"
    >
      <div className="space-y-4 text-sm font-light text-gray-700 dark:text-gray-300" data-testid="savings-dismiss">
        <p className="font-medium">{ax(move.putAway ? 'appSavAskPutAway' : 'appSavAskTakenBack', { amount })}</p>
        {account && <p>{ax('appSavAskBalance', { account: account.name, balance: formatCurrency(Number(account.balance) || 0) })}</p>}
        <p>{ax(move.putAway ? 'appSavAskPutAwayWhy' : 'appSavAskTakenBackWhy', { amount })}</p>
        {error && <p role="alert" className={ERROR_CLS}>{error}</p>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" onClick={() => void send(true)} disabled={busy} className={`${BTN_SECONDARY} ${TOUCH}`}>{ax('appSavAskSettled')}</button>
          <button type="button" onClick={() => void send(false)} disabled={busy} className={`${BTN_PRIMARY} ${TOUCH}`}>{ax(move.putAway ? 'appSavAskTakeOut' : 'appSavAskPutBack')}</button>
        </div>
      </div>
    </DialogShell>
  );
};

export default SavingsDismissDialog;
