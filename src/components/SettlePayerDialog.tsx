import { useEffect, useRef, useState } from 'react';
import { CheckCircle } from 'lucide-react';
import { useFormAccounts } from '../hooks/useFormAccounts';
import { useSettlePayer, usePeople } from '../hooks/api/usePeople';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useToastContext } from '../context/ToastContext';
import { useCurrency } from '../context/CurrencyContext';
import { usePeopleTx } from '../utils/peopleTexts';
import { formatCurrency } from '../utils/format';
import { parseMoneyInput } from '../utils/locale';
import { changeChoice, initialSettleDraft, settleBody, settleSummary, type SettleChoice, type SettleDraft } from '../utils/payerSettle';
import { shareFailureMessage } from '../utils/people';
import MoneyInput from './MoneyInput';
import { BTN_PRIMARY, BTN_SECONDARY, DialogShell, ERROR_CLS, INPUT_CLS, LABEL_CLS, MUTED_CLS, NOTICE_BOX_CLS } from './people/ui';

export interface SettlePayerTarget {
  id?: string;
  description?: string;
  /** The expected amount: the user's part of the bill. */
  amount: number;
  paidByPersonId?: string | null;
  paidByPersonName?: string | null;
}

interface SettlePayerDialogProps {
  /** The pending occurrence with a payer; null keeps the dialog closed. */
  transaction: SettlePayerTarget | null;
  onClose: () => void;
}

const pillClass = (selected: boolean) =>
  `min-h-[44px] px-3 py-2 text-sm font-light rounded-full border transition-opacity disabled:opacity-50 ${
    selected
      ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
  }`;

/**
 * P44 L7, decision 5: the baixa of the occurrence of a recurrence that has a default payer. Each month the user says who
 * really paid: the person (the user's part is recorded, "I owe", no account moves) or the user (the whole bill from an
 * account, and the person owes half). One request (settle-payer): the server does it atomically and idempotently.
 */
const SettlePayerDialog = ({ transaction, onClose }: SettlePayerDialogProps) => {
  const tx = usePeopleTx();
  const { baseCurrency } = useCurrency();
  const { success, error: showError } = useToastContext();
  const { householdId } = useDefaultHousehold();
  const { accounts } = useFormAccounts();
  const { data: people = [] } = usePeople(householdId ?? undefined);
  const settle = useSettlePayer();
  const [draft, setDraft] = useState<SettleDraft>({ choice: 'person', amountText: '', accountId: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const id = transaction?.id;
  const planned = transaction?.amount ?? 0;

  // Every opening starts from the expected amount, with "the person paid" (the usual case of the recurrence)
  useEffect(() => {
    if (!transaction) return;
    setDraft(initialSettleDraft(planned));
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const name = transaction?.paidByPersonName || people.find((p) => p.id === transaction?.paidByPersonId)?.name || '';
  const cashAccounts = accounts.filter((a) => a.type !== 'CREDIT' && a.type !== 'INVESTMENT');
  const account = cashAccounts.find((a) => a.id === draft.accountId);
  const amountValue = parseMoneyInput(draft.amountText);
  const amountCents = amountValue !== null && amountValue > 0 ? Math.round(amountValue * 100) : 0;
  const sentence = amountCents > 0 && (draft.choice === 'person' || account)
    ? settleSummary({ choice: draft.choice, name, amountCents, accountName: account?.name ?? '' })
    : null;

  const choose = (choice: SettleChoice) => {
    setDraft((d) => changeChoice(d, choice, planned));
    setFormError(null);
  };

  const save = async () => {
    if (!transaction?.id || savingRef.current) return;
    const result = settleBody(draft);
    if (!result.ok) {
      setFormError(result.error === 'account' ? tx('pplBaixaChooseAccount') : tx('pplBaixaAmountInvalid'));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await settle.mutateAsync({ transactionId: transaction.id, body: result.body });
      success(tx('pplBaixaDone'));
      onClose();
    } catch (err: unknown) {
      const message = shareFailureMessage(err, tx('pplBaixaFail'));
      setFormError(message);
      showError(message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <DialogShell open={!!transaction} onClose={onClose} canClose={!saving} titleId="settle-payer-title" widthClass="max-w-md" title={tx('pplBaixaTitle', { name: transaction?.description || '-' })}
      icon={<CheckCircle className="h-5 w-5 text-gray-500 dark:text-gray-400 mr-3 flex-shrink-0" aria-hidden="true" />}>
      {transaction && (
        <div className="space-y-4 min-w-0">
          <p className={`text-sm ${MUTED_CLS}`}>{tx('pplBaixaExpected', { amount: formatCurrency(planned, baseCurrency) })}</p>

          <div>
            <div className={LABEL_CLS} id="settle-who-label">{tx('pplBaixaWho')}</div>
            <div role="group" aria-label={tx('pplBaixaWho')} className="flex flex-wrap gap-2 py-1">
              <button type="button" aria-pressed={draft.choice === 'person'} disabled={saving} onClick={() => choose('person')} className={pillClass(draft.choice === 'person')}>
                {tx('pplBaixaPersonPaid', { name })}
              </button>
              <button type="button" aria-pressed={draft.choice === 'me'} disabled={saving} onClick={() => choose('me')} className={pillClass(draft.choice === 'me')}>
                {tx('pplBaixaIPaid')}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="settle-amount" className={LABEL_CLS}>{draft.choice === 'me' ? tx('pplBaixaTotalLabel') : tx('pplBaixaPartLabel')}</label>
            <MoneyInput id="settle-amount" value={draft.amountText} disabled={saving} className={INPUT_CLS}
              onValueChange={(text) => { setDraft((d) => ({ ...d, amountText: text })); setFormError(null); }} />
          </div>

          {draft.choice === 'me' && (
            <div>
              <label htmlFor="settle-account" className={LABEL_CLS}>{tx('pplBaixaAccount')}</label>
              <select id="settle-account" value={draft.accountId} disabled={saving} className={INPUT_CLS}
                onChange={(e) => { setDraft((d) => ({ ...d, accountId: e.target.value })); setFormError(null); }}>
                <option value="">{tx('pplBaixaChooseAccount')}</option>
                {cashAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}

          {sentence && <div className={NOTICE_BOX_CLS} aria-live="polite"><p data-testid="settle-sentence">{sentence}</p></div>}
          {formError && <p role="alert" className={ERROR_CLS}>{formError}</p>}

          <div className="flex gap-3 justify-end pt-2">
            <button type="button" onClick={onClose} disabled={saving} className={BTN_SECONDARY}>{tx('pplBaixaCancel')}</button>
            <button type="button" onClick={() => void save()} disabled={saving} className={BTN_PRIMARY}>
              {saving ? tx('pplBaixaConfirming') : tx('pplBaixaConfirm')}
            </button>
          </div>
        </div>
      )}
    </DialogShell>
  );
};

export default SettlePayerDialog;
