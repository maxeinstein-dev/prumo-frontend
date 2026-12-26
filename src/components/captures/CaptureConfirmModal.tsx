import { useAppTx, type AppTextKey } from '../../utils/appTexts';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useI18n } from '../../context/I18nContext';
import { useToastContext } from '../../context/ToastContext';
import { useCurrencyMask } from '../../hooks/useCurrencyMask';
import MoneyInput from '../MoneyInput';
import { useAvailableAccounts } from '../../hooks/api/useAccounts';
import { useCapturePaymentOptions, useConfirmCapture, useConfirmCapturePayment, useLinkCapture, usePossibleMatches, useRememberCardRule } from '../../hooks/api/useCaptures';
import { TransactionType, getCategoriesByType, CategoryType } from '../../lib/enums';
import { formatCurrency, formatDateForAPI } from '../../utils/format';
import {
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
import { bankMergeOf, captureOrigin, fallbackCategory, readingOf, warningText } from '../../utils/captureReading';
import { cardToRemember, linkLoses, matchQueryOfDraft, matchSearchKey, matchTitle, type MatchQuery, type PossibleMatch } from '../../utils/captureMatches';
import { dayMonth } from '../../utils/locale';
import SelectCombobox from '../SelectCombobox';
import CategoryCombobox from '../CategoryCombobox';
import { DatePicker } from '../DatePicker';
import { DialogShell, INPUT_CLS, LABEL_CLS, BTN_PRIMARY, BTN_SECONDARY, ERROR_CLS, MUTED_CLS } from '../people/ui';
import { QuickSplitPills } from '../people/QuickSplitPills';
import { usePeople, type Person } from '../../hooks/api/usePeople';
import { shareFailureMessage } from '../../utils/people';
import { confirmExtras, quickSplitPerson, readLastSplitPerson, writeLastSplitPerson, type QuickSplit } from '../../utils/defaultSplit';
import { bankInvoiceNote, firstInvoiceNote, installmentHint, installmentOptions, installmentsAllowed, openingInstallments, withInstallments } from '../../utils/captureInstallments';
import { effectiveClosingDay } from '../../utils/closingDay';
import { initialSelection, paymentBody, type PaymentAmounts, type PaymentMissing } from '../../utils/captureBillPayment';
import CaptureBillPaymentBlock from './CaptureBillPaymentBlock';
import { RefundField } from '../transactions/RefundField';
import { categoryListType } from '../../utils/refund';
import { refundCategory, refundOptionsOf, refundOptionText, refundOriginOf, withRefundOrigin } from '../../utils/captureRefund';
import CaptureMapLink from './CaptureMapLink';
import { captureFailureText } from '../../utils/captureFailure';

/** The touch target the phone needs (WCAG 2.5.5 and the Android guideline). */
const TOUCH = 'min-h-[44px]';

const PAYMENT_MISSING_KEY: Record<PaymentMissing, AppTextKey> = {
  bills: 'appCcmMissBills',
  amount: 'appCcmMissAmount',
  difference: 'appCcmMissDifference',
  account: 'appCcmMissAccount',
  date: 'appCcmMissDate',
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
  const ax = useAppTx();
  const { error: showError, success } = useToastContext();
  const confirm = useConfirmCapture();
  const confirmPayment = useConfirmCapturePayment();
  const linkCapture = useLinkCapture();
  const rememberCard = useRememberCardRule(householdId);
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

  const [draft, setDraft] = useState<CaptureDraft>(() => {
    const start = draftFromSuggestion(item.suggestion, localDayKey(new Date().toISOString()) ?? '');
    // P50 07: a refund keeps the category of the purchase it gives back, when the server suggests none
    return { ...start, categoryName: refundCategory(item.parsed, start.categoryName) };
  });
  // P50 07: the purchase this refund gives back (the server's suggestion); the user changes it or takes it out
  const refundOptions = refundOptionsOf(item.parsed);
  const [refundOfId, setRefundOfId] = useState<string | null>(() => refundOriginOf(item.parsed)?.transactionId ?? null);
  const currency = useCurrencyMask(item.suggestion.amount ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const saving = confirm.isPending || confirmPayment.isPending || linkCapture.isPending;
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
  // P38 L1: "lembrar o final 4321 neste cartão" (off until the user ticks it: it writes a rule that outlives this capture)
  const [remember, setRemember] = useState(false);
  // P38 L1: the answer to "parece com ..." is for one question (account, amount, day, type); a new question asks again
  const [dismissedKey, setDismissedKey] = useState('');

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
  // P47 #19: "Mais opções" opens once when the capture already uses one of its fields (installments read, a settlement,
  // a split chosen); after that it obeys the tap
  const [moreOpen, setMoreOpen] = useState(false);
  const moreInUse = installmentCount > 1 || isSettlement || split !== 'mine';
  // the button only when the block has a field to show (installments on a card, a settlement with people, a split on an expense)
  const moreHasFields = canSplit || (installmentCount === 1 && (draft.type === 'EXPENSE' || draft.type === 'INCOME') && people.length > 0) || draft.type === 'EXPENSE';
  useEffect(() => {
    if (moreInUse) setMoreOpen(true);
  }, [moreInUse]);
  const partValue = partCurrency.numericValue > 0 ? partCurrency.numericValue : null;
  const hint = installmentHint(amountValue, installmentCount, partValue);
  // P50 03: where the series starts (the card's window) and, when the bank says another bill, its warning
  const chosenAccount = (availableAccounts?.accounts ?? []).find((account) => account.id === draft.accountId);
  const firstInvoice = firstInvoiceNote({ count: installmentCount, date: draft.date, closingDay: effectiveClosingDay(chosenAccount), isCard: accountType === 'CREDIT' });
  const bankInvoice = bankInvoiceNote(item.suggestion.bankInvoiceMonth, installmentCount);

  // P38 L1: a transaction already in the books with the same account, amount and a close day. Typing an amount asks again once
  // it settles (300 ms); a purchase in installments is not compared (its amount is the total, the books hold the parts).
  // (and not before the accounts are known: whether it is a card, hence in installments, depends on them)
  const rawMatchQuery = !availableAccounts || installmentCount > 1 ? null : matchQueryOfDraft(draft, amountValue);
  const [matchQuery, setMatchQuery] = useState<MatchQuery | null>(rawMatchQuery);
  const rawMatchKey = matchSearchKey(rawMatchQuery);
  useEffect(() => {
    if (rawMatchKey === matchSearchKey(matchQuery)) return;
    // Only a question that replaces another one waits (digits being typed); the first question runs at once
    const timer = setTimeout(() => setMatchQuery(rawMatchQuery), matchQuery && rawMatchQuery ? 300 : 0);
    return () => clearTimeout(timer);
  }, [rawMatchKey, rawMatchQuery, matchQuery]);
  const possible = usePossibleMatches(householdId, asBills || item.status !== 'PENDING' ? null : matchQuery);
  const matches: PossibleMatch[] = matchSearchKey(matchQuery) === dismissedKey || matchSearchKey(matchQuery) !== rawMatchKey ? [] : (possible.data ?? []);
  const wants = confirmExtras({ settlement: isSettlement, split, person: splitPerson, type: draft.type ?? '', installments: 1 });
  // A settlement pays back purchases that already have their categories, and stays out of the spending, the income and the
  // caps: the form neither shows nor asks for its category, and sends the generic one (as the settlement of Pessoas does).
  const settling = !!confirmExtras({ settlement: isSettlement, split, person: splitPerson, type: draft.type ?? '', installments: installmentCount }).settlement;
  const settlementCategory = settling && draft.type ? fallbackCategory(draft.type) : null;
  const LOSE_KEY = { split: 'appCcmMatchLoseSplit', settlement: 'appCcmMatchLoseSettlement', category: 'appCcmMatchLoseCategory', month: 'appCcmMatchLoseMonth' } as const;
  const loseText = (match: PossibleMatch): string => {
    const lost = linkLoses({ hasSplit: !!wants.shares, hasSettlement: !!wants.settlement, categoryName: settling ? '' : draft.categoryName, date: draft.date }, match);
    return lost.length ? ax('appCcmMatchLoses', { things: lost.map((key) => ax(LOSE_KEY[key])).join(', ') }) : '';
  };
  const toRemember = asBills ? null : cardToRemember(item, draft);
  // The rule is saved after the capture is settled, never before: a failure only costs the rule, and says so.
  const rememberIfAsked = async () => {
    if (!remember || !toRemember) return;
    try {
      await rememberCard.mutateAsync(toRemember);
    } catch {
      showError(ax('appCcmRememberFail'));
    }
  };

  const linkTo = async (match: PossibleMatch) => {
    if (saving) return;
    setProblem(null);
    try {
      await linkCapture.mutateAsync({ id: item.id, householdId, transactionId: match.id });
      await rememberIfAsked();
      success(ax('appCcmMatchLinked'));
      onDone();
    } catch (error) {
      if ((error as { status?: number }).status === 409) {
        showError(captureFailureText(error, tx('captureChangedElsewhere')));
        onDone();
        return;
      }
      setProblem(captureFailureText(error, tx('captureActionFailed')));
    }
  };

  const submitBillPayment = async () => {
    const cardIds = (availableAccounts?.accounts ?? []).filter((a) => a.type === 'CREDIT').map((a) => a.id ?? '');
    const result = paymentBody(paymentOptions!, billsSelected, billAmounts, { sourceAccountId: draft.accountId, date: draft.date, cardAccountIds: cardIds });
    if (!result.ok) {
      setProblem(`${tx('captureFormMissing')}: ${result.missing.map((m) => ax(PAYMENT_MISSING_KEY[m])).join(', ')}.`);
      return;
    }
    setProblem(null);
    try {
      const done = await confirmPayment.mutateAsync({ id: item.id, householdId, body: result.body });
      const count = done?.transactionIds?.length ?? result.body.items.length;
      success(count > 1 ? ax('appCcmLinkedMany', { count }) : ax('appCcmLinkedOne'));
      onDone();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 409) {
        showError(captureFailureText(error, tx('captureChangedElsewhere')));
        onDone();
        return;
      }
      setProblem(captureFailureText(error, tx('captureActionFailed')));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (asBills) {
      await submitBillPayment();
      return;
    }
    const result = buildConfirmBody({ ...draft, categoryName: settlementCategory ?? draft.categoryName, amount: amountValue, description: draft.description.slice(0, DESCRIPTION_MAX) });
    if (!result.ok) {
      const labels = result.missing.map((field) => tx(MISSING_TEXT[field]));
      if (result.missing.includes('amount') && result.missing.length === 1) setProblem(tx('captureFormAmountInvalid'));
      else setProblem(`${tx('captureFormMissing')}: ${labels.join(', ')}.`);
      return;
    }
    const parts = withInstallments(result.body, { count: installmentCount, accountType, installmentAmount: partValue });
    if (!parts.ok) {
      setProblem(parts.reason === 'tooSmall' ? ax('appCcmTooSmall') : ax('appCcmPartZero'));
      // the error is about a field behind "Mais opções": open it at once and take the focus there
      flushSync(() => setMoreOpen(true));
      document.getElementById(parts.reason === 'tooSmall' ? 'capture-installments' : 'capture-installment-amount')?.focus();
      return;
    }
    setProblem(null);
    const extras = confirmExtras({ settlement: isSettlement, split, person: splitPerson, type: result.body.type, installments: installmentCount });
    try {
      await confirm.mutateAsync({ id: item.id, householdId, body: withRefundOrigin({ ...parts.body, ...extras }, { refund: reading.refund, originId: refundOfId }) });
      if ((extras.shares || extras.settlement) && splitPerson) writeLastSplitPerson(splitPerson.id);
      await rememberIfAsked();
      success(tx('captureConfirmedToast'));
      onDone();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 409) {
        showError(captureFailureText(error, tx('captureChangedElsewhere')));
        onDone();
        return;
      }
      // the split's refusals (PERSON_IS_SELF, SPLIT_*: ticket 07) and every other code by its text
      setProblem(shareFailureMessage(error, tx('captureActionFailed')));
    }
  };

  const noAccounts = accountOptions.length === 0;
  const warning = warningText(reading.warning);
  // P50 04: the bank has another value than the notification: the form has the bank's, the note says both
  const merge = bankMergeOf(item);
  const bankValue = reading.warning === 'BANK_VALUE_DIFFERS' && merge?.differs && merge.notificationAmount !== null ? merge : null;
  // What the reader understood that the form has no field for: the merchant and the card ending.
  const readNote = [reading.merchant, reading.cardLast4 ? ax('appCcdCardEnding', { last4: reading.cardLast4 }) : null].filter(Boolean).join(' · ');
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
          {captureOrigin(item.package, item.parsed)} · {tx('captureFormIntro')}
        </p>
        {readNote && (
          <p className="text-sm font-light text-gray-800 dark:text-gray-200 break-words">
            <span className={MUTED_CLS}>{ax('appCcmRead')}</span>{readNote}
          </p>
        )}
        <CaptureMapLink location={item.location} />
        {warning && (
          <p role="note" className="rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-2 text-xs font-light text-amber-800 dark:text-amber-200">
            {bankValue
              ? ax('appCcmWarnBankValue', { warning, notif: formatCurrency(bankValue.notificationAmount!), bank: formatCurrency(bankValue.bankAmount) })
              : ax('appCcmWarnTransfer', { warning })}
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

        {!asBills && refundNow && refundOptions.length > 0 && (
          <div>
            <label htmlFor="capture-refund-of" className={LABEL_CLS}>{ax('appCcmRefundOf')}</label>
            <select
              id="capture-refund-of"
              value={refundOfId ?? ''}
              disabled={saving}
              onChange={(e) => setRefundOfId(e.target.value || null)}
              className={`${INPUT_CLS} ${TOUCH}`}
            >
              {refundOptions.map((option) => (
                <option key={option.transactionId} value={option.transactionId}>{refundOptionText(option)}</option>
              ))}
              <option value="">{ax('appCcmRefundNone')}</option>
            </select>
          </div>
        )}

        {!asBills && <div>
          <label htmlFor="capture-amount" className={LABEL_CLS}>{tx('captureFormAmount')}</label>
          <MoneyInput
            id="capture-amount"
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
          <span className={LABEL_CLS}>{asBills ? ax('appCcmPaySource') : tx('captureFormAccount')}</span>
          <SelectCombobox
            value={draft.accountId}
            onValueChange={(value) => set('accountId', value)}
            options={accountOptions}
            placeholder={tx('captureFormAccount')}
            disabled={saving || noAccounts}
          />
          {noAccounts && <p className={`mt-1 ${ERROR_CLS}`}>{tx('captureFormNoAccounts')}</p>}
        </div>

        {toRemember && (
          <label className="flex items-center gap-2 text-sm font-light text-gray-900 dark:text-white">
            <input
              type="checkbox"
              checked={remember}
              disabled={saving}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 dark:border-gray-600"
              data-testid="capture-remember-card"
            />
            {ax('appCcmRememberCard', { last4: toRemember.cardLast4 })}
          </label>
        )}

        {matches.length > 0 && (
          <div role="status" data-testid="capture-possible-match" className="space-y-2 rounded-md bg-amber-50 dark:bg-amber-900/30 px-3 py-2">
            {matches.map((match) => {
              const title = matchTitle(match);
              const date = dayMonth(match.date);
              const loses = loseText(match);
              return (
                <div key={match.id} className="space-y-2">
                  <p className="text-sm font-light text-amber-900 dark:text-amber-100 break-words">
                    {title ? ax('appCcmMatchLike', { title, date }) : ax('appCcmMatchLikeNoTitle', { date })}
                  </p>
                  {loses && <p data-testid="capture-link-loses" className="text-xs font-light text-amber-800 dark:text-amber-200">{loses}</p>}
                  <button type="button" disabled={saving} onClick={() => void linkTo(match)} className={`${BTN_PRIMARY} ${TOUCH} w-full`}>
                    {linkCapture.isPending && linkCapture.variables?.transactionId === match.id ? ax('appCcmMatchLinking') : ax('appCcmMatchSame')}
                  </button>
                </div>
              );
            })}
            <p className="text-xs font-light text-amber-800 dark:text-amber-200">{ax('appCcmMatchHelp')}</p>
            <button type="button" disabled={saving} onClick={() => setDismissedKey(matchSearchKey(matchQuery))} className={`${BTN_SECONDARY} ${TOUCH} w-full`}>
              {ax('appCcmMatchOther')}
            </button>
          </div>
        )}

        {!asBills && !settling && <div>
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

        {/* P47 #19: the essentials in sight; installments, settlement and split behind the more options. The fields stay
            mounted (hidden), so the confirm sends the same body. */}
        {!asBills && moreHasFields && (
          <>
            <button
              type="button"
              data-testid="capture-more-toggle"
              aria-expanded={moreOpen}
              aria-controls="capture-more-options"
              onClick={() => setMoreOpen((v) => !v)}
              className={`${TOUCH} flex w-full items-center justify-between gap-2 border-t border-gray-100 pt-2 text-left text-sm font-medium text-primary-600 dark:border-gray-800 dark:text-primary-400`}
            >
              {t.moreOptions}
              <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div id="capture-more-options" data-testid="capture-more" hidden={!moreOpen} className="space-y-4">
        {canSplit && !asBills && (
          <div className="space-y-2">
            <div>
              <label htmlFor="capture-installments" className={LABEL_CLS}>{ax('appCcmInstallIn')}</label>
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
                <label htmlFor="capture-installment-amount" className={LABEL_CLS}>{ax('appCcmPartAmount')}</label>
                <MoneyInput
                  id="capture-installment-amount"
                  autoComplete="off"
                  placeholder={ax('appCcmAuto')}
                  disabled={saving}
                  value={partCurrency.value}
                  onChange={partCurrency.onChange}
                  className={`${INPUT_CLS} ${TOUCH} text-right`}
                />
              </div>
            )}
            {hint && <p id="capture-installments-hint" className={`text-xs font-light ${MUTED_CLS}`}>{ax('appCcmHintTail', { hint })}</p>}
            {firstInvoice && <p className={`text-xs font-light ${MUTED_CLS}`}>{firstInvoice}</p>}
            {bankInvoice && (
              <p className="flex items-start gap-1.5 rounded-md bg-amber-50 dark:bg-amber-900/30 px-2 py-1.5 text-xs font-light text-amber-800 dark:text-amber-200" role="status">
                {bankInvoice}
              </p>
            )}
          </div>
        )}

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
              {draft.type === 'INCOME' ? ax('appCcmSettleIn') : ax('appCcmSettleOut')}
            </label>
            {isSettlement && (
              <div>
                <label htmlFor="capture-settlement-person" className={LABEL_CLS}>{ax('appCcmSettleWith')}</label>
                <select
                  id="capture-settlement-person"
                  value={splitPerson?.id ?? ''}
                  disabled={saving}
                  onChange={(e) => setChosen(people.find((p) => p.id === e.target.value) ?? null)}
                  className={`${INPUT_CLS} ${TOUCH}`}
                >
                  {!splitPerson && <option value="">{ax('appCcmSelectPerson')}</option>}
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

            </div>
          </>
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
