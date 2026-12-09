import { useState } from 'react';
import type { Bill, RecurrenceInfo } from '../../utils/billsChecklist';
import { useAppTx } from '../../utils/appTexts';
import { occurrenceActions } from '../../utils/recurrenceOccurrence';
import OccurrenceActionDialog, { type OccurrenceTarget } from './OccurrenceActionDialog';

/**
 * P34 L3: under a recurrence line of "Contas do mês" (web checklist and the home card): "Já paguei" (an entry that
 * already exists, or launch it now) and "Pular este mês". Only for the next occurrence of an active recurrence.
 */
interface Props {
  bill: Pick<Bill, 'kind' | 'sourceId' | 'dueDate' | 'description' | 'amountCents'>;
  recurrences: ReadonlyMap<string, RecurrenceInfo> | undefined;
  /** 'rc': the colours of the home card. */
  variant?: 'rc';
}

const linkCls = 'min-h-[44px] px-1 text-xs font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400';
const rcLinkCls = 'min-h-[44px] px-1 text-xs font-semibold text-rc-accent underline-offset-2 hover:underline';

export default function BillOccurrenceActions({ bill, recurrences, variant }: Props) {
  const cls = variant === 'rc' ? rcLinkCls : linkCls;
  const tx = useAppTx();
  const [target, setTarget] = useState<OccurrenceTarget | null>(null);
  if (bill.kind !== 'recurrence') return null;
  const info = recurrences?.get(bill.sourceId);
  if (!info || !occurrenceActions(info, bill.dueDate).canMarkPaid) return null;
  const open = (kind: 'paid' | 'skip') =>
    setTarget({ kind, recurringId: bill.sourceId, description: bill.description, dueDate: bill.dueDate, frequency: info.frequency, anchorDay: info.startDate ? Number(info.startDate.slice(8, 10)) : undefined, plannedAmount: bill.amountCents / 100 });
  return (
    <>
      <div className="mt-1 flex flex-wrap gap-x-3">
        <button type="button" className={cls} onClick={() => open('paid')}>{tx('appOccPaidTitle')}</button>
        <button type="button" className={cls} onClick={() => open('skip')}>{tx('appOccSkipTitle')}</button>
      </div>
      <OccurrenceActionDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
