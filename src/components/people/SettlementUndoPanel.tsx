import { useEffect, useRef, useState } from 'react';
import { useAccounts } from '../../hooks/api/useAccounts';
import { useTransaction } from '../../hooks/api/useTransactions';
import { usePeopleTx } from '../../utils/peopleTexts';
import { undoChoice } from '../../utils/settlementScreens';
import type { SettlementOrigin } from '../../utils/settlementScreens';
import { BOX_CLS, BTN_SECONDARY, BTN_PRIMARY, CHECKBOX_CLS, MUTED_CLS, WARN_BOX_CLS } from './ui';

interface SettlementUndoPanelProps {
  householdId: string | undefined;
  /** The entry of the settlement on an account; null when the settlement has none. */
  transactionId: string | null;
  origin: SettlementOrigin | undefined;
  /** The entry's value, already formatted. */
  amountText: string;
  /** 'loading' while the settlements list is read again on opening; 'failed' when that read failed. */
  freshness: 'loading' | 'ready' | 'failed';
  busy: boolean;
  label: string;
  onConfirm: (deleteTransaction: boolean) => void;
  onCancel: () => void;
}

/**
 * The confirmation of "Desfazer acerto": the settlement is removed and the user chooses whether the entry it left on
 * the account goes too. An entry the settlement made comes ticked; one that came from the bank comes unticked and
 * warns, once ticked, that importing the statement again brings it back; with no entry there is no option.
 */
const SettlementUndoPanel = ({ householdId, transactionId, origin, amountText, freshness, busy, label, onConfirm, onCancel }: SettlementUndoPanelProps) => {
  const tx = usePeopleTx();
  const choice = undoChoice(origin);
  // The user's own choice, if any. Until the origin is read again (and when that read fails) the box is not ticked: an
  // origin kept from an earlier visit may be stale. It starts over whenever the origin changes.
  const [chosen, setChosen] = useState<boolean | null>(null);
  useEffect(() => { setChosen(null); }, [origin]);
  const checked = chosen ?? (freshness === 'ready' && choice.checkedByDefault);
  const entry = useTransaction(choice.offered && transactionId ? transactionId : '');
  const accounts = useAccounts({ householdId: householdId ?? '', includeInactive: true });
  const accountId = (entry.data as { accountId?: string | null } | undefined)?.accountId;
  const accountName = accountId ? accounts.data?.accounts?.find((account) => account.id === accountId)?.name : undefined;
  const wantsEntryDeleted = choice.offered && checked;
  // Opened from a row of a long ledger: bring the question into view
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => { rootRef.current?.scrollIntoView?.({ block: 'nearest' }); }, []);

  return (
    <div ref={rootRef} role="alertdialog" aria-label={label} className={BOX_CLS}>
      <p className="text-sm font-medium text-gray-900 dark:text-white">{label}</p>
      {choice.offered ? (
        <label className="flex items-start gap-2 text-sm text-gray-900 dark:text-white">
          <input type="checkbox" className={`${CHECKBOX_CLS} mt-0.5`} checked={checked} disabled={busy} onChange={(e) => setChosen(e.target.checked)} />
          <span>{accountName ? tx('pplUndoDeleteEntry', { amount: amountText, account: accountName }) : tx('pplUndoDeleteEntryNoAccount', { amount: amountText })}</span>
        </label>
      ) : null}
      {choice.offered && choice.warnsWhenChecked && checked && <p role="status" className={WARN_BOX_CLS}>{tx('pplUndoBankWarning')}</p>}
      {!wantsEntryDeleted && <p className={`text-xs ${MUTED_CLS}`}>{tx('pplDetLinkedKept')}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => onConfirm(wantsEntryDeleted)} disabled={busy || freshness === 'loading'} className={BTN_PRIMARY}>{tx('pplDetUndo')}</button>
        <button type="button" onClick={onCancel} disabled={busy} className={BTN_SECONDARY}>{tx('pplDetCancel')}</button>
      </div>
    </div>
  );
};

export default SettlementUndoPanel;
