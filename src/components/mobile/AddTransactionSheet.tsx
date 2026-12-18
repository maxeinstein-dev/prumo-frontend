import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { X } from 'lucide-react';
import DiscardConfirm from '../DiscardConfirm';
import LaunchSummary from './LaunchSummary';
import { useAppTx } from '../../utils/appTexts';
import { appLocale } from '../../utils/locale';
import { useI18n } from '../../context/I18nContext';
import { useBackLayer } from '../../hooks/useBackLayer';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useCurrency } from '../../context/CurrencyContext';
import { useToastContext } from '../../context/ToastContext';
import { useTransactions } from '../../context/TransactionsContext';
import { createdNotice } from '../../utils/recurrenceOccurrence';
import { useDefaultHousehold } from '../../hooks/useDefaultHousehold';
import { useFormAccounts } from '../../hooks/useFormAccounts';
import { useAuthUser } from '../../hooks/api/useAuth';
import { useCategories } from '../../hooks/api/useCategories';
import { createSchemas } from '../../schemas';
import { CategoryType, getCategoriesByType, getCategoryDisplayName, TransactionType } from '../../lib/enums';
import { accountOptionLabel } from '../../utils/accountOptionLabel';
import {
  amountDigitsToCents,
  dateChipDate,
  formatAmountInput,
  orderByRecent,
  readRecent,
  recentStorageKey,
  rememberRecent,
  sheetHasData,
  suggestedAccountId,
  sheetAccounts,
  sheetCreateError,
  accountsNotReadyError,
  accountsRowMessage,
  accountsRowState,
  fullFormLabel,
  situationLabels,
  situationPaid,
  summaryInvoiceLine,
  summaryKind,
  toFullFormPrefill,
  toTransactionInput,
  toTransferPrefill,
  writeRecent,
  type AddSheetState,
} from '../../utils/addSheet';
import { simpleTransactionError } from '../../utils/simpleTransactionRules';
import { DatePicker } from '../DatePicker';
import CategoryCombobox from '../CategoryCombobox';
import type { TransactionModalPrefill } from '../TransactionModal';
import { QuickSplitPills } from '../people/QuickSplitPills';
import { PayerPills } from '../people/PayerPills';
import { payerRowVisible, payerSummaryText } from '../../utils/payerExpense';
import { RefundField } from '../transactions/RefundField';
import { categoryListType } from '../../utils/refund';
import { usePeople, usePutTransactionShares, type Person } from '../../hooks/api/usePeople';
import { splitAfterLaunchMessage } from '../../utils/people';
import { statementText, type StatementTextKey } from '../../utils/statementTexts';
import { getErrorMessage } from '../../utils/apiError';
import { quickSplitBody, quickSplitPerson, quickSplitPrefill, readLastSplitPerson, writeLastSplitPerson, type QuickSplit } from '../../utils/defaultSplit';

/** How many category pills show before "Outra…". */
const CATEGORY_PILLS = 6;

interface AddTransactionSheetProps {
  onClose: () => void;
  /** Opens the full form (installments, recurrence, reference month, split, transfer) with these values. */
  onOpenFullForm: (prefill: TransactionModalPrefill) => void;
}

const pillClass = (selected: boolean) =>
  `min-h-[44px] flex-none rounded-[22px] border px-3.5 text-[14px] font-medium whitespace-nowrap ${
    selected ? 'border-rc-ink bg-rc-ink text-rc-bg' : 'border-rc-line bg-rc-card text-rc-ink2'
  }`;

const SUMMARY_KIND_KEY = { Despesa: 'appSumExpense', Receita: 'appSumIncome', Estorno: 'appSumRefund' } as const;

const AddTransactionSheet = ({ onClose, onOpenFullForm }: AddTransactionSheetProps) => {
  const { t } = useI18n();
  const { getCurrencyInfo } = useCurrency();
  const { success, successWithAction, error: showError } = useToastContext();
  const { addTransaction, addTransactionLinked, unlinkRecurrence } = useTransactions();
  const { householdId } = useDefaultHousehold();
  const { accounts, accountsLoading } = useFormAccounts();
  const { data: authUser } = useAuthUser();
  const currency = getCurrencyInfo();
  const [openedAt] = useState(() => new Date());
  const dict = t as unknown as Record<string, string>;
  const st = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);
  const schema = createSchemas(t).transactionSchema;

  const [state, setState] = useState<AddSheetState>({
    type: 'EXPENSE',
    amountCents: 0,
    description: '',
    category: '',
    accountId: '',
    date: openedAt,
    paidChoice: null,
  });
  const [amountText, setAmountText] = useState(() => formatAmountInput(0, currency.decimalPlaces, appLocale()));
  const [dateChip, setDateChip] = useState<'today' | 'yesterday' | 'other'>('today');
  const [showOtherCategory, setShowOtherCategory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isRefund, setIsRefund] = useState(false); // an income that cancels an expense (income only)
  // P19: one-tap split with the last person used
  const { data: people = [] } = usePeople(householdId ?? undefined);
  const putShares = usePutTransactionShares();
  const [split, setSplit] = useState<QuickSplit>('mine');
  const [chosen, setChosen] = useState<Person | null>(null);
  const splitPerson = chosen ?? quickSplitPerson(people, readLastSplitPerson());
  // P44: who paid. A person chosen takes the account, the situation and the split away (the server keeps the debt).
  const payerId = state.type === 'EXPENSE' && payerRowVisible('EXPENSE', people) ? state.paidByPersonId ?? null : null;
  const payerPerson = payerId ? people.find((p) => p.id === payerId) ?? null : null;
  const amountRef = useRef<HTMLInputElement>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);
  // The check before sending: set by "Lançar" once the sheet is valid, answered by "Confirmar" or "Voltar".
  const [reviewing, setReviewing] = useState<{ payload: Parameters<typeof addTransaction>[0] } | null>(null);
  const submitting = useRef(false); // a double tap on "Confirmar" must launch once
  // An account the user tapped is theirs: a change of type keeps it when it still fits.
  const accountPicked = useRef(false);

  // A refund keeps the category of the purchase: it lists the expense categories (utils/refund.ts)
  const apiType = categoryListType({ isRefund, type: state.type, isCreditCardContext: false }) === 'INCOME' ? CategoryType.INCOME : CategoryType.EXPENSE;
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  const categoryKey = recentStorageKey(householdId ?? '', apiType === CategoryType.INCOME ? 'INCOME' : 'EXPENSE', 'category');
  const accountKey = recentStorageKey(householdId ?? '', state.type, 'account');

  const { data: customCategories = [] } = useCategories({ householdId: householdId ?? undefined, type: apiType });
  const customInfo = customCategories.map((c) => ({ id: c.id, name: c.name }));
  const categoryName = (value: string) => getCategoryDisplayName(value, dict, customInfo);

  const defaultCategories = getCategoriesByType(apiType) as string[];
  const orderedCategories = orderByRecent(defaultCategories, readRecent(storage, categoryKey));
  const visibleCategories = orderedCategories.slice(0, CATEGORY_PILLS);
  if (state.category && !visibleCategories.includes(state.category)) visibleCategories.push(state.category);

  const labels = {
    creditCard: dict.creditCard,
    cash: dict.cash,
    myPersonalAccount: dict.myPersonalAccount,
    otherMemberPersonalAccount: dict.otherMemberPersonalAccount,
  };
  const offeredAccounts = sheetAccounts(accounts);
  // The pills keep the order of the list; the history only decides which one is suggested (per type).
  const orderedAccounts = offeredAccounts;
  // A refund reads the expense history (it gives an expense back) and may suggest a card.
  const suggestFor = (type: 'EXPENSE' | 'INCOME', refund = false) =>
    suggestedAccountId(offeredAccounts, type, readRecent(storage, recentStorageKey(householdId ?? '', refund ? 'EXPENSE' : type, 'account')), refund);

  // The suggested account is picked when the sheet has none (accounts load after the sheet opens).
  useEffect(() => {
    if (!state.accountId && orderedAccounts.length > 0) {
      setState((prev) => ({ ...prev, accountId: suggestFor(prev.type) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderedAccounts.length]);

  // The history is kept per household: when the household arrives after the accounts, the suggestion is read again
  // (unless the user already picked an account by hand).
  useEffect(() => {
    if (!householdId || accountPicked.current || orderedAccounts.length === 0) return;
    setState((prev) => ({ ...prev, accountId: suggestFor(prev.type) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId]);

  // Closing with something typed asks first (X, backdrop, Esc, Android back); an empty sheet closes at once.
  // Returns false when it only asked: the Android back layer then stays armed for the next back (useBackLayer).
  const requestClose = (): void | false => {
    if (confirmingClose) return false;
    if (sheetHasData(state)) {
      setConfirmingClose(true);
      return false;
    }
    onClose();
    return undefined;
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  const reviewingRef = useRef(false);
  reviewingRef.current = reviewing !== null;
  useBackLayer(true, () => requestCloseRef.current());
  // Focus back to the "+" when it closes, Tab kept inside (P47 #23); the amount keeps its own focus when it opens
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef);

  // Esc closes the sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // With the check open, Esc answers the check (it listens too), not the sheet below; an Esc a picker inside
      // already answered (defaultPrevented) closes only the picker.
      if (e.key === 'Escape' && !e.defaultPrevented && !reviewingRef.current) requestCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currencySymbol = new Intl.NumberFormat(appLocale(), { style: 'currency', currency: currency.code })
    .formatToParts(0)
    .find((part) => part.type === 'currency')?.value ?? currency.symbol;

  // Digits enter from the right; the caret stays at the end whatever the touch does (the prototype's rule).
  // Moved at once and again after the browser's own caret placement (focus and touch set it after the event).
  const moveCaretToEnd = (el: HTMLInputElement) => {
    try {
      el.setSelectionRange(el.value.length, el.value.length);
    } catch {
      // Some engines refuse a selection on this input; the digits still enter from the right.
    }
  };
  const keepCaretAtEnd = (el: HTMLInputElement) => {
    moveCaretToEnd(el);
    setTimeout(() => moveCaretToEnd(el), 0);
  };
  // After every change of the amount the caret goes to the end before the next key.
  useLayoutEffect(() => {
    const el = amountRef.current;
    if (el && document.activeElement === el) moveCaretToEnd(el);
  }, [amountText]);

  const onAmountChange = (e: ChangeEvent<HTMLInputElement>) => {
    const cents = amountDigitsToCents(e.target.value);
    setAmountText(formatAmountInput(cents, currency.decimalPlaces, appLocale()));
    setState((prev) => ({ ...prev, amountCents: cents }));
    setError(null);
    keepCaretAtEnd(e.target);
  };

  const pickType = (type: 'EXPENSE' | 'INCOME') => {
    if (type === state.type) return;
    setState((prev) => {
      const current = offeredAccounts.find((a) => a.id === prev.accountId);
      const keep = accountPicked.current && current && (type === 'EXPENSE' || current.type !== 'CREDIT');
      return { ...prev, type, category: '', paidByPersonId: null, accountId: keep ? prev.accountId : suggestFor(type) };
    });
    setIsRefund(false);
    setShowOtherCategory(false);
  };

  const pickDate = (chip: 'today' | 'yesterday') => {
    setDateChip(chip);
    setState((prev) => ({ ...prev, date: dateChipDate(chip, new Date()) }));
  };

  const remember = (categoryValue: string, accountId: string) => {
    writeRecent(storage, categoryKey, rememberRecent(readRecent(storage, categoryKey), categoryValue));
    if (accountId) writeRecent(storage, accountKey, rememberRecent(readRecent(storage, accountKey), accountId));
  };

  const review = async () => {
    const amountError = sheetCreateError(state);
    if (amountError) {
      setError(amountError);
      amountRef.current?.focus();
      return;
    }
    const notReady = payerId ? null : accountsNotReadyError(rowState, state.accountId);
    if (notReady) {
      setError(notReady);
      return;
    }
    const now = new Date();
    const input = toTransactionInput({ ...state, paidByPersonId: payerId }, now);
    const refusal = payerId ? null : simpleTransactionError(
      { type: input.type, amount: input.amount, paid: input.paid, accountId: input.accountId },
      accounts,
    );
    if (refusal === 'accountRequired') {
      setError(t.accountOrCardRequired);
      return;
    }
    if (refusal === 'insufficientBalance') {
      setError(t.insufficientAvailableBalance);
      return;
    }
    // The form schema asks for an account; a payer expense has none, so the check reads it with a stand-in that is dropped
    const parsed = schema.safeParse(payerId ? { ...input, accountId: payerId } : input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t.error);
      return;
    }
    const { installments: _installments, fromAccountId: _from, toAccountId: _to, ...data } = parsed.data;
    // Valid: the user reads what is about to be launched before it is sent (see confirmLaunch).
    setError(null);
    setReviewing({
      payload: {
        ...data,
        ...(payerId && { accountId: '', paidByPersonId: payerId }), // the stand-in account of the check is dropped
        category: data.category || undefined,
        competenceMonth: null,
        ...(state.type === 'INCOME' && isRefund && { isRefund: true }),
      } as Parameters<typeof addTransaction>[0],
    });
  };

  // "Confirmar" on the check: sends once (a second tap while the first is in flight does nothing).
  const confirmLaunch = async () => {
    if (!reviewing || submitting.current) return;
    submitting.current = true;
    const shares = payerId ? null : quickSplitBody(split, splitPerson, state.type);
    setSaving(true);
    try {
      const { id: createdId, linked } = await addTransactionLinked(reviewing.payload);
      remember(state.category, payerId ? '' : state.accountId);
      if (shares && splitPerson) {
        // The transaction exists: a failed split is told apart, so the user divides it from the statement instead
        try {
          if (!createdId) throw new Error('no id');
          await putShares.mutateAsync({ transactionId: createdId, input: { direction: 'THEY_OWE_ME', ...shares } });
          writeLastSplitPerson(splitPerson.id);
        } catch (splitError) {
          showError(splitAfterLaunchMessage(splitError, {
            withReason: (message) => st('statementAddPostedWithMessage', { message }),
            failed: st('statementAddPostedSplitFailed'),
          }));
          onClose();
          return;
        }
      }
      // P34 L3: an entry the server took as the occurrence of a recurrence says so, and can be let go
      const notice = createdNotice(t.transactionCreated, linked);
      if (notice.undo && createdId && linked) {
        successWithAction(notice.message, {
          label: notice.undo.label,
          onClick: () => void unlinkRecurrence(linked.id, createdId).catch((err: unknown) => showError(getErrorMessage(err, st('statementUnlinkFailed')))),
        });
      } else {
        success(notice.message);
      }
      onClose();
    } catch (err: unknown) {
      // The app's text of the code (P49 04); a code the app does not know yet: the sheet's sentence with the code
      showError(getErrorMessage(err, st('statementSaveFailed')));
      setReviewing(null);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const typeLabel = state.type === 'INCOME' ? st('statementAddReceivedIn') : st('statementAddPaidWith');
  const situation = situationLabels(state.type);
  const ax = useAppTx();
  const rowState = accountsRowState(accountsLoading, orderedAccounts.length);
  const situationNow = situationPaid(state.date, new Date(), state.paidChoice);

  return (
    // A sheet from below on the phone; from 768 px up a centered window (P47 #23)
    <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center md:p-6">
      <div className="absolute inset-0 bg-black/50" onClick={requestClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-sheet-title"
        tabIndex={-1}
        className="relative flex max-h-[92%] w-full flex-col overflow-hidden rounded-t-[26px] bg-rc-card pt-2 outline-none md:max-h-[90vh] md:max-w-lg md:rounded-[26px]"
      >
        <div className="mx-auto mb-1.5 h-1 w-10 flex-none rounded-full bg-rc-line md:hidden" aria-hidden="true" />
        <div className="flex flex-none items-center gap-2 px-4">
          <h2 id="add-sheet-title" className="flex-1 text-lg font-semibold">{st('statementAddTitle')}</h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label={st('statementClose')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-rc-ink2"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div data-sheet-body className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-2">
        <div role="group" aria-label={st('statementAddType')} className="mt-1 flex gap-1 rounded-[14px] bg-rc-card2 p-[3px]">
          {(['EXPENSE', 'INCOME'] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={state.type === type}
              onClick={() => pickType(type)}
              className={`min-h-[44px] flex-1 rounded-[11px] text-[13.5px] font-medium ${
                state.type === type ? 'bg-rc-card font-semibold text-rc-ink shadow-sm' : 'text-rc-ink2'
              }`}
            >
              {type === 'EXPENSE' ? st('statementAddExpense') : st('statementAddIncome')}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={false}
            onClick={() => onOpenFullForm(toTransferPrefill(state, new Date()))}
            className="min-h-[44px] flex-1 rounded-[11px] text-[13.5px] font-medium text-rc-ink2"
          >
            {st('statementAddTransfer')}
          </button>
        </div>

        {state.type === 'INCOME' && (
          <div className="mt-3">
            <RefundField
              checked={isRefund}
              onChange={(checked) => {
                setIsRefund(checked);
                // The categories on offer change (expense ones for a refund): the chosen one no longer fits. So does the
                // account suggestion (a refund may suggest the card), unless the user picked one by hand.
                setState((prev) => {
                  const current = offeredAccounts.find((a) => a.id === prev.accountId);
                  const keep = accountPicked.current && current && (checked || current.type !== 'CREDIT');
                  return { ...prev, category: '', accountId: keep ? prev.accountId : suggestFor('INCOME', checked) };
                });
                setShowOtherCategory(false);
              }}
            />
          </div>
        )}

        <label className="mt-4 flex items-baseline gap-2">
          <span className="text-2xl font-semibold text-rc-ink3">{currencySymbol}</span>
          <span className="sr-only">{st('statementAddAmount')}</span>
          {/* No box: the global input rules (attribute selectors) would paint one, so the field's look is set inline. */}
          <span className="flex min-w-0 flex-1 flex-col">
            <input
              ref={amountRef}
              autoFocus
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={amountText}
              onChange={onAmountChange}
              onFocus={(e) => keepCaretAtEnd(e.currentTarget)}
              onClick={(e) => keepCaretAtEnd(e.currentTarget)}
              onKeyUp={(e: ReactKeyboardEvent<HTMLInputElement>) => keepCaretAtEnd(e.currentTarget)}
              onSelect={(e) => keepCaretAtEnd(e.currentTarget)}
              className="peer h-14 w-full min-w-0 p-0 tabular-nums tracking-tight text-rc-ink"
              style={{
                background: 'transparent',
                border: 0,
                borderRadius: 0,
                boxShadow: 'none',
                outline: 'none',
                fontSize: 46,
                fontWeight: 700,
                letterSpacing: '-0.03em',
              }}
              aria-label={st('statementAddAmount')}
            />
            {/* The sign of focus: a thin line under the number, only for keyboard focus. */}
            <span aria-hidden="true" className="block h-0.5 rounded-full bg-transparent peer-focus-visible:bg-rc-accent" />
          </span>
        </label>

        {payerRowVisible(state.type, people) && (
          <div className="mt-2">
            <PayerPills
              people={people}
              value={payerId}
              onChange={(personId) => setState((prev) => ({ ...prev, paidByPersonId: personId }))}
              disabled={saving}
              labelClass="text-[13px] font-medium text-rc-ink3"
              groupClass="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]"
              pillClass={pillClass}
            />
          </div>
        )}

        <input
          type="text"
          value={state.description}
          onChange={(e) => setState((prev) => ({ ...prev, description: e.target.value }))}
          placeholder={st('statementAddDescriptionPlaceholder')}
          aria-label={st('statementAddDescription')}
          maxLength={500}
          className="mt-2 min-h-[44px] w-full rounded-xl border border-rc-line bg-rc-card px-3 text-[15px] text-rc-ink"
        />

        <div className="mt-4 text-[13px] font-medium text-rc-ink3">{st('statementAddCategory')}</div>
        <div role="group" aria-label={st('statementAddCategory')} className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          {visibleCategories.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={state.category === value}
              onClick={() => {
                setState((prev) => ({ ...prev, category: value }));
                setShowOtherCategory(false);
              }}
              className={pillClass(state.category === value)}
            >
              {categoryName(value)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={showOtherCategory}
            onClick={() => setShowOtherCategory((v) => !v)}
            className={pillClass(showOtherCategory)}
          >
            {st('statementAddOtherCategory')}
          </button>
        </div>
        {showOtherCategory && (
          <div className="mt-2">
            <CategoryCombobox
              value={state.category}
              onValueChange={(value: string) => setState((prev) => ({ ...prev, category: value }))}
              placeholder={st('statementAddChooseCategory')}
              type={apiType === CategoryType.INCOME ? TransactionType.INCOME : TransactionType.EXPENSE}
              householdId={householdId ?? undefined}
              allowCreate
            />
          </div>
        )}

        {!payerId && (
          <>
        <div className="mt-4 text-[13px] font-medium text-rc-ink3">{typeLabel}</div>
        {rowState === 'ready' ? (
  <div role="group" aria-label={typeLabel} className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
            {orderedAccounts.map((account) => (
              <button
                key={account.id}
                type="button"
                aria-pressed={state.accountId === account.id}
                onClick={() => {
                  accountPicked.current = true;
                  setState((prev) => ({ ...prev, accountId: account.id ?? '' }));
                }}
                className={pillClass(state.accountId === account.id)}
              >
                {accountOptionLabel(account, labels, authUser?.id)}
              </button>
            ))}
          </div>
        ) : (
          <p role="status" className="mt-1 min-h-[44px] text-[14px] text-rc-ink3">{accountsRowMessage(rowState)}</p>
        )}

          </>
        )}

        <div className="mt-4 text-[13px] font-medium text-rc-ink3">{st('statementAddDate')}</div>
        <div role="group" aria-label={st('statementAddDate')} className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          <button type="button" aria-pressed={dateChip === 'today'} onClick={() => pickDate('today')} className={pillClass(dateChip === 'today')}>{st('statementToday')}</button>
          <button type="button" aria-pressed={dateChip === 'yesterday'} onClick={() => pickDate('yesterday')} className={pillClass(dateChip === 'yesterday')}>{st('statementYesterday')}</button>
          <button type="button" aria-pressed={dateChip === 'other'} onClick={() => setDateChip('other')} className={pillClass(dateChip === 'other')}>{st('statementAddOtherDate')}</button>
        </div>
        {dateChip === 'other' && (
          <div className="mt-2">
            <DatePicker
              value={state.date}
              onChange={(date) => setState((prev) => ({ ...prev, date: date ?? new Date() }))}
              placeholder={st('statementAddDate')}
              useModal={true}
            />
          </div>
        )}

        {!payerId && (
          <>
        <div className="mt-4 text-[13px] font-medium text-rc-ink3">{st('statementAddSituation')}</div>
        <div role="group" aria-label={st('statementAddSituation')} className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          <button type="button" aria-pressed={situationNow} onClick={() => setState((prev) => ({ ...prev, paidChoice: true }))} className={pillClass(situationNow)}>{situation.paid}</button>
          <button type="button" aria-pressed={!situationNow} onClick={() => setState((prev) => ({ ...prev, paidChoice: false }))} className={pillClass(!situationNow)}>{situation.pending}</button>
        </div>

          </>
        )}

        {state.type === 'EXPENSE' && !payerId && (
          <div className="mt-4">
            <QuickSplitPills
              value={split}
              onChange={setSplit}
              person={splitPerson}
              people={people}
              onPersonChange={setChosen}
              disabled={saving}
              labelClass="text-[13px] font-medium text-rc-ink3"
              selectClass="min-h-[44px] w-full rounded-xl border border-rc-line bg-rc-card px-3 text-[14px] text-rc-ink"
              pillClass={pillClass}
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenFullForm(toFullFormPrefill({ ...state, paidByPersonId: payerId }, new Date(), payerId ? undefined : quickSplitPrefill(split, splitPerson, state.type)))}
          className="mt-3 flex min-h-[48px] w-full items-center justify-between text-left text-[14px] font-semibold text-rc-accentInk"
        >
          {fullFormLabel(accounts.find((account) => account.id === state.accountId)?.type, !!payerId)}
          <span aria-hidden="true">›</span>
        </button>

        </div>

        {/* The footer stays in view whatever the body holds (Receita, "Outra data", the keyboard). */}
        <div
          data-sheet-footer
          className="flex-none border-t border-rc-line bg-rc-card px-4 pt-3"
          style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
        >
          {error && (
            <p role="alert" className="mb-2 text-sm font-medium text-rc-red">{error}</p>
          )}
          <button
            type="button"
            onClick={review}
            disabled={saving}
            className="min-h-[52px] w-full rounded-2xl bg-rc-accent text-[16px] font-semibold text-rc-onAccent disabled:opacity-60"
          >
            {st('statementAddPost')}
          </button>
        </div>
      </div>
      {reviewing && (
        <LaunchSummary
          kind={ax(SUMMARY_KIND_KEY[summaryKind(state.type, isRefund)])}
          amountText={new Intl.NumberFormat(appLocale(), { style: 'currency', currency: currency.code }).format(state.amountCents / 100)}
          accountLabel={(() => {
            const account = accounts.find((a) => a.id === state.accountId);
            return account && !payerId ? accountOptionLabel(account, labels, authUser?.id) : '';
          })()}
          payerLine={payerPerson ? payerSummaryText(payerPerson.name) : null}
          categoryLabel={state.category ? categoryName(state.category) : ax('appSumNoCategory')}
          dateLabel={state.date.toLocaleDateString(appLocale())}
          situationLabel={situationNow ? situation.paid : situation.pending}
          invoiceLine={payerId ? null : summaryInvoiceLine(accounts.find((a) => a.id === state.accountId), state.date)}
          saving={saving}
          onConfirm={confirmLaunch}
          onBack={() => setReviewing(null)}
        />
      )}
      {confirmingClose && <DiscardConfirm onKeep={() => setConfirmingClose(false)} onDiscard={onClose} />}
    </div>
  );
};

export default AddTransactionSheet;
