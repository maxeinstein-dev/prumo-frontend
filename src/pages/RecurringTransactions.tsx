import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransactions } from '../context/TransactionsContext';
import { useToastContext } from '../context/ToastContext';
import { useCommandMenu } from '../context/CommandMenuContext';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useAsyncOperation } from '../hooks/useAsyncOperation';
import { useCurrencyMask } from '../hooks/useCurrencyMask';
import { formatCurrency, formatDate, formatDateForAPI } from '../utils/format';
import { parseCurrencyValue } from '../utils/currency';
import { Plus, Info, X, Repeat } from 'lucide-react';
import DetectRecurringDialog from '../components/DetectRecurringDialog';
import { canWritePeople, shareFailureMessage } from '../utils/people';
import ConfirmModal from '../components/ConfirmModal';
import DiscardConfirm from '../components/DiscardConfirm';
import { useBackLayer } from '../hooks/useBackLayer';
import { scrollToFirstError } from '../utils/scrollToError';
import { RecurringTransactionsActionsMenu } from '../components/RecurringTransactionsActionsMenu';
import { RecurringTransaction } from '../types';
import { createSchemas, RecurringTransactionFormData } from '../schemas';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import CategoryCombobox from '../components/CategoryCombobox';
import SelectCombobox from '../components/SelectCombobox';
import { PageHeader } from '../components/PageHeader';
import { PageButton } from '../components/PageButton';
import { RecurringTransactionsSkeleton } from '../components/PageSkeletons';
import { CategoryType, getCategoriesByType, getCategoryNameFromDisplay, AccountType, TransactionType, CategoryName, RecurrenceFrequency } from '../lib/enums';
import { useUndoSkip } from '../hooks/api/useRecurringTransactions';
import { DatePicker } from '../components/DatePicker';
import { ReferenceOffsetField, RecurringAliasesField, DueToConfirmPanel } from '../components/transactions';
import { DefaultSplitField } from '../components/transactions/DefaultSplitField';
import { PayerPills } from '../components/people/PayerPills';
import { payerRowVisible, recurringPayerLabel } from '../utils/payerExpense';
import { peopleTx } from '../utils/peopleTexts';
import { usePeople } from '../hooks/api/usePeople';
import { defaultSharesToSend, defaultSplitSummary, draftFromDefaultShares, type DefaultSplitDraft } from '../utils/defaultSplit';
import { EarlyDiscountField } from '../components/transactions/EarlyDiscountField';
import { discountFields, draftFromRecurrence as discountDraftFrom, emptyDraft as emptyDiscountDraft, validateDraft as validateDiscount, type EarlyDiscountDraft } from '../utils/earlyDiscount';
import { earlyDiscountText } from '../utils/earlyDiscountTexts';
import { ForecastStrategyField } from '../components/transactions/ForecastStrategyField';
import { useConfirmReceipt } from '../hooks/useConfirmReceipt';
import { benefitOffsetWarning, offsetToSend, recurrenceChip } from '../utils/referenceMonth';
import { useAppTx } from '../utils/appTexts';
import { importText } from '../utils/importTexts';
import { FREQUENCY_OPTION_VALUES, frequencyFormValue, latestUndoableSkip, occurrenceActions, skippedHistoryText } from '../utils/recurrenceOccurrence';
import OccurrenceActionDialog, { type OccurrenceTarget } from '../components/recurring/OccurrenceActionDialog';
import { FOLLOW_LAST_BADGE, FOLLOW_LAST_HELP, FOLLOW_LAST_LABEL } from '../utils/recurringFollow';
import {
  STRATEGY_LABEL, amountLabelFor, draftFromRecurrence, emptyForecastDraft, forecastDetailOf, forecastPayload, nextForecastText, nextReferenceMonth,
  referenceAmountForPerDay, validateForecast,
} from '../utils/forecastStrategy';
import type { ForecastDraft } from '../utils/forecastStrategy';
import { recurringFailureText } from '../utils/recurringFailure';

const RecurringTransactions = () => {
  const { householdId, household } = useDefaultHousehold();
  const { data: people } = usePeople(householdId ?? undefined, true);
  // Creating recurrences needs EDITOR or more; a viewer only reads.
  const canWrite = canWritePeople(household);
  const [isDetectOpen, setIsDetectOpen] = useState<boolean>(false);
  const { 
    recurringTransactions, 
    accounts,
    addRecurringTransaction, 
    updateRecurringTransaction, 
    deleteRecurringTransaction,
    loading 
  } = useTransactions();
  const { baseCurrency } = useCurrency();
  const { t } = useI18n();
  const tx = useAppTx();
  const { success, error: showError } = useToastContext();
  const { recurringTransactionSchema } = createSchemas(t);
  const frequencyLabels = { DAILY: t.daily, WEEKLY: t.weekly, BIWEEKLY: t.biweekly, MONTHLY: t.monthly, YEARLY: t.yearly };
  const { registerHandler, unregisterHandler } = useCommandMenu();
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingRecurring, setEditingRecurring] = useState<RecurringTransaction | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ isOpen: boolean; recurringId: string | null }>({
    isOpen: false,
    recurringId: null,
  });
  const [togglingRecurringId, setTogglingRecurringId] = useState<string | null>(null);
  // P47 #11: the recurrences opened with a tap (their type, category, frequency and the rest)
  const [openRecurring, setOpenRecurring] = useState<Set<string>>(() => new Set());
  const toggleRecurring = (id: string) => setOpenRecurring((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const frequencyLabel = (frequency: string): string =>
    frequency === 'daily' ? t.daily : frequency === 'weekly' ? t.weekly : frequency === 'biweekly' ? t.biweekly : frequency === 'monthly' ? t.monthly : t.yearly;
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  // P34 L3: "Já paguei" / "Pular este mês" on the next occurrence of a recurrence
  const [occurrence, setOccurrence] = useState<OccurrenceTarget | null>(null);
  const undoSkip = useUndoSkip();
  const dayOf = (date: Date) => formatDateForAPI(date);
  const openOccurrence = (kind: 'paid' | 'skip', recurring: RecurringTransaction) => {
    if (!recurring.id) return;
    setOccurrence({
      kind,
      recurringId: recurring.id,
      description: recurring.description,
      dueDate: dayOf(recurring.nextDueDate),
      frequency: recurring.frequency,
      anchorDay: recurring.startDate ? Number(dayOf(recurring.startDate).slice(8, 10)) : undefined,
      plannedAmount: forecastOf(recurring)?.amount ?? recurring.amount,
    });
  };
  const canActOnNext = (recurring: RecurringTransaction) =>
    !!recurring.id && occurrenceActions({ isActive: recurring.isActive, nextRunAt: dayOf(recurring.nextDueDate), endDate: recurring.endDate ? dayOf(recurring.endDate) : null }, dayOf(recurring.nextDueDate)).canSkip;
  const [confirmingClose, setConfirmingClose] = useState(false);
  const requestCloseModalRef = useRef<() => void | false>(() => {});
  const formRef = useRef<HTMLFormElement>(null);
  const currencyMask = useCurrencyMask();
  const confirmReceipt = useConfirmReceipt();
  const [competenceOffset, setCompetenceOffset] = useState<number | null>(null);
  const [aliases, setAliases] = useState<string[]>([]);
  const [splitDraft, setSplitDraft] = useState<DefaultSplitDraft>(draftFromDefaultShares(undefined));
  // P44: the default payer of the occurrences (null = the account pays); the baixa asks who really paid each month
  const [payerId, setPayerId] = useState<string | null>(null);
  const [discountDraft, setDiscountDraft] = useState<EarlyDiscountDraft>(emptyDiscountDraft());
  const [forecastDraft, setForecastDraft] = useState<ForecastDraft>(emptyForecastDraft());

  // Verificar se o usuário já viu o modal de ajuda
  useEffect(() => {
    const hasSeenHelp = localStorage.getItem('recurringTransactionsHelpSeen');
    if (!hasSeenHelp) {
      setIsHelpModalOpen(true);
    }
  }, []);

  const handleCloseHelpModal = () => {
    setIsHelpModalOpen(false);
    localStorage.setItem('recurringTransactionsHelpSeen', 'true');
  };

  useEffect(() => {
    registerHandler('newRecurring', () => {
      setEditingRecurring(null);
      setIsModalOpen(true);
    });
    return () => {
      unregisterHandler('newRecurring');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handler para fechar modais com ESC
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isModalOpen) {
          requestCloseModalRef.current();
        }
        if (isHelpModalOpen) {
          handleCloseHelpModal();
        }
      }
    };
    if (isModalOpen || isHelpModalOpen) {
      window.addEventListener('keydown', handleEscape);
      return () => window.removeEventListener('keydown', handleEscape);
    }
  }, [isModalOpen, isHelpModalOpen]);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting, submitCount, isDirty },
    reset,
    watch,
    setValue,
  } = useForm<RecurringTransactionFormData>({
    resolver: zodResolver(recurringTransactionSchema),
    defaultValues: {
      description: '',
      amount: 0,
      type: TransactionType.EXPENSE,
      category: '',
      frequency: RecurrenceFrequency.MONTHLY,
      startDate: new Date(),
      endDate: undefined,
      nextDueDate: new Date(),
      accountId: '',
      isActive: true,
      followLastAmount: false,
    },
  });

  const closeModal = () => {
    setConfirmingClose(false);
    setIsModalOpen(false);
    setEditingRecurring(null);
  };
  // Closing with typed data asks first (X, backdrop, Esc); a form nobody touched closes at once.
  // Returns false when it only asked: the Android back layer then stays armed for the next back (useBackLayer).
  requestCloseModalRef.current = (): void | false => {
    if (confirmingClose) return false;
    if (isDirty || payerId !== (editingRecurring?.paidByPersonId ?? null)) {
      setConfirmingClose(true);
      return false;
    }
    closeModal();
    return undefined;
  };
  // Mobile only (below 768 px): the Android back button asks about the typed data, or closes, before it leaves the screen.
  useBackLayer(isModalOpen, () => requestCloseModalRef.current());

  // The form is filled when it opens: a stored recurrence for editing, empty for a new one (it used to keep the last one).
  useEffect(() => {
    if (!isModalOpen) return;
    if (editingRecurring) {
      reset({
        description: editingRecurring.description,
        amount: editingRecurring.amount || 0,
        type: editingRecurring.type,
        category: editingRecurring.categoryName ?? editingRecurring.category,
        frequency: frequencyFormValue(editingRecurring.frequency) as RecurrenceFrequency,
        startDate: editingRecurring.startDate instanceof Date ? editingRecurring.startDate : new Date(editingRecurring.startDate),
        endDate: editingRecurring.endDate ? (editingRecurring.endDate instanceof Date ? editingRecurring.endDate : new Date(editingRecurring.endDate)) : undefined,
        nextDueDate: editingRecurring.nextDueDate instanceof Date ? editingRecurring.nextDueDate : new Date(editingRecurring.nextDueDate),
        accountId: editingRecurring.accountId || '',
        isActive: editingRecurring.isActive,
        followLastAmount: editingRecurring.followLastAmount === true,
      });
      setCompetenceOffset(editingRecurring.competenceOffsetMonths ?? null);
      setAliases(editingRecurring.aliases ?? []);
      setSplitDraft(draftFromDefaultShares(editingRecurring.defaultShares));
      setPayerId(editingRecurring.paidByPersonId ?? null);
      setDiscountDraft(discountDraftFrom(editingRecurring));
      setForecastDraft(draftFromRecurrence(editingRecurring));
      currencyMask.setValue(editingRecurring.amount || 0);
      setValue('amount', editingRecurring.amount || 0);
    } else {
      reset({
        description: '',
        amount: 0,
        type: TransactionType.EXPENSE,
        category: '',
        frequency: RecurrenceFrequency.MONTHLY,
        startDate: new Date(),
        endDate: undefined,
        nextDueDate: new Date(),
        accountId: '',
        isActive: true,
        followLastAmount: false,
      });
      setCompetenceOffset(null);
      setAliases([]);
      setSplitDraft(draftFromDefaultShares(undefined));
      setPayerId(null);
      setDiscountDraft(emptyDiscountDraft());
      setForecastDraft(emptyForecastDraft());
      currencyMask.setValue('');
      setValue('amount', 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingRecurring?.id, isModalOpen, reset, setValue]);

  // Per business day: the amount stored with the recurrence is only a reference (the server needs one); it follows the
  // forecast of the next month so the list and the old screens show something sensible. The forecast itself comes from the rate.
  const kind = watch('type') === TransactionType.INCOME ? 'INCOME' : 'EXPENSE';
  const nextRefMonth = nextReferenceMonth(watch('nextDueDate') || new Date(), competenceOffset);
  const perDayAmount = forecastDraft.strategy === 'PER_BUSINESS_DAY' ? referenceAmountForPerDay(forecastDraft, nextRefMonth) : null;
  useEffect(() => {
    if (perDayAmount === null) return;
    setValue('amount', perDayAmount, { shouldValidate: perDayAmount > 0 });
    currencyMask.setValue(perDayAmount || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perDayAmount]);

  // Limpar categoria quando o tipo mudar para evitar incompatibilidade
  const currentType = watch('type');
  useEffect(() => {
    if (isModalOpen && currentType) {
      const currentCategory = watch('category');
      if (currentCategory) {
        // Verificar se a categoria atual é compatível com o tipo
        const categoryType = currentType === TransactionType.INCOME ? CategoryType.INCOME : CategoryType.EXPENSE;
        const categoryName = getCategoryNameFromDisplay(currentCategory, t as unknown as Record<string, string>);
        if (categoryName) {
          const validCategories = getCategoriesByType(categoryType);
          if (!validCategories.includes(categoryName as CategoryName)) {
            // Categoria incompatível, limpar
            setValue('category', '', { shouldValidate: false });
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentType, isModalOpen]);

  // Prevenir scroll do body quando modais estiverem abertos
  useEffect(() => {
    if (isModalOpen || isHelpModalOpen) {
      const originalStyle = window.getComputedStyle(document.body).overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isModalOpen, isHelpModalOpen]);

  const onSubmit = async (data: RecurringTransactionFormData) => {
    const forecastCheck = validateForecast(forecastDraft, String(data.frequency));
    if (!forecastCheck.ok) {
      showError(Object.values(forecastCheck.errors)[0] ?? t.error);
      return;
    }
    // Early-payment discount (expenses only): the same rules as the server, checked before sending
    const isExpense = data.type === TransactionType.EXPENSE;
    const discountCheck = validateDiscount(isExpense ? discountDraft : emptyDiscountDraft(), data.amount);
    if (!discountCheck.ok) {
      showError(earlyDiscountText(t, discountCheck.key));
      return;
    }
    // P19: default split (expenses only), checked before sending
    const splitCheck = defaultSharesToSend(splitDraft, editingRecurring?.defaultShares, isExpense);
    if (!splitCheck.ok) {
      showError((t as unknown as Record<string, string | undefined>).defaultSplitPercentInvalid || 'Percentual entre 0,01 e 100.');
      return;
    }
    // P44: a default payer (expenses only) replaces the default split: a stored split is cleared with it
    const expensePayer = isExpense ? payerId : null;
    const sharesToSend = expensePayer ? ((editingRecurring?.defaultShares?.length ?? 0) > 0 ? null : undefined) : splitCheck.value;
    try {
      const recurringData: Omit<RecurringTransaction, 'id' | 'userId'> = {
        description: data.description,
        amount: data.amount,
        type: data.type,
        category: data.category,
        frequency: (typeof data.frequency === 'string' 
          ? data.frequency 
          : (data.frequency as unknown as string).toLowerCase()) as 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly',
        startDate: data.startDate,
        endDate: data.endDate,
        nextDueDate: data.nextDueDate,
        accountId: data.accountId || undefined,
        isActive: data.isActive,
        // Only the "último valor" strategy follows the confirmed value
        followLastAmount: forecastDraft.strategy === 'LAST' && data.followLastAmount === true,
        competenceOffsetMonths: offsetToSend(competenceOffset),
        aliases,
        defaultSharesToSend: sharesToSend,
        paidByPersonId: expensePayer,
        ...forecastPayload(forecastDraft),
        ...(discountFields(discountCheck, editingRecurring?.id ? 'update' : 'create') as Partial<RecurringTransaction>),
      };

      if (editingRecurring?.id) {
        await updateRecurringTransaction(editingRecurring.id, recurringData);
        success(t.recurringUpdated);
      } else {
        await addRecurringTransaction(recurringData);
        success(t.recurringCreated);
      }
      setIsModalOpen(false);
      setEditingRecurring(null);
      currencyMask.setValue('');
    } catch (err: unknown) {
      const errorMessage = shareFailureMessage(err, t.error);
      showError(errorMessage);
    }
  };

  const deleteOperation = useAsyncOperation(
    async (id: string) => {
      await deleteRecurringTransaction(id);
    },
    {
      onSuccess: () => {
        success(t.recurringDeleted);
      },
      errorMessage: t.error,
    }
  );

  const toggleActiveOperation = useAsyncOperation(
    async (id: string, isActive: boolean) => {
      await updateRecurringTransaction(id, { isActive });
    },
    {
      onSuccess: () => {
        success(t.recurringUpdated);
      },
      errorMessage: t.error,
    }
  );


  const handleDelete = (id: string) => {
    setConfirmModal({ isOpen: true, recurringId: id });
  };

  const handleConfirmDelete = async () => {
    if (confirmModal.recurringId) {
      await deleteOperation.execute(confirmModal.recurringId);
      setConfirmModal({ isOpen: false, recurringId: null });
    }
  };

  const handleToggleActive = async (recurring: RecurringTransaction) => {
    if (!recurring.id) return;
    
    setTogglingRecurringId(recurring.id);
    try {
      await toggleActiveOperation.execute(recurring.id, !recurring.isActive);
    } finally {
      setTogglingRecurringId(null);
    }
  };


  /** What the next occurrence is expected to carry (only the strategies that compute it: conservative and per business day). */
  const forecastOf = (recurring: RecurringTransaction) => {
    if (recurring.forecastStrategy !== 'CONSERVATIVE' && recurring.forecastStrategy !== 'PER_BUSINESS_DAY') return null;
    return forecastDetailOf(recurring, recurring.type === TransactionType.INCOME ? 'INCOME' : 'EXPENSE', nextReferenceMonth(recurring.nextDueDate, recurring.competenceOffsetMonths));
  };
  const forecastLine = (recurring: RecurringTransaction): string | null =>
    nextForecastText(forecastOf(recurring), recurring.type === TransactionType.INCOME ? 'INCOME' : 'EXPENSE', (cents) => formatCurrency(cents / 100, baseCurrency));

  if (loading) {
    return <RecurringTransactionsSkeleton />;
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
      <PageHeader
        title={t.recurring}
        // P47 #08: the "?" is the "i" of the header: it opens the description, and the whole help from there
        description={
          <span className="block space-y-2">
            <span className="block">{t.recurringDescription}</span>
            <button
              type="button"
              onClick={() => setIsHelpModalOpen(true)}
              className="min-h-[44px] text-sm font-medium text-primary-600 underline-offset-2 hover:underline dark:text-primary-400"
              data-testid="recurring-help-open"
            >
              {t.recurringHelperTitle}
            </button>
          </span>
        }
      >
        {canWrite && (
          <PageButton
            onClick={() => setIsDetectOpen(true)}
            variant="secondary"
            icon={Repeat}
            aria-label={importText(t, 'impDetectTitle')}
          >
            {importText(t, 'impDetectTitle')}
          </PageButton>
        )}
        <PageButton
          onClick={() => {
            setEditingRecurring(null);
            setIsModalOpen(true);
          }}
          variant="primary"
          icon={Plus}
          aria-label={t.newRecurring}
        >
          {t.newRecurring}
        </PageButton>
      </PageHeader>

      {/* P47 #11: "A confirmar" in the one-line form of the Extrato (ticket 05) */}
      {canWrite && <DueToConfirmPanel householdId={householdId ?? undefined} onConfirm={confirmReceipt.request} onlyRecurring compact />}

      {/* Lista de transações recorrentes */}
      <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 overflow-hidden sm:rounded-md">
        {recurringTransactions.length === 0 ? (
          <div className="px-6 py-8 text-center font-light text-gray-500 dark:text-gray-400">
            {t.recurring} {t.none}
          </div>
        ) : (
          // P47 #11: one line per recurrence (name, signed value, next date); type, category, frequency and the rest with a tap
          <ul className="divide-y divide-gray-100 dark:divide-gray-800" data-testid="recurring-list">
            {recurringTransactions.map((recurring) => {
              const open = !!recurring.id && openRecurring.has(recurring.id);
              const isIncome = recurring.type === TransactionType.INCOME;
              const amount = formatCurrency(forecastOf(recurring)?.amount ?? recurring.amount, baseCurrency);
              return (
              <li key={recurring.id} data-recurring={recurring.id} className={`px-4 sm:px-6 py-2 hover:bg-gray-50/50 dark:hover:bg-gray-900/50 transition-colors ${recurring.isActive ? '' : 'opacity-60'}`}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="recurring-row-toggle"
                    aria-expanded={open}
                    aria-controls={open ? `recurring-detail-${recurring.id}` : undefined}
                    onClick={() => recurring.id && toggleRecurring(recurring.id)}
                    className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-3 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-base font-light text-gray-900 dark:text-white">{recurring.description}</span>
                      <span className="block text-xs font-light text-gray-500 dark:text-gray-400">
                        {t.next} {formatDate(recurring.nextDueDate)}
                        {recurring.frequency !== 'monthly' && ` · ${frequencyLabel(recurring.frequency)}`}
                        {!recurring.isActive && ` · ${tx('appRecurringPaused')}`}
                      </span>
                    </span>
                    <span className={`flex-none tabular-nums text-sm ${isIncome ? 'text-green-600 dark:text-green-400' : 'text-gray-900 dark:text-white'}`}>
                      <span className="sr-only">{tx(isIncome ? 'appRecurringIncome' : 'appRecurringExpense')}: </span>
                      <span aria-hidden="true">{isIncome ? '+' : '−'}</span>{amount}
                    </span>
                  </button>
                    <RecurringTransactionsActionsMenu
                      recurring={recurring}
                      onEdit={(recurring) => {
                        setEditingRecurring(recurring);
                        setIsModalOpen(true);
                      }}
                      onDelete={handleDelete}
                      onToggleActive={handleToggleActive}
                      isToggling={togglingRecurringId === recurring.id || toggleActiveOperation.loading}
                      onMarkPaid={canWrite && canActOnNext(recurring) ? (r) => openOccurrence('paid', r) : undefined}
                      onSkip={canWrite && canActOnNext(recurring) ? (r) => openOccurrence('skip', r) : undefined}
                    />

                </div>
                {open && (
                  <div id={`recurring-detail-${recurring.id}`} className="mt-1 space-y-1 pb-2" data-testid="recurring-row-detail">
                    <p className="text-sm font-light text-gray-500 dark:text-gray-400">
                      {isIncome ? t.income : t.expense} · {recurring.category} · {frequencyLabel(recurring.frequency)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                            {defaultSplitSummary(recurring.defaultShares) && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-primary-300 dark:border-primary-700 text-primary-700 dark:text-primary-300">
                                {defaultSplitSummary(recurring.defaultShares)}
                              </span>
                            )}
                            {benefitOffsetWarning(recurring.competenceOffsetMonths, recurring.linkedBenefit) && (
                              <span data-testid="benefit-offset-chip" title={benefitOffsetWarning(recurring.competenceOffsetMonths, recurring.linkedBenefit) ?? undefined} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400">
                                {tx('appRecurringBenefitOffset')}
                              </span>
                            )}
                            {recurrenceChip(recurring.competenceOffsetMonths) && (
                              <span data-testid="recurrence-chip" className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400">
                                {recurrenceChip(recurring.competenceOffsetMonths)}
                              </span>
                            )}
                            {recurring.earlyDiscountDay != null && recurring.earlyDiscountValue != null && (
                              <span
                                data-testid="early-discount-chip"
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400"
                              >
                                {earlyDiscountText(t, 'recurrenceDiscountChip', { day: recurring.earlyDiscountDay })}
                              </span>
                            )}
                            {recurring.forecastStrategy && recurring.forecastStrategy !== 'LAST' && (
                              <span
                                data-testid="forecast-chip"
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400"
                              >
                                {STRATEGY_LABEL[recurring.forecastStrategy].toLowerCase()}
                              </span>
                            )}
                            {recurring.followLastAmount && (
                              <span
                                title={FOLLOW_LAST_HELP()}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-light border border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400"
                              >
                                {FOLLOW_LAST_BADGE()}
                              </span>
                            )}

                    </div>
                      {skippedHistoryText(recurring.skippedDates) && (
                        <p className="mt-1 text-sm font-light text-gray-500 dark:text-gray-400" data-testid="skipped-history">
                          {skippedHistoryText(recurring.skippedDates)}
                          {(() => {
                            const undoable = recurring.id ? latestUndoableSkip(recurring.skippedDates, dayOf(recurring.nextDueDate), recurring.frequency, recurring.startDate ? Number(dayOf(recurring.startDate).slice(8, 10)) : undefined) : null;
                            return undoable && recurring.id ? (
                              <button
                                type="button"
                                className="ml-2 min-h-[44px] px-1 text-xs font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
                                disabled={undoSkip.isPending}
                                onClick={() =>
                                  undoSkip.mutate(
                                    { recurringId: recurring.id as string, dueDate: undoable },
                                    { onSuccess: () => success(tx('appOccSkipUndone')), onError: (err) => showError(recurringFailureText(err, tx('appOccUndoSkipFail'))) },
                                  )
                                }
                              >
                                {tx('appOccUndoSkip')}
                              </button>
                            ) : null;
                          })()}
                        </p>
                      )}
                      {recurringPayerLabel(recurring) && (
                        <p className="mt-1 text-sm font-light text-gray-500 dark:text-gray-400" data-testid="recurring-payer">{recurringPayerLabel(recurring)}</p>
                      )}
                      {forecastLine(recurring) && (
                        <p className="mt-1 text-sm font-light text-gray-500 dark:text-gray-400" data-testid="forecast-line">{forecastLine(recurring)}</p>
                      )}

                  </div>
                )}
              </li>
              );
            })}
          </ul>
        )}
      </div>

      <OccurrenceActionDialog target={occurrence} onClose={() => setOccurrence(null)} />

      {/* Modal de Ajuda */}
      {isHelpModalOpen && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out" onClick={handleCloseHelpModal} aria-hidden="true" />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative w-full sm:w-96 max-w-md p-4 sm:p-5 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto animate-slide-in-bottom">
            <div className="flex items-center justify-between mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-primary-600 dark:text-primary-400" />
                <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">
                  {t.recurringHelperTitle}
                </h3>
              </div>
              <button
                onClick={handleCloseHelpModal}
                className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1"
                aria-label={t.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2 text-sm font-light text-gray-600 dark:text-gray-400 leading-relaxed">
                {t.recurringHelperText.split('. ').filter(sentence => sentence.trim()).map((sentence, index, array) => {
                  const trimmedSentence = sentence.trim();
                  // Adicionar ponto final se não tiver (exceto no último item se já tiver)
                  const finalSentence = trimmedSentence.endsWith('.') 
                    ? trimmedSentence 
                    : `${trimmedSentence}${index < array.length - 1 ? '.' : ''}`;
                  return (
                    <p key={index}>
                      {finalSentence}
                    </p>
                  );
                })}
              </div>
              <button
                onClick={handleCloseHelpModal}
                className="w-full px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
        </div>,
        document.body
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div 
            className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out" 
            onClick={() => requestCloseModalRef.current()} 
            aria-hidden="true"
          />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative w-full sm:w-96 max-w-md p-4 sm:p-5 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto min-w-0 animate-slide-in-bottom">
            <div className="flex items-center justify-between mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
              <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">
                {editingRecurring ? t.editRecurring : t.newRecurring}
              </h3>
              <button
                onClick={() => requestCloseModalRef.current()}
                className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form ref={formRef} onSubmit={handleSubmit(onSubmit, () => scrollToFirstError(formRef.current))} className="space-y-4 min-w-0">
              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.type}
                </label>
                <Controller
                  name="type"
                  control={control}
                  render={({ field }) => (
                    <SelectCombobox
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      options={[
                        { value: TransactionType.INCOME, label: t.income },
                        { value: TransactionType.EXPENSE, label: t.expense },
                      ]}
                      placeholder={t.selectType}
                    />
                  )}
                />
                {errors.type && (
                  <p data-field-error className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.type.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.description}
                </label>
                <input
                  type="text"
                  {...register('description')}
                  className={`block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
                    errors.description ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
                  }`}
                />
                {errors.description && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.description.message}</p>
                )}
              </div>

              <div hidden={forecastDraft.strategy === 'PER_BUSINESS_DAY'}>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {amountLabelFor(forecastDraft.strategy, t.amount)}
                </label>
                <input
                  type="text"
                  value={currencyMask.value}
                  onChange={(e) => {
                    currencyMask.onChange(e);
                    const numericValue = parseCurrencyValue(e.target.value);
                    setValue('amount', numericValue, { shouldValidate: true, shouldDirty: true });
                  }}
                  placeholder={t.currencyPlaceholder}
                  className={`block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
                    errors.amount ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
                  }`}
                />
                <input
                  type="hidden"
                  {...register('amount', {
                    valueAsNumber: true,
                  })}
                />
                {errors.amount && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.amount.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.category}
                </label>
                <CategoryCombobox
                  value={watch('category') || ''}
                  onValueChange={(value) => setValue('category', value, { shouldValidate: true, shouldDirty: true })}
                  type={watch('type') === TransactionType.INCOME ? TransactionType.INCOME : watch('type') === TransactionType.EXPENSE ? TransactionType.EXPENSE : undefined}
                  householdId={householdId ?? undefined}
                  allowCreate
                />
                {errors.category && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.category.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.frequency}
                </label>
                <Controller
                  name="frequency"
                  control={control}
                  render={({ field }) => (
                    <SelectCombobox
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      // The values are the ones the form holds (the API's enum): a lowercase value never matched the
                      // uppercase one of the edit form, which opened without the frequency (P34 L3)
                      options={FREQUENCY_OPTION_VALUES.map((value) => ({ value, label: frequencyLabels[value] }))}
                      placeholder={t.selectFrequency}
                    />
                  )}
                />
                {errors.frequency && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.frequency.message}</p>
                )}
              </div>

              <div className="min-w-0">
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.startDate}
                </label>
                <DatePicker
                  value={watch('startDate') || new Date()}
                  onChange={(date) => {
                    setValue('startDate', date || new Date(), { shouldValidate: true, shouldDirty: true });
                  }}
                  placeholder={t.startDate}
                  className={errors.startDate ? 'border-red-300 dark:border-red-600' : ''}
                />
                <input
                  type="hidden"
                  {...register('startDate', {
                    valueAsDate: true,
                  })}
                />
                {errors.startDate && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.startDate.message}</p>
                )}
              </div>

              <div className="min-w-0">
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.endDate}
                </label>
                <DatePicker
                  value={watch('endDate') || undefined}
                  onChange={(date) => {
                    setValue('endDate', date || undefined, { shouldValidate: true, shouldDirty: true });
                  }}
                  placeholder={t.endDate}
                  minDate={watch('startDate') || undefined}
                />
                <input
                  type="hidden"
                  {...register('endDate')}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.nextDueDate}
                </label>
                <DatePicker
                  value={watch('nextDueDate') || new Date()}
                  onChange={(date) => {
                    setValue('nextDueDate', date || new Date(), { shouldValidate: true, shouldDirty: true });
                  }}
                  placeholder={t.nextDueDate}
                  minDate={watch('startDate') || undefined}
                  className={errors.nextDueDate ? 'border-red-300 dark:border-red-600' : ''}
                />
                <input
                  type="hidden"
                  {...register('nextDueDate', {
                    valueAsDate: true,
                  })}
                />
                {errors.nextDueDate && (
                  <p data-field-error className="mt-1 text-sm text-red-600">{errors.nextDueDate.message}</p>
                )}
              </div>

              {payerRowVisible(watch('type'), people ?? []) && (
                <PayerPills
                  people={people ?? []}
                  value={payerId}
                  onChange={setPayerId}
                  label={peopleTx('pplPayWhoPays')}
                  current={editingRecurring?.paidByPersonId ? { id: editingRecurring.paidByPersonId, name: editingRecurring.paidByPersonName ?? '' } : null}
                  labelClass="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2"
                  groupClass="flex flex-wrap gap-2 py-1"
                  pillClass={(selected) =>
                    `min-h-[44px] px-3 py-2 text-sm font-light rounded-full border transition-opacity disabled:opacity-50 ${
                      selected
                        ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
                        : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
                    }`
                  }
                >
                  {payerId && <p className="mt-1 text-xs font-light text-gray-500 dark:text-gray-400">{peopleTx('pplPayRecurringHint')}</p>}
                </PayerPills>
              )}

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {payerId && watch('type') === TransactionType.EXPENSE ? peopleTx('pplPayRefAccount') : `${t.account} (${t.optional})`}
                </label>
                <Controller
                  name="accountId"
                  control={control}
                  render={({ field }) => (
                    <SelectCombobox
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      options={[
                        { value: '', label: t.none },
                        ...accounts.map(account => {
                          const isCreditCard = account.type === AccountType.CREDIT;
                          return {
                            value: account.id || '',
                            label: `${account.name}${isCreditCard ? t.creditCardInParentheses : ''}`
                          };
                        })
                      ]}
                      placeholder={t.none}
                    />
                  )}
                />
              </div>

              <div className="flex items-center">
                <input
                  type="checkbox"
                  {...register('isActive')}
                  className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                />
                <label className="ml-2 block text-sm font-light text-gray-900 dark:text-white">
                  {t.activate}
                </label>
              </div>

              <ForecastStrategyField
                draft={forecastDraft}
                onChange={setForecastDraft}
                kind={kind}
                frequency={String(watch('frequency') || '')}
                referenceMonth={nextRefMonth}
                showErrors={submitCount > 0}
                format={(cents) => formatCurrency(cents / 100, baseCurrency)}
                lastExtra={
                  <div>
                    <div className="flex items-center">
                      <input
                        id="recurring-follow-last"
                        type="checkbox"
                        {...register('followLastAmount')}
                        className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                      />
                      <label htmlFor="recurring-follow-last" className="ml-2 block text-sm font-light text-gray-900 dark:text-white">
                        {FOLLOW_LAST_LABEL()}
                      </label>
                    </div>
                    <p className="mt-1 ml-6 text-xs font-light text-gray-500 dark:text-gray-400">{FOLLOW_LAST_HELP()}</p>
                  </div>
                }
              />

              {watch('type') === TransactionType.EXPENSE && (
                <EarlyDiscountField draft={discountDraft} onChange={setDiscountDraft} amount={Number(watch('amount')) || 0} showErrors={submitCount > 0} />
              )}

              <ReferenceOffsetField value={competenceOffset} onChange={setCompetenceOffset} warning={benefitOffsetWarning(competenceOffset, editingRecurring?.linkedBenefit)} />

              <RecurringAliasesField value={aliases} onChange={setAliases} />

              {watch('type') === TransactionType.EXPENSE && !payerId && (
                <DefaultSplitField
                  value={splitDraft}
                  onChange={setSplitDraft}
                  people={people ?? []}
                  stored={editingRecurring?.defaultShares}
                  showError={submitCount > 0}
                />
              )}

              <div className="flex justify-end space-x-3 pt-6 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => requestCloseModalRef.current()}
                  className="px-4 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 hover:opacity-70 transition-opacity"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? t.loading : editingRecurring ? t.update : t.create}
                </button>
              </div>
            </form>
            </div>
          </div>
          {confirmingClose && <DiscardConfirm onKeep={() => setConfirmingClose(false)} onDiscard={closeModal} />}
        </div>,
        document.body
      )}

      {confirmReceipt.dialog}
      <DetectRecurringDialog open={isDetectOpen} onClose={() => setIsDetectOpen(false)} householdId={householdId ?? undefined} canWrite={canWrite} />

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, recurringId: null })}
        onConfirm={handleConfirmDelete}
        title={t.delete}
        message={t.confirmDeleteRecurring}
        variant="danger"
      />
    </div>
  );
};

export default RecurringTransactions;
