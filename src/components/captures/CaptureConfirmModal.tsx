import { useEffect, useState, type FormEvent } from 'react';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useCurrencyMask } from '../../hooks/useCurrencyMask';
import { useAvailableAccounts } from '../../hooks/api/useAccounts';
import { useCapturePaymentOptions, useConfirmCapture, useConfirmCapturePayment } from '../../hooks/api/useCaptures';
import { TransactionType, getCategoriesByType, CategoryType } from '../../lib/enums';
import { formatDateForAPI } from '../../utils/format';
import {
  appLabel,
  buildConfirmBody,
  captureAccountOptions,
  dateFromDayKey,
  draftFromSuggestion,
  localDayKey,
  DESCRIPTION_MAX,
  type CaptureDraft,
  type CaptureDraftField,
  type CaptureItem,
} from '../../utils/captureInbox';
import { captureText, type CaptureTextKey } from '../../utils/captureTexts';
import { readingOf, warningText } from '../../utils/captureReading';
import SelectCombobox from '../SelectCombobox';
import CategoryCombobox from '../CategoryCombobox';
import { DatePicker } from '../DatePicker';
import { DialogShell, INPUT_CLS, LABEL_CLS, BTN_PRIMARY, BTN_SECONDARY, ERROR_CLS, MUTED_CLS } from '../people/ui';
import { QuickSplitPills } from '../people/QuickSplitPills';
import { usePeople, type Person } from '../../hooks/api/usePeople';
import { shareFailureMessage } from '../../utils/people';
import { confirmExtras, quickSplitPerson, readLastSplitPerson, writeLastSplitPerson, type QuickSplit } from '../../utils/defaultSplit';
import { installmentHint, installmentOptions, installmentsAllowed, openingInstallments, withInstallments } from '../../utils/captureInstallments';
import { initialSelection, paymentBody, type PaymentAmounts, type PaymentMissing } from '../../utils/captureBillPayment';
import CaptureBillPaymentBlock from './CaptureBillPaymentBlock';
import { RefundField } from '../transactions/RefundField';
import { categoryListType } from '../../utils/refund';

/** The touch target the phone needs (WCAG 2.5.5 and the Android guideline). */
const TOUCH = 'min-h-[44px]';

const PAYMENT_MISSING_TEXT: Record<PaymentMissing, string> = {
  bills: 'marque ao menos uma conta',
  amount: 'o valor de cada conta marcada',
  difference: 'contas que somem o valor da captura',
  account: 'a conta de onde saiu o pagamento (não um cartão)',
  date: 'a data',
};

const MISSING_TEXT: Record<CaptureDraftField, CaptureTextKey> = {
  type: 'captureFormType',
  accountId: 'captureFormAccount',
  categoryName: 'captureFormCategory',
  amount: 'captureFormAmount',
  date: 'captureFormDate',
};

interface CaptureConfirmModalProps {
  item: CaptureItem;
  householdId: string;
  /** Called after the transaction exists, or when the capture stopped being pending (409): the list then refreshes. */
  onDone: () => void;
  onClose: () => void;
}

/**
 * The transaction form of one capture. It opens with what the suggestion gave and the user corrects any field; the
 * submit posts POST /captures/:id/confirm, never POST /transactions (the server sets the source reference).
 */
const CaptureConfirmModal = ({ item, householdId, onDone, onClose }: CaptureConfirmModalProps) => {
  const { t } = useI18n();
  const tx = (key: CaptureTextKey) => captureText(t, key);
  const { error: showError, success } = useToastContext();
  const confirm = useConfirmCapture();
  const confirmPayment = useConfirmCapturePayment();
  // "É pagamento de contas": the server says whether the capture may pay bills and which ones add up to its value
  const { data: paymentOptions } = useCapturePaymentOptions(item.id, householdId, item.status === 'PENDING');
  const [billsOn, setBillsOn] = useState(false);
  const [billsSelected, setBillsSelected] = useState<string[]>([]);
  const [billAmounts, setBillAmounts] = useState<PaymentAmounts>({});
  const [billsTouched, setBillsTouched] = useState(false);
  useEffect(() => {
    if (billsTouched || !paymentOptions) return;
    const start = initialSelection(paymentOptions);
    setBillsOn(start.on);
    setBillsSelected(start.selected);
    setBillAmounts(start.amounts);
  }, [paymentOptions, billsTouched]);
  const asBills = !!paymentOptions?.eligible && billsOn;
  const { data: availableAccounts } = useAvailableAccounts(householdId, false);
  const accountOptions = captureAccountOptions(availableAccounts?.accounts ?? []);

  const [draft, setDraft] = useState<CaptureDraft>(() =>
    draftFromSuggestion(item.suggestion, localDayKey(new Date().toISOString()) ?? ''),
  );
  const currency = useCurrencyMask(item.suggestion.amount ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const saving = confirm.isPending || confirmPayment.isPending;
  // P19: one-tap split with the last person used
  const { data: people = [] } = usePeople(householdId);
  const [split, setSplit] = useState<QuickSplit>('mine');
  const [chosen, setChosen] = useState<Person | null>(null);
  const splitPerson = chosen ?? quickSplitPerson(people, readLastSplitPerson());
  // "É um acerto com <pessoa>": the money changed hands with the person (paid to them, or received from them)
  const [isSettlement, setIsSettlement] = useState(false);
  // P22: "Parcelada em" (a card notification never says it). The amount stays the total of the purchase.
  // P31 L2: opens with the number the notification read ("em 3x"); the user can change it before confirming.
  const [installments, setInstallments] = useState(() => openingInstallments(readingOf(item).installments));
  const partCurrency = useCurrencyMask('');

  const set = <K extends keyof CaptureDraft>(field: K, value: CaptureDraft[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  const reading = readingOf(item);
  // A refund capture is an income that cancels an expense: it keeps the category of the purchase, so the picker lists the
  // expense categories while the capture is a refund (utils/refund.ts) and the user has not turned it into an expense.
  const refundNow = reading.refund && draft.type !== 'EXPENSE';
  const listOf = (type: CaptureDraft['type'], refund: boolean) => (categoryListType({ isRefund: refund, type: type ?? '', isCreditCardContext: false }) === 'INCOME' ? CategoryType.INCOME : CategoryType.EXPENSE);

  // Changing the type drops a system category that does not belong to it; a custom one stays (its type is not known here).
  const chooseType = (type: CaptureDraft['type']) => {
    setDraft((current) => {
      if (current.type === type || !current.categoryName || current.categoryName.startsWith('CUSTOM:')) {
        return { ...current, type };
      }
      const allowed = getCategoriesByType(listOf(type, reading.refund && type !== 'EXPENSE'));
      return { ...current, type, categoryName: allowed.includes(current.categoryName as never) ? current.categoryName : '' };
    });
  };

  const typeEnum = draft.type === 'INCOME' ? (refundNow ? TransactionType.EXPENSE : TransactionType.INCOME) : draft.type === 'EXPENSE' ? TransactionType.EXPENSE : undefined;
  const dayDate = dateFromDayKey(draft.date);
  const amountValue = currency.numericValue > 0 ? currency.numericValue : null;
  const accountType = (availableAccounts?.accounts ?? []).find((account) => account.id === draft.accountId)?.type ?? null;
  const canSplit = installmentsAllowed(draft.type, accountType);
  const installmentCount = canSplit ? Number(installments) : 1;
  const partValue = partCurrency.numericValue > 0 ? partCurrency.numericValue : null;
  const hint = installmentHint(amountValue, installmentCount, partValue);

  const submitBillPayment = async () => {
    const cardIds = (availableAccounts?.accounts ?? []).filter((a) => a.type === 'CREDIT').map((a) => a.id ?? '');
    const result = paymentBody(paymentOptions!, billsSelected, billAmounts, { sourceAccountId: draft.accountId, date: draft.date, cardAccountIds: cardIds });
    if (!result.ok) {
      setProblem(`${tx('captureFormMissing')}: ${result.missing.map((m) => PAYMENT_MISSING_TEXT[m]).join(', ')}.`);
      return;
    }
    setProblem(null);
    try {
      const done = await confirmPayment.mutateAsync({ id: item.id, householdId, body: result.body });
      const count = done?.transactionIds?.length ?? result.body.items.length;
      success(count > 1 ? `Captura ligada a ${count} contas pagas.` : 'Captura ligada à conta paga.');
      onDone();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 409) {
        showError(tx('captureChangedElsewhere'));
        onDone();
        return;
      }
      setProblem(tx('captureActionFailed'));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (asBills) {
      await submitBillPayment();
      return;
    }
    const result = buildConfirmBody({ ...draft, amount: amountValue, description: draft.description.slice(0, DESCRIPTION_MAX) });
    if (!result.ok) {
      const labels = result.missing.map((field) => tx(MISSING_TEXT[field]));
      if (result.missing.includes('amount') && result.missing.length === 1) setProblem(tx('captureFormAmountInvalid'));
      else setProblem(`${tx('captureFormMissing')}: ${labels.join(', ')}.`);
      return;
    }
    const parts = withInstallments(result.body, { count: installmentCount, accountType, installmentAmount: partValue });
    if (!parts.ok) {
      setProblem(parts.reason === 'tooSmall' ? 'O valor é pequeno demais para dividir nessas parcelas.' : 'Informe um valor de parcela maior que zero.');
      return;
    }
    setProblem(null);
    const extras = confirmExtras({ settlement: isSettlement, split, person: splitPerson, type: result.body.type, installments: installmentCount });
    try {
      await confirm.mutateAsync({ id: item.id, householdId, body: { ...parts.body, ...extras } });
      if ((extras.shares || extras.settlement) && splitPerson) writeLastSplitPerson(splitPerson.id);
      success(tx('captureConfirmedToast'));
      onDone();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 409) {
        showError(tx('captureChangedElsewhere'));
        onDone();
        return;
      }
      setProblem((error as { code?: string }).code === 'PERSON_IS_SELF' ? shareFailureMessage(error, tx('captureActionFailed')) : tx('captureActionFailed'));
    }
  };

  const noAccounts = accountOptions.length === 0;
  const warning = warningText(reading.warning);
  // What the reader understood that the form has no field for: the merchant and the card ending.
  const readNote = [reading.merchant, reading.cardLast4 ? `cartão final ${reading.cardLast4}` : null].filter(Boolean).join(' · ');
  const typeButton = (type: 'INCOME' | 'EXPENSE', label: string) => {
    const active = draft.type === type;
    return (
      <button
        type="button"
        aria-pressed={active}
        disabled={saving}
        onClick={() => chooseType(type)}
        className={`${TOUCH} flex-1 px-3 py-2 text-sm font-light rounded-md border transition-opacity disabled:opacity-50 ${
          active
            ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
            : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <DialogShell
      open
      onClose={onClose}
      canClose={!saving}
      titleId="capture-confirm-title"
      title={tx('captureFormTitle')}
      widthClass="max-w-md"
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className={`text-xs font-light ${MUTED_CLS}`}>
          {appLabel(item.package)} · {tx('captureFormIntro')}
        </p>
        {readNote && (
          <p className="text-sm font-light text-gray-800 dark:text-gray-200 break-words">
            <span className={MUTED_CLS}>Lido: </span>{readNote}
          </p>
        )}
        {warning && (
          <p role="note" className="rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-xs font-light text-amber-800 dark:text-amber-200">
            {warning}. Se for, descarte esta captura e lance a transferência pelo Extrato.
          </p>
        )}

        {paymentOptions?.eligible && (
          <CaptureBillPaymentBlock
            options={paymentOptions}
            on={billsOn}
            selected={billsSelected}
            amounts={billAmounts}
            disabled={saving}
            onToggle={(on) => {
              setBillsTouched(true);
              setBillsOn(on);
              setProblem(null);
            }}
            onSelected={(selected) => {
              setBillsTouched(true);
              setBillsSelected(selected);
            }}
            onAmount={(key, amount) => setBillAmounts((current) => (current[key] === amount ? current : { ...current, [key]: amount }))}
          />
        )}

        {!asBills && <div>
          <span className={LABEL_CLS}>{tx('captureFormType')}</span>
          <div className="flex gap-2">
            {typeButton('INCOME', tx('captureFormIncome'))}
            {typeButton('EXPENSE', tx('captureFormExpense'))}
          </div>
        </div>}

        {/* The server confirms a REFUND capture as a refund unless the user turns it into an expense */}
        {!asBills && refundNow && <RefundField checked onChange={() => undefined} disabled />}

        {!asBills && <div>
          <label htmlFor="capture-amount" className={LABEL_CLS}>{tx('captureFormAmount')}</label>
          <input
            id="capture-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            disabled={saving}
            value={currency.value}
            onChange={currency.onChange}
            className={`${INPUT_CLS} ${TOUCH} text-right text-lg`}
          />
        </div>}

        <div>
          <span className={LABEL_CLS}>{tx('captureFormDate')}</span>
          <DatePicker
            value={dayDate}
            onChange={(date) => set('date', date ? formatDateForAPI(date) : '')}
            placeholder={tx('captureFormDate')}
            disabled={saving}
            useModal
          />
        </div>

        <div>
          <span className={LABEL_CLS}>{asBills ? 'Conta de onde saiu o pagamento' : tx('captureFormAccount')}</span>
          <SelectCombobox
            value={draft.accountId}
            onValueChange={(value) => set('accountId', value)}
            options={accountOptions}
            placeholder={tx('captureFormAccount')}
            disabled={saving || noAccounts}
          />
          {noAccounts && <p className={`mt-1 ${ERROR_CLS}`}>{tx('captureFormNoAccounts')}</p>}
        </div>

        {canSplit && !asBills && (
          <div className="space-y-2">
            <div>
              <label htmlFor="capture-installments" className={LABEL_CLS}>Parcelada em</label>
              <select
                id="capture-installments"
                value={installments}
                disabled={saving}
                onChange={(e) => setInstallments(e.target.value)}
                aria-describedby={hint ? 'capture-installments-hint' : undefined}
                className={`${INPUT_CLS} ${TOUCH}`}
              >
                {installmentOptions().map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            {installmentCount > 1 && (
              <div>
                <label htmlFor="capture-installment-amount" className={LABEL_CLS}>Valor da parcela (se for diferente)</label>
                <input
                  id="capture-installment-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Divisão automática"
                  disabled={saving}
                  value={partCurrency.value}
                  onChange={partCurrency.onChange}
                  className={`${INPUT_CLS} ${TOUCH} text-right`}
                />
              </div>
            )}
            {hint && <p id="capture-installments-hint" className={`text-xs font-light ${MUTED_CLS}`}>{hint}. O valor acima é o total da compra.</p>}
          </div>
        )}

        {!asBills && <div>
          <span className={LABEL_CLS}>{tx('captureFormCategory')}</span>
          <CategoryCombobox
            value={draft.categoryName}
            onValueChange={(value) => set('categoryName', value)}
            placeholder={tx('captureFormCategory')}
            type={typeEnum}
            householdId={householdId}
            disabled={saving}
            allowCreate={false}
          />
        </div>}

        <div>
          <label htmlFor="capture-description" className={LABEL_CLS}>{tx('captureFormDescription')}</label>
          <input
            id="capture-description"
            type="text"
            maxLength={DESCRIPTION_MAX}
            disabled={saving}
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            className={`${INPUT_CLS} ${TOUCH}`}
          />
        </div>

        {!asBills && installmentCount === 1 && (draft.type === 'EXPENSE' || draft.type === 'INCOME') && people.length > 0 && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-light text-gray-900 dark:text-white">
              <input
                type="checkbox"
                checked={isSettlement}
                disabled={saving}
                onChange={(e) => setIsSettlement(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 dark:border-gray-600"
                data-testid="capture-settlement"
              />
              {draft.type === 'INCOME' ? 'É um acerto: a pessoa me pagou' : 'É um acerto: paguei à pessoa'}
            </label>
            {isSettlement && (
              <div>
                <label htmlFor="capture-settlement-person" className={LABEL_CLS}>Acerto com</label>
                <select
                  id="capture-settlement-person"
                  value={splitPerson?.id ?? ''}
                  disabled={saving}
                  onChange={(e) => setChosen(people.find((p) => p.id === e.target.value) ?? null)}
                  className={`${INPUT_CLS} ${TOUCH}`}
                >
                  {!splitPerson && <option value="">Selecione a pessoa</option>}
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {draft.type === 'EXPENSE' && !asBills && !isSettlement && (
          <QuickSplitPills
            value={split}
            onChange={setSplit}
            person={splitPerson}
            people={people}
            onPersonChange={setChosen}
            disabled={saving}
            labelClass={LABEL_CLS}
            selectClass={`${INPUT_CLS} ${TOUCH}`}
            pillClass={(selected) =>
              `${TOUCH} px-3 py-2 text-sm font-light rounded-full border transition-opacity disabled:opacity-50 ${
                selected
                  ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
                  : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
              }`
            }
          />
        )}

        {problem && (
          <p role="alert" className={ERROR_CLS}>
            {problem}
          </p>
        )}

        <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className={`${BTN_SECONDARY} ${TOUCH} w-full sm:w-auto`}>
            {tx('captureFormCancel')}
          </button>
          <button type="submit" disabled={saving || noAccounts} className={`${BTN_PRIMARY} ${TOUCH} w-full sm:w-auto`}>
            {saving ? tx('captureFormSaving') : tx('captureFormSave')}
          </button>
        </div>
      </form>
    </DialogShell>
  );
};

export default CaptureConfirmModal;
