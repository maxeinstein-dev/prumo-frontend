import { useAppTx } from '../utils/appTexts';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { createPortal } from 'react-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransactions } from '../context/TransactionsContext';
import { useCurrencyMask } from '../hooks/useCurrencyMask';
import { useToastContext } from '../context/ToastContext';
import { createdNotice } from '../utils/recurrenceOccurrence';
import { useI18n } from '../context/I18nContext';
import { useBackLayer } from '../hooks/useBackLayer';
import { useToday } from '../hooks/useToday';
import { paidAfterDateChange, paidForDay } from '../utils/paidByDate';
import { useCurrency } from '../context/CurrencyContext';
import { formatCurrency, formatDateForAPI } from '../utils/format';
import { effectiveClosingDay } from '../utils/closingDay';
import { fullFormOffers } from '../utils/addSheet';
import { QuickSplitPills } from './people/QuickSplitPills';
import { usePeople, usePutTransactionShares, useConvertPayer } from '../hooks/api/usePeople';
import { PayerPills } from './people/PayerPills';
import { payerChanged, payerConversionBody, payerEditable, payerFromBank, payerNeedsAccount, payerPreviewLines, payerRowVisible } from '../utils/payerExpense';
import { peopleTx } from '../utils/peopleTexts';
import { ApiError, getErrorMessage } from '../utils/apiError';
import MoneyInput from './MoneyInput';
import { useInstallmentPlan } from '../hooks/api/useInstallmentPlan';
import { canReplanInstallments, closedInvoiceNotices, currentInstallments, installmentAmountFromText, installmentPlanLines, installmentPlanSwap, needsPaidInvoiceConfirmation, needsTotalChangeConfirmation, paidInvoiceNotices, totalAdjustNotice, wantsInstallmentPlan, type InstallmentPlanDto } from '../utils/installmentPlan';
import { quickSplitBody, quickSplitPerson, readLastSplitPerson, sharesInputForPurchase, writeLastSplitPerson, type QuickSplit, type QuickSplitPrefill } from '../utils/defaultSplit';
import { splitAfterLaunchMessage } from '../utils/people';
import { statementText, type StatementTextKey } from '../utils/statementTexts';
import DiscardConfirm from './DiscardConfirm';
import { scrollToFirstError } from '../utils/scrollToError';
import InstallmentPreviewNote from './transactions/InstallmentPreviewNote';
import { amountChanged, followLastHint, recurrenceUpdatedMessage } from '../utils/recurringFollow';
import { splitEditNotices } from '../utils/settlementScreens';
import DivideTransactionDialog from './people/DivideTransactionDialog';
import CaptureMapLink from './captures/CaptureMapLink';
import RefundLinkBlock from './transactions/RefundLinkBlock';
import { useTransaction } from '../hooks/api/useTransactions';
import { competenceToSend, defaultReferenceMonth, isMonthKey, offsetToSend } from '../utils/referenceMonth';
import { launchReference, payrollEventLabel } from '../utils/launchFromFlow';
import { categoryMustBeCleared, initialFormType, refundToSend, shouldAutoAdjustType } from '../utils/refund';
import { transferCategoryToSend } from '../utils/investmentContribution';
import { Transaction, RecurringTransaction } from '../types';
import { discountFields, emptyDraft as emptyDiscountDraft, validateDraft as validateDiscount, type EarlyDiscountDraft } from '../utils/earlyDiscount';
import { earlyDiscountText } from '../utils/earlyDiscountTexts';
import { createSchemas, TransactionFormData } from '../schemas';
import { CategoryType, CategoryName, getCategoriesByType, getCategoryNameFromDisplay, AccountType, TransactionType } from '../lib/enums';
import { getAvailableBalance } from '../utils/accountBalance';
import { simpleTransactionError } from '../utils/simpleTransactionRules';
import { type Account as AccountWithPersonal } from '../hooks/api/useAccounts';
import { useFormAccounts } from '../hooks/useFormAccounts';
import { useAuth } from '../context/AuthContext';
import { useAuthUser } from '../hooks/api/useAuth';
import { useHouseholdMembers, type HouseholdMember } from '../hooks/api/useHouseholds';
import {
  TransactionModalHeader,
  TransactionTypeSelector,
  TransferFormFields,
  TransactionBasicFields,
  SplitTransactionForm,
  RecurringTransactionFields,
  ReferenceMonthField,
  RefundField,
  InstallmentsField,
  TransactionModalFooter,
  AccountField,
} from './transactions';

/** Values the new-lançamento form opens with (the mobile add sheet hands its typed values over). */
export interface TransactionModalPrefill {
  type?: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount?: number;
  description?: string;
  category?: string;
  accountId?: string;
  date?: Date;
  paid?: boolean;
  fromAccountId?: string;
  toAccountId?: string;
  /** The split chosen in the quick sheet ("Metade com Ana"): the form opens with it chosen and sends it with the purchase. */
  split?: QuickSplitPrefill;
  /** P44: the person who paid (an expense), chosen in the quick sheet: the form opens with it and no account. */
  paidByPersonId?: string;
  /**
   * P48 07: "Lançar a partir deste" in the Fluxo: the new entry is this occurrence of the recurrence. Sent only by the plain
   * creation (not when the user turns it into a recurrence, installments or a transfer).
   */
  occurrenceOf?: { recurringId: string; dueDate: string };
  /** P48 ticket 01: "Estornar" on a purchase: the form opens with "É estorno" ticked. */
  isRefund?: boolean;
  /** P48 ticket 01: the purchase of the refund, sent as `refundOfTransactionId` while "É estorno" stays ticked. */
  refundOf?: string;
  /**
   * P48 08: "Lançar a partir deste" on a 13th, vacation or FGTS withdrawal: the new income covers this event of the
   * employment. Sent only by the plain creation of an income that is not a refund.
   */
  payrollEvent?: { employmentId: string; key: string };
  /** P48 08: 'YYYY-MM' of that event: the reference month when the entry is dated in another month (editable). */
  competenceMonth?: string;
}

interface TransactionModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  defaultAccountId?: string | null;
  defaultPaid?: boolean;
  readOnly?: boolean;
  /** Opens a new lançamento with these values. */
  prefill?: TransactionModalPrefill;
  /** P48 ticket 01, in the detail: "Estornar" on a purchase with something left to refund (absent: no button). */
  onRefund?: (purchase: Transaction) => void;
  /** P48 ticket 01, in the detail: opens the other side of the link between a purchase and its refunds. */
  onOpenLinked?: (id: string) => void;
  /** P48 ticket 02, in the detail of a linked refund: "Desligar da compra". */
  onUnlinkRefund?: (refundId: string) => void;
}

const TransactionModal = ({ transaction, onClose, defaultAccountId, defaultPaid, readOnly = false, prefill, onRefund, onOpenLinked, onUnlinkRefund }: TransactionModalProps) => {
  const { addTransactionLinked, unlinkRecurrence, uncoverPayrollEvent, updateTransaction, createInstallments, addRecurringTransaction, createTransfer, transactions: knownTransactions, recurringTransactions } = useTransactions();
  const { success, successWithAction, warning: showWarning, error: showError } = useToastContext();
  const ax = useAppTx();
  const { t } = useI18n();
  const { baseCurrency } = useCurrency();
  const currencyMask = useCurrencyMask();
  const { transactionSchema } = createSchemas(t);
  const { householdId, isSharedHousehold, accounts } = useFormAccounts();
  const { currentUser } = useAuth();
  const { data: authUser } = useAuthUser();

  // Note: isAccountsLoading is available if needed in the future
  // const isAccountsLoading = isSharedHousehold ? availableAccountsLoading : regularAccountsLoading;
  
  
  // Estado para controlar se é recorrente
  const [isRecurring, setIsRecurring] = useState(false);
  
  // Estados para campos de recorrência
  const [recurringFrequency, setRecurringFrequency] = useState<'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'>('monthly');
  const [recurringStartDate, setRecurringStartDate] = useState<Date>(new Date());
  const [recurringEndDate, setRecurringEndDate] = useState<Date | undefined>(undefined);
  const [recurringNextDueDate, setRecurringNextDueDate] = useState<Date>(new Date());
  // Reference month of the recurrence: months between an occurrence's date and the month it refers to (null = same month)
  const [recurringCompetenceOffset, setRecurringCompetenceOffset] = useState<number | null>(null);
  // Early-payment discount of the recurrence (expenses only; blank = none)
  const [recurringDiscount, setRecurringDiscount] = useState<EarlyDiscountDraft>(emptyDiscountDraft());
  // Reference month (competencia) of this transaction: off = the month of its date
  const [refEnabled, setRefEnabled] = useState(false);
  const [isRefund, setIsRefund] = useState(prefill?.isRefund === true);
  // "Pago/Recebido" follows the date of a new lançamento until the user ticks or unticks it (then it is theirs)
  const todayKey = useToday();
  const paidChosen = useRef(false);
  // P48 07: the occurrence of the prefill was already saved (a second entry from the same form is a plain one)
  const occurrenceSent = useRef(false);
  // P48 ticket 01: the refund of the prefill was already saved linked to its purchase (a second one goes loose)
  const refundLinkSent = useRef(false);
  // P48 08: the user changed the reference month by hand: the date no longer drives it
  const refTouched = useRef(false);
  const [refMonth, setRefMonth] = useState('');

  // P37 L3: the split with a person ("Metade com Ana"), as in the quick sheet; it comes from the sheet through the prefill
  const { data: people = [] } = usePeople(householdId ?? undefined);
  const putShares = usePutTransactionShares();
  // P37 L2: the edit changed the amount of a split purchase and the parts did not follow: the division opens to adjust them
  const [adjustingSplit, setAdjustingSplit] = useState<{ id: string; description: string; amount: number } | null>(null);
  const [quickSplit, setQuickSplit] = useState<QuickSplit>(prefill?.split?.choice ?? 'mine');
  const [chosenPersonId, setChosenPersonId] = useState<string | null>(prefill?.split?.personId ?? null);
  const splitPerson = people.find((p) => p.id === chosenPersonId && p.isActive) ?? quickSplitPerson(people, readLastSplitPerson());
  const st = (key: StatementTextKey, vars?: Record<string, string | number>) => statementText(t, key, vars);

  // P44: who paid ("Eu" = null, with the account). A stored row opens with its own payer; a new one with the sheet's choice.
  // P46 #04: an entry born from a capture keeps where the phone was; only the read of one entry carries it (not the list)
  const storedEntry = useTransaction(transaction?.id ?? '');
  const storedPayer = transaction?.paidByPersonId ?? null;
  // P48 08: "Cobre: Férias · previsto R$ X" on an entry that covers an event of an employment (the full comparison is ticket 09)
  const coveredKey = transaction ? (storedEntry.data?.payrollEventKey ?? transaction.payrollEventKey ?? null) : null;
  const coveredLabel = payrollEventLabel(coveredKey);
  const coveredPlanned = storedEntry.data?.plannedAmount ?? transaction?.plannedAmount ?? null;
  const [uncovering, setUncovering] = useState(false);
  const coveredId = transaction?.id ?? null;
  const coverLine = coveredLabel && coveredPlanned != null ? ax('appPayrollCovers', { event: coveredLabel, amount: formatCurrency(Number(coveredPlanned), baseCurrency) }) : null;
  const [payerId, setPayerId] = useState<string | null>(transaction?.paidByPersonId ?? prefill?.paidByPersonId ?? null);
  const convertPayer = useConvertPayer();
  const [payerPreview, setPayerPreview] = useState<{ status: 'loading' | 'ready' | 'failed'; lines: string[]; message?: string } | null>(null);
  const payerRef = useRef<string | null>(null);

  // Estados para divisão de despesas (splits)
  const [isSplit, setIsSplit] = useState(false);
  // P47 #19: "Mais opções" opens with a tap, and by itself when the lançamento already uses one of its fields
  const [moreOpen, setMoreOpen] = useState(false);
  // A validation error in a field behind "Mais opções" (the installments of a new purchase) opens it, then the form scrolls to the error
  const onInvalid = (errs: Record<string, unknown>) => {
    // opened at once (flushSync), so the error is visible before the form scrolls to it
    if (errs.installments && !transaction?.id) flushSync(() => setMoreOpen(true));
    scrollToFirstError(formRef.current);
  };
  const [splits, setSplits] = useState<Array<{ userId: string; amount: number; accountId?: string }>>([]);
  // Erros de validação de saldo para cada split
  const [splitBalanceErrors, setSplitBalanceErrors] = useState<Record<string, string>>({});
  
  // Ref para rastrear se já dividimos automaticamente (para evitar recalcular quando valor muda)
  const hasAutoSplit = useRef(false);
  const lastMemberCount = useRef(0);
  const recalculateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Buscar membros da household (para splits)
  const { data: householdMembers } = useHouseholdMembers(householdId || '');

  // Função para calcular próxima data de vencimento baseada na frequência
  const calculateNextDueDate = useCallback((startDate: Date, frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'): Date => {
    const date = new Date(startDate);
    switch (frequency) {
      case 'daily':
        date.setDate(date.getDate() + 1);
        return date;
      case 'weekly':
        date.setDate(date.getDate() + 7);
        return date;
      case 'biweekly':
        date.setDate(date.getDate() + 14);
        return date;
      case 'monthly':
        date.setMonth(date.getMonth() + 1);
        return date;
      case 'yearly':
        date.setFullYear(date.getFullYear() + 1);
        return date;
      default:
        date.setMonth(date.getMonth() + 1);
        return date;
    }
  }, []);

  // Função auxiliar para obter contas disponíveis para um membro e retornar accountId se houver apenas uma
  const getDefaultAccountIdForMember = useCallback((memberUserId: string, isCurrentUserMember: boolean): string | undefined => {
    const availableAccountsForMember = (accounts as AccountWithPersonal[]).filter((account: AccountWithPersonal) => {
      if (isCurrentUserMember) {
        // Para o usuário atual, mostrar todas as contas disponíveis
        return true;
      } else {
        // Para outros membros, mostrar apenas contas pessoais deles ou compartilhadas
        return account.accountOwnerId === memberUserId || !account.isPersonal;
      }
    });

    // Se houver apenas uma conta disponível, retornar o ID dela
    if (availableAccountsForMember.length === 1) {
      return availableAccountsForMember[0].id || undefined;
    }

    return undefined;
  }, [accounts]);


  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
    setValue,
    setError,
    watch,
    control,
  } = useForm<TransactionFormData>({
    // P44: an expense another person paid has no account; the schema asks for one, so it reads a stand-in (dropped on submit)
    resolver: (values, context, options) => zodResolver(transactionSchema)(payerRef.current && values.type === TransactionType.EXPENSE ? { ...values, accountId: 'payer' } : values, context, options),
    defaultValues: {
      description: '',
      amount: 0,
      type: TransactionType.EXPENSE,
      category: '',
      date: new Date(),
      paid: true,
      accountId: '',
      installments: 1,
      fromAccountId: '',
      toAccountId: '',
    },
  });

  // Closing with typed data asks first; a stored lançamento only when it was changed, a read-only one never.
  const prefillHasData = !transaction && !!prefill && ((prefill.amount ?? 0) > 0 || !!prefill.description?.trim());
  // What the form keeps outside react-hook-form (the refund mark, the reference month, the split, the recurrence), against
  // the value it opens with: a stored lançamento opens with its own marks, a new one with none.
  const externalChanged =
    isRefund !== (transaction?.isRefund === true) ||
    refEnabled !== (transaction ? isMonthKey(transaction.competenceMonth) : false) ||
    isSplit !== (transaction?.isSplit === true) ||
    (!transaction && isRecurring) ||
    (!transaction && quickSplit !== 'mine') ||
    payerChanged(storedPayer ?? (transaction ? null : prefill?.paidByPersonId), payerId);
  const hasTypedData = !readOnly && (isDirty || prefillHasData || externalChanged);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // Returns false when it only asked: the Android back layer then stays armed for the next back (useBackLayer).
  const requestClose = (): void | false => {
    if (confirmingClose) return false;
    if (hasTypedData) {
      setConfirmingClose(true);
      return false;
    }
    onClose();
    return undefined;
  };
  const requestCloseRef = useRef(requestClose);
  // A window like the others (P47 #22): focus in and back, Tab kept inside; Esc asks to close (the guard of unsaved data)
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, panelRef, () => requestCloseRef.current());
  requestCloseRef.current = requestClose;
  // Mobile only (below 768 px): the Android back button closes this modal before it leaves the screen.
  useBackLayer(true, () => requestCloseRef.current());

  const transactionDate = watch('date');
  const transactionType = watch('type');
  const transactionCategory = watch('category');
  const selectedAccountId = watch('accountId');
  // P48 08 (user's decision, 18/12/2026): while the user has not set it by hand, the reference month follows the date:
  // dated in another month than the event, it is the event's month; in the same month, off
  const eventMonth = transaction ? undefined : prefill?.competenceMonth;
  useEffect(() => {
    if (!eventMonth || refTouched.current || !transactionDate) return;
    const ref = launchReference(eventMonth, transactionDate instanceof Date ? transactionDate : new Date(transactionDate));
    if (!ref) return;
    setRefEnabled(ref.enabled);
    setRefMonth(ref.month);
  }, [eventMonth, transactionDate]);
  const transactionAmount = watch('amount') || 0;
  // A lançamento that uses a field of "Mais opções" opens it once; after that it obeys the tap (it never closes under the finger)
  const moreInUse = refEnabled || isRefund || isSplit || isRecurring || quickSplit !== 'mine' || (!transaction?.id && Number(watch('installments')) > 1);
  useEffect(() => {
    if (moreInUse) setMoreOpen(true);
  }, [moreInUse]);
  const moreShown = moreOpen;
  // A recurrence that follows the last amount takes the value of its most recent occurrence: say so while editing it.
  const amountHint = useMemo(
    () => (transaction ? followLastHint(transaction, recurringTransactions, knownTransactions, new Date()) : null),
    [transaction, recurringTransactions, knownTransactions],
  );

  // Detectar se estamos no contexto de cartões de crédito
  const isCreditCardContext = useMemo(() => {
    if (defaultAccountId) {
      const account = accounts.find(a => a.id === defaultAccountId);
      return account?.type === AccountType.CREDIT;
    }
    return false;
  }, [defaultAccountId, accounts]);

  // Verificar se a conta selecionada é cartão de crédito
  const isSelectedAccountCreditCard = useMemo(() => {
    if (selectedAccountId) {
      const account = accounts.find(a => a.id === selectedAccountId);
      return account?.type === AccountType.CREDIT;
    }
    return isCreditCardContext;
  }, [selectedAccountId, accounts, isCreditCardContext]);

  // What the form offers for the chosen account (the button of the add sheet reads the same rule)
  const offers = fullFormOffers(isSelectedAccountCreditCard ? 'CREDIT' : undefined);

  // Filtrar contas baseado no contexto
  // Incluir CHECKING, SAVINGS, CREDIT, CASH (não INVESTMENT)
  const availableAccounts = useMemo(() => {
    if (isCreditCardContext) {
      // Se for contexto de cartão, mostrar apenas cartões de crédito
      return accounts.filter(account => 
        account.type === AccountType.CREDIT
      );
    } else {
      // Caso contrário, mostrar todas as contas (bancárias, cartões de crédito, dinheiro), exceto investimentos
      // O campo de parcelas será controlado pela conta selecionada
      return accounts.filter(account => 
        account.type !== AccountType.INVESTMENT
      );
    }
  }, [accounts, isCreditCardContext]);

  // Verificar se há contas disponíveis para mostrar warning
  const hasNoAccountsAvailable = availableAccounts.length === 0 && !isCreditCardContext;

  // Forçar tipo EXPENSE quando for contexto de cartão de crédito
  useEffect(() => {
    // (a refund on a card is an income in an expense category: it is the one case that keeps INCOME there)
    if (isCreditCardContext && !isRefund && transactionType !== TransactionType.EXPENSE) {
      setValue('type', TransactionType.EXPENSE, { shouldValidate: true });
    }
  }, [isCreditCardContext, isRefund, transactionType, setValue]);

  // Ajustar tipo automaticamente quando categoria muda (apenas se não for cartão de crédito)
  useEffect(() => {
    if (transactionCategory && !transaction && !isCreditCardContext && shouldAutoAdjustType(isRefund)) {
      const categoryName = getCategoryNameFromDisplay(transactionCategory, t as unknown as Record<string, string>);
      if (categoryName) {
        const incomeCategories = getCategoriesByType(CategoryType.INCOME);
        const expectedType = incomeCategories.includes(categoryName as CategoryName) ? TransactionType.INCOME : TransactionType.EXPENSE;
        if (transactionType !== expectedType) {
          setValue('type', expectedType, { shouldValidate: true });
        }
      }
    }
  }, [transactionCategory, transactionType, transaction, setValue, t, isCreditCardContext, isRefund]);

  // Limpar categoria se não for compatível com o tipo selecionado
  // No contexto de cartão de crédito, apenas despesas são permitidas
  useEffect(() => {
    if (transactionCategory && transactionType && !transaction) {
      const categoryName = getCategoryNameFromDisplay(transactionCategory, t as unknown as Record<string, string>);
      if (categoryName) {
        const incomeCategories = getCategoriesByType(CategoryType.INCOME);
        const expenseCategories = getCategoriesByType(CategoryType.EXPENSE);
        const isIncomeCategory = incomeCategories.includes(categoryName as CategoryName);
        const isExpenseCategory = expenseCategories.includes(categoryName as CategoryName);
        
        // Se for cartão de crédito, limpar categoria se for receita
        // Cartão: sai a categoria de receita. Estorno: só sai a de receita (guarda a categoria da compra).
        // Demais contextos: a categoria tem de combinar com o tipo.
        if (categoryMustBeCleared({ type: transactionType, isRefund, isCreditCardContext, categoryIsIncome: isIncomeCategory, categoryIsExpense: isExpenseCategory })) {
          setValue('category', '', { shouldValidate: true });
        }
      }
    }
  }, [transactionType, transactionCategory, transaction, setValue, t, isCreditCardContext, isRefund]);

  // Limpar apenas os campos do "outro" tipo ao mudar: em TRANSFER limpamos accountId/category;
  // em INCOME/EXPENSE limpamos from/to. Não limpar from/to quando é TRANSFER para não apagar
  // os valores ao abrir uma transferência para edição.
  useEffect(() => {
    if (transactionType === TransactionType.TRANSFER) {
      setValue('accountId', '', { shouldValidate: false });
      setValue('category', '', { shouldValidate: false });
    } else {
      setValue('fromAccountId', '', { shouldValidate: false });
      setValue('toAccountId', '', { shouldValidate: false });
    }
  }, [transactionType, setValue]);

  // Atualizar data de início da recorrência quando a data da transação mudar
  useEffect(() => {
    if (isRecurring && !transaction && transactionDate) {
      const date = transactionDate instanceof Date ? transactionDate : new Date(transactionDate);
      setRecurringStartDate(date);
      setRecurringNextDueDate(calculateNextDueDate(date, recurringFrequency));
    }
  }, [transactionDate, isRecurring, transaction, recurringFrequency, calculateNextDueDate]);

  // Handler para fechar com ESC e prevenir scroll do body
  useEffect(() => {
    const recalcRef = recalculateTimeoutRef;
    // Prevenir scroll do body quando modal estiver aberto
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    
    return () => {
      document.body.style.overflow = originalStyle;
      // Limpar timeout ao desmontar
      const timeoutId = recalcRef.current;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [onClose]);

  // Escuta eventos para definir o tipo de transação (usado pelo onboarding)
  // Não permite alteração se for contexto de cartão de crédito
  useEffect(() => {
    const handleSetTransactionType = (event: CustomEvent) => {
      // Não permitir alteração de tipo se for cartão de crédito
      if (isCreditCardContext) {
        return;
      }
      if (event.detail?.type && (event.detail.type === TransactionType.INCOME || event.detail.type === TransactionType.EXPENSE)) {
        setValue('type', event.detail.type);
      }
    };
    
    window.addEventListener('setTransactionType', handleSetTransactionType as EventListener);
    
    return () => {
      window.removeEventListener('setTransactionType', handleSetTransactionType as EventListener);
    };
  }, [setValue, isCreditCardContext]);

  useEffect(() => {
    paidChosen.current = false;
    if (transaction) {
      const amount = transaction.amount || 0;
      const tDate = transaction.date instanceof Date ? transaction.date : new Date(transaction.date);
      const accountId = transaction.accountId || '';
      
      // Se for contexto de cartão de crédito, forçar tipo EXPENSE
      // Se a transação for INCOME ou TRANSFER, não permitir edição (será bloqueada)
      // (a refund is the exception: it stays an income, see initialFormType)
      const transactionType = initialFormType({ isCreditCardContext, type: transaction.type, isRefund: transaction.isRefund === true }) as TransactionType;
      
      reset({
        description: transaction.description || '',
        amount: amount,
        type: transactionType,
        category: transaction.categoryName ?? transaction.category ?? '',
        date: tDate,
        paid: transaction.paid !== undefined ? transaction.paid : true,
        accountId: accountId,
        installments: transaction.totalInstallments || 1,
        fromAccountId: transaction.fromAccountId ?? '',
        toAccountId: transaction.toAccountId ?? '',
      });
      currencyMask.setValue(amount);
      setValue('amount', amount);
      setPayerId(transaction.paidByPersonId ?? null);
      setPayerPreview(null);
      setRefEnabled(isMonthKey(transaction.competenceMonth));
      setIsRefund(transaction.isRefund === true);
      setRefMonth(isMonthKey(transaction.competenceMonth) ? transaction.competenceMonth : defaultReferenceMonth(tDate));
      
      // Se for cartão de crédito e a transação for INCOME ou TRANSFER, limpar categoria
      if (isCreditCardContext && !transaction.isRefund && (transaction.type === TransactionType.INCOME || transaction.type === TransactionType.TRANSFER)) {
        setValue('category', '', { shouldValidate: true });
      }
    } else {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const defaultDate = new Date();
      // Se a data padrão for hoje ou passado, assume como pago (a menos que defaultPaid seja fornecido)
      const isPaidDefault = defaultPaid !== undefined ? defaultPaid : defaultDate >= today;
      
      setIsRecurring(false);
      setRecurringFrequency('monthly');
      setRecurringStartDate(defaultDate);
      setRecurringEndDate(undefined);
      setRecurringNextDueDate(calculateNextDueDate(defaultDate, 'monthly'));
      setRecurringCompetenceOffset(null);
      setRefEnabled(false);
      setIsRefund(prefill?.isRefund === true);
      setRefMonth(defaultReferenceMonth(defaultDate));
      // P48 08: an event of another month comes with its month as the reference month
      refTouched.current = false;
      const eventRef = launchReference(prefill?.competenceMonth, prefill?.date ?? defaultDate);
      if (eventRef) {
        setRefEnabled(eventRef.enabled);
        setRefMonth(eventRef.month);
      }
      // Limpar splits quando for nova transação
      setIsSplit(false);
      setSplits([]);
      setQuickSplit(prefill?.split?.choice ?? 'mine');
      setChosenPersonId(prefill?.split?.personId ?? null);
      setPayerId(prefill?.paidByPersonId ?? null);
      setPayerPreview(null);
      
      // Selecionar primeira conta disponível se não tiver defaultAccountId
      let selectedAccountId = defaultAccountId || '';
      if (!selectedAccountId && availableAccounts.length > 0) {
        selectedAccountId = availableAccounts[0].id || '';
      }

      // Se for contexto de cartão de crédito, sempre usar EXPENSE
      const defaultType = isCreditCardContext ? TransactionType.EXPENSE : TransactionType.EXPENSE;
      
      reset({
        description: prefill?.description ?? '',
        amount: prefill?.amount ?? 0,
        type: (prefill?.type as TransactionType | undefined) ?? defaultType,
        category: prefill?.category ?? '',
        date: prefill?.date ?? defaultDate,
        paid: prefill?.paid ?? (prefill?.date ? paidForDay(prefill.date, todayKey) : isPaidDefault),
        accountId: prefill?.accountId || selectedAccountId,
        installments: 1,
        fromAccountId: prefill?.fromAccountId ?? '',
        toAccountId: prefill?.toAccountId ?? '',
      });
      currencyMask.setValue(prefill?.amount ? prefill.amount : '');
      setValue('amount', prefill?.amount ?? 0);
      // Garantir que a conta seja definida mesmo se não houver defaultAccountId
      if (selectedAccountId && !defaultAccountId && !prefill?.accountId) {
        setValue('accountId', selectedAccountId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction?.id, defaultAccountId, defaultPaid, reset, setValue, availableAccounts, prefill]);

  // Dividir automaticamente quando isSplit é ativado pela primeira vez ou quando o número de membros muda
  // Não recalcular quando o valor muda para não sobrescrever edições manuais
  useEffect(() => {
    if (!isSplit) {
      // Resetar flags quando isSplit é desativado
      hasAutoSplit.current = false;
      lastMemberCount.current = 0;
      return;
    }

    if (transactionType === TransactionType.EXPENSE && isSharedHousehold && householdMembers && householdMembers.length > 0 && transactionAmount > 0) {
      // Only include EDITOR and OWNER members for splits
      const activeMembers = householdMembers.filter((m: HouseholdMember) => 
        m.user && m.user.email && (m.role === 'EDITOR' || m.role === 'OWNER')
      );
      const currentMemberCount = activeMembers.length;
      
      // Só recalcular automaticamente se:
      // 1. Não foi dividido automaticamente ainda (primeira vez que isSplit é ativado)
      // 2. O número de membros mudou desde a última divisão automática
      // 3. Não há splits ainda (primeira vez)
      // IMPORTANTE: NÃO recalcular quando o valor muda - deixar usuário editar manualmente ou usar botão "Dividir igualmente"
      const needsRecalculation = !hasAutoSplit.current || 
        currentMemberCount !== lastMemberCount.current ||
        splits.length === 0 ||
        splits.length !== currentMemberCount;
      
      if (activeMembers.length > 0 && needsRecalculation) {
        // Dividir igualmente entre todos os membros ativos
        const amountPerPerson = transactionAmount / activeMembers.length;
        // Arredondar para 2 casas decimais, mas ajustar o último para garantir que a soma seja exata
        const roundedAmount = Math.round(amountPerPerson * 100) / 100;
        const newSplits = activeMembers.map((member: HouseholdMember, index: number) => {
          // Preservar accountId se já existir, senão usar default se houver apenas uma conta
          const existingSplit = splits.find(s => s.userId === member.userId);
          const isCurrentUserMember = member.userId === (authUser?.id || currentUser?.uid);
          const defaultAccountId = existingSplit?.accountId || getDefaultAccountIdForMember(member.userId, isCurrentUserMember);
          
          // O último membro recebe o restante para garantir que a soma seja exata
          if (index === activeMembers.length - 1) {
            const totalSoFar = roundedAmount * (activeMembers.length - 1);
            return {
              userId: member.userId,
              amount: Math.round((transactionAmount - totalSoFar) * 100) / 100,
              accountId: defaultAccountId,
            };
          }
          return {
            userId: member.userId,
            amount: roundedAmount,
            accountId: defaultAccountId,
          };
        });
        setSplits(newSplits);
        hasAutoSplit.current = true;
        lastMemberCount.current = currentMemberCount;
      }
    } else if (transactionType !== TransactionType.EXPENSE || !isSharedHousehold) {
      // Limpar splits se não for mais EXPENSE em shared household
      setSplits([]);
      hasAutoSplit.current = false;
      lastMemberCount.current = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSplit, transactionType, isSharedHousehold, householdMembers, getDefaultAccountIdForMember, authUser?.id, currentUser?.uid]); // NÃO incluir transactionAmount e splits para não recalcular quando valor mudar (evitar sobrescrever edições manuais)

  // Atualizar splits quando transaction é carregada (se já tiver splits)
  // Este deve rodar PRIMEIRO para carregar os splits da transação
  useEffect(() => {
    if (transaction) {
      if (transaction.isSplit && transaction.splits && transaction.splits.length > 0) {
        setIsSplit(true);
        // Carregar splits e preencher accountId padrão para membros que não têm conta selecionada
        const splitsWithDefaults = transaction.splits.map(split => {
          if (split.accountId) {
            // Se já tem accountId, manter
            return split;
          }
          // Se não tem accountId, tentar encontrar o membro e usar default se houver apenas uma conta
          const member = householdMembers?.find((m: HouseholdMember) => m.userId === split.userId);
          if (member) {
            const isCurrentUserMember = member.userId === (authUser?.id || currentUser?.uid);
            const defaultAccountId = getDefaultAccountIdForMember(split.userId, isCurrentUserMember);
            return {
              ...split,
              accountId: defaultAccountId,
            };
          }
          return split;
        });
        setSplits(splitsWithDefaults);
      } else {
        setIsSplit(false);
        setSplits([]);
      }
    } else {
      // Limpar splits quando não há transação (novo formulário)
      setIsSplit(false);
      setSplits([]);
    }
  }, [transaction, householdMembers, authUser?.id, currentUser?.uid, getDefaultAccountIdForMember]);

  // Desativar splits se não for mais EXPENSE em shared household
  // Este deve rodar DEPOIS para validar se os splits ainda são válidos
  useEffect(() => {
    // Só desativar se já tiver splits ativos E não for mais válido
    // Não desativar quando está carregando uma transação que já tem splits
    if (isSplit && transaction && transaction.isSplit) {
      // Se a transação já tem splits, manter ativo mesmo se as condições mudarem temporariamente
      return;
    }
    if (isSplit && (transactionType !== TransactionType.EXPENSE || !isSharedHousehold)) {
      setIsSplit(false);
      setSplits([]);
      setSplitBalanceErrors({});
    }
  }, [isSplit, transactionType, isSharedHousehold, transaction]);

  // P44: the "Quem pagou" row. A new expense, or a stored plain expense (the conversion route); never with the split among members.
  const storedAccountType = transaction?.accountId ? accounts.find((a) => a.id === transaction.accountId)?.type : undefined;
  const payerOffered =
    transactionType === TransactionType.EXPENSE && !isSplit && !isCreditCardContext &&
    payerRowVisible('EXPENSE', people) && (!transaction || payerEditable(transaction, storedAccountType));
  const payerNow = payerOffered ? payerId : null;
  // One expense with no account (a payer that paid it) versus a recurrence, whose account stays as the reference one
  const singlePayer = payerNow && !isRecurring ? payerNow : null;
  payerRef.current = singlePayer;
  const payerDirty = !!transaction?.id && payerOffered && payerChanged(storedPayer, payerId);
  const storedPayerPerson = transaction?.paidByPersonId ? { id: transaction.paidByPersonId, name: transaction.paidByPersonName ?? '' } : null;

  // The preview of the conversion (dry run): what changes in each account, before saving. Going back to "Eu" waits for the account.
  useEffect(() => {
    if (!payerDirty || !transaction?.id || (payerId === null && !selectedAccountId)) {
      setPayerPreview(null);
      return;
    }
    let cancelled = false;
    setPayerPreview({ status: 'loading', lines: [] });
    convertPayer
      .mutateAsync({ transactionId: transaction.id, body: payerConversionBody(payerId, selectedAccountId || undefined, true) })
      .then((result) => { if (!cancelled) setPayerPreview({ status: 'ready', lines: payerPreviewLines(result, (value) => formatCurrency(value, baseCurrency)) }); })
      .catch((err: unknown) => { if (!cancelled) setPayerPreview({ status: 'failed', lines: [], message: getErrorMessage(err, peopleTx('pplPayPreviewFailed')) }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payerDirty, payerId, selectedAccountId, transaction?.id]);

  // P48 04: a card purchase in cash becomes installments. The field opens on the edit of such a purchase (on its own card);
  // the plan shown is the server's (preview, nothing written) and "Salvar" sends it. A server without the route (404)
  // keeps the field locked.
  const installmentPlan = useInstallmentPlan();
  const [planUnsupported, setPlanUnsupported] = useState(false);
  const [planPreview, setPlanPreview] = useState<{ status: 'loading' | 'ready' | 'failed'; plan?: InstallmentPlanDto; message?: string } | null>(null);
  const planOffered = !!transaction?.id && !readOnly && !payerNow && canReplanInstallments(transaction, storedAccountType) && selectedAccountId === transaction.accountId;
  const planInstallments = Number(watch('installments'));
  // P48 05: a purchase in installments too (any installment): the field starts at its number, 1 is "in cash"
  const planCurrent = transaction ? currentInstallments(transaction) : 1;
  // P50 14: "Valor de cada parcela" (optional): the installments as the bank charges them; empty divides the total
  const [planAmountText, setPlanAmountText] = useState('');
  useEffect(() => setPlanAmountText(''), [transaction?.id]);
  const planAmountRead = planInstallments >= 2 ? installmentAmountFromText(planAmountText) : null;
  const planAmountCents = typeof planAmountRead === 'number' ? planAmountRead : null;
  const planAmountInvalid = planAmountRead === 'invalid';
  const planWanted = planOffered && !planUnsupported && !planAmountInvalid && wantsInstallmentPlan(planInstallments, planCurrent, planAmountCents);
  // P48 06: the plan changes an invoice already paid: the first tap of "Salvar mesmo assim" only arms the confirmation
  const [planPaidArmed, setPlanPaidArmed] = useState(false);
  useEffect(() => {
    setPlanPaidArmed(false);
    if (!planWanted || !transaction?.id) {
      setPlanPreview(null);
      return;
    }
    let cancelled = false;
    setPlanPreview({ status: 'loading' });
    installmentPlan
      .mutateAsync({ transactionId: transaction.id, installments: planInstallments, preview: true, installmentAmountCents: planAmountCents })
      .then((plan) => { if (!cancelled) setPlanPreview({ status: 'ready', plan }); })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A server without the route (404), or before ticket 05 for a purchase in installments: the field locks back
        const oldServer = err instanceof ApiError && ((err.status === 404 && err.code !== 'TRANSACTION_NOT_FOUND') || err.code === 'INSTALLMENT_PLAN_ALREADY_INSTALLMENTS');
        if (oldServer) {
          setPlanUnsupported(true);
          setValue('installments', planCurrent);
          setPlanPreview(null);
          return;
        }
        setPlanPreview({ status: 'failed', message: getErrorMessage(err, st('statementPlanFailed')) });
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planWanted, planInstallments, planAmountCents, transaction?.id]);
  const planSwap = planPreview?.plan ? installmentPlanSwap(planPreview.plan, (value) => formatCurrency(value, baseCurrency), st) : null;
  const planPaid = planWanted && planPreview?.status === 'ready' && needsPaidInvoiceConfirmation(planPreview.plan);
  // P50 14: the total changes by more than 5 cents per installment: "Salvar" asks a second time too
  const planTotalOver = planWanted && planPreview?.status === 'ready' && needsTotalChangeConfirmation(planPreview.plan);
  const planTotalNotice = planWanted && planPreview?.status === 'ready' ? totalAdjustNotice(planPreview.plan, (value) => formatCurrency(value, baseCurrency), st) : null;
  const planPaidNotices = planPaid && planPreview?.plan ? paidInvoiceNotices(planPreview.plan, (value) => formatCurrency(value, baseCurrency), st) : [];
  const planClosedNotices = planWanted && planPreview?.status === 'ready' && planPreview.plan ? closedInvoiceNotices(planPreview.plan, st) : [];

  // Observar valor de 'paid' para validar saldos
  const transactionPaid = watch('paid');

  // Validar saldo de cada split quando splits, paid ou contas mudarem
  useEffect(() => {
    if (!isSplit || !isSharedHousehold || transactionType !== TransactionType.EXPENSE) {
      setSplitBalanceErrors({});
      return;
    }

    if (!transactionPaid || splits.length === 0) {
      setSplitBalanceErrors({});
      return;
    }

    const errors: Record<string, string> = {};
    for (const split of splits) {
      if (!split.accountId) {
        continue;
      }

      const splitAccount = accounts.find(a => a.id === split.accountId) as AccountWithPersonal | undefined;
      if (!splitAccount) {
        continue;
      }

      // Cartões de crédito não têm saldo, então não validar saldo para eles
      if (splitAccount.type === AccountType.CREDIT) {
        continue;
      }

      // Validar saldo disponível da conta selecionada para este split
      const availableBalance = getAvailableBalance(splitAccount);
      if (split.amount > availableBalance) {
        errors[split.userId] = t.splitInsufficientBalance
          .replace('{{available}}', formatCurrency(availableBalance, baseCurrency))
          .replace('{{amount}}', formatCurrency(split.amount, baseCurrency));
      }
    }

    setSplitBalanceErrors(errors);
  }, [splits, transactionPaid, accounts, householdMembers, isSplit, isSharedHousehold, transactionType, baseCurrency, t]);

  /**
   * P37 L3: saves the split chosen with a person for the purchase just created. On a purchase in installments it goes on
   * the first installment and the server repeats it on the others. The purchase already exists when this runs: a failure
   * is told apart and closes the form (staying open would invite creating the purchase twice); false = it failed.
   */
  /** The person chosen in the pills will not be applied (members split or recurrence): says so; true = go on. */
  const warnSplitDropped = (): boolean => {
    if (quickSplit !== 'mine' && splitPerson) showWarning(st('statementSplitNotApplied', { name: splitPerson.name }));
    return true;
  };

  const saveSplitOf = async (transactionId: string | undefined, installments: number): Promise<boolean> => {
    const shares = quickSplitBody(quickSplit, splitPerson, transactionType);
    if (!shares || !splitPerson) return true;
    // One split only: with the split among the household members the person's split is not applied (and says so)
    if (isSplit) return warnSplitDropped();
    try {
      if (!transactionId) throw new Error('no id');
      await putShares.mutateAsync({ transactionId, input: sharesInputForPurchase(shares, installments) });
      writeLastSplitPerson(splitPerson.id);
      return true;
    } catch (splitError) {
      showError(splitAfterLaunchMessage(splitError, {
        withReason: (message) => st('statementAddPostedWithMessage', { message }),
        failed: st('statementAddPostedSplitFailed'),
      }));
      onClose();
      return false;
    }
  };

  const onSubmit = async (data: TransactionFormData, shouldCreateNew = false) => {
    if (readOnly) {
      return; // Não permitir submit em modo read-only
    }
    try {
      // Handle transfers separately
      if (data.type === TransactionType.TRANSFER) {
        if (!data.fromAccountId || !data.toAccountId) {
          showError(t.fromAccountRequired);
          return;
        }
        if (data.fromAccountId === data.toAccountId) {
          showError(t.sameAccountError);
          return;
        }
        
        // Validar saldo disponível na conta de origem e buscar nomes das contas
        const fromAccount = accounts.find(a => a.id === data.fromAccountId);
        const toAccount = accounts.find(a => a.id === data.toAccountId);
        
        if (fromAccount) {
          const availableBalance = getAvailableBalance(fromAccount);
          if (data.amount > availableBalance) {
            showError(t.insufficientAvailableBalance);
            return;
          }
        }
        
        // Se não houver descrição, criar automaticamente: "Banco origem → Banco destino"
        const fromAccountName = fromAccount?.name || t.fromAccountDefault;
        const toAccountName = toAccount?.name || t.toAccountDefault;
        const transferDescription = data.description || `${fromAccountName} → ${toAccountName}`;
        
        await createTransfer({
          fromAccountId: data.fromAccountId,
          toAccountId: data.toAccountId,
          amount: data.amount,
          description: transferDescription,
          date: data.date,
          // An aporte (into an investment account) goes with its category: it counts as invested (P24)
          categoryName: transferCategoryToSend(fromAccount, toAccount, data.category),
        });
        success(t.transferCreated);
        if (!shouldCreateNew) {
          onClose();
        } else {
          // Reset form for new transaction (transfer)
          const defaultDate = new Date();
          setIsRecurring(false);
          setRecurringFrequency('monthly');
          setRecurringStartDate(defaultDate);
          setRecurringEndDate(undefined);
          setRecurringDiscount(emptyDiscountDraft());
          setRecurringNextDueDate(calculateNextDueDate(defaultDate, 'monthly'));
          setIsSplit(false);
          setSplits([]);
          setSplitBalanceErrors({});
          reset({
            description: '',
            amount: 0,
            type: TransactionType.TRANSFER,
            category: '',
            date: defaultDate,
            paid: true,
            accountId: '',
            fromAccountId: '',
            toAccountId: '',
            installments: 1,
          });
          currencyMask.setValue('');
          setValue('amount', 0);
          setValue('fromAccountId', '');
          setValue('toAccountId', '');
        }
        return;
      }

      // Validar que há uma conta selecionada para transações INCOME/EXPENSE
      if (!singlePayer && (!data.accountId || data.accountId === '')) {
        showError(t.accountOrCardRequired);
        return;
      }

      // Validar splits se isSplit estiver ativo
      if (isSplit && data.type === TransactionType.EXPENSE && isSharedHousehold) {
        if (!splits || splits.length === 0) {
          showError(t.pleaseSplitExpense);
          return;
        }
        // Validar que a soma dos splits seja igual ao valor total (com tolerância de 1 centavo)
        const totalSplits = splits.reduce((sum, split) => sum + split.amount, 0);
        const tolerance = 0.01;
        if (Math.abs(totalSplits - data.amount) > tolerance) {
          showError(`${t.splitSumMustEqualTotal} (${formatCurrency(totalSplits, baseCurrency)}) ${t.of} (${formatCurrency(data.amount, baseCurrency)}).`);
          return;
        }

        // Validar saldo individual de cada membro quando a transação está marcada como paga
        // Os erros já são validados em tempo real via useEffect, então apenas verificar se há erros
        if (data.paid && Object.keys(splitBalanceErrors).length > 0) {
          // Não mostrar toast, os erros já estão sendo exibidos nos campos
          return;
        }
      } else if (!singlePayer) {
        // Validar saldo disponível para despesas pagas (quando não é split)
        if (simpleTransactionError({ type: data.type, amount: data.amount, paid: data.paid, accountId: data.accountId }, accounts) === 'insufficientBalance') {
          showError(t.insufficientAvailableBalance);
          return;
        }
      }

      const refCompetence = (data.type === TransactionType.INCOME || data.type === TransactionType.EXPENSE) && !isRecurring
        ? competenceToSend(refEnabled, refMonth, data.date)
        : null;
      if (refCompetence === undefined) {
        showError(t.referenceMonthLabel ? `${t.referenceMonthLabel}: ${refMonth || '-'}` : ax('appTmRefInvalid'));
        return;
      }

      const transactionData = {
        description: data.description || '', // Garantir que seja string, não undefined
        amount: data.amount,
        type: data.type,
        category: data.category || undefined,
        date: data.date,
        // Credit card purchases always settle the limit immediately — never
        // mark them as pending, otherwise the "Atrasado" tag triggers even
        // when the purchase date falls inside the invoice period.
        // An expense another person paid is born paid (the money left their pocket); a stored one keeps its mark
        paid: isCreditCardContext || (singlePayer && !transaction) ? true : data.paid,
        accountId: singlePayer ? undefined : data.accountId || undefined,
        ...(payerNow && { paidByPersonId: payerNow }),
        // Reference month: the chosen month, null when the toggle is off (clears one that was set)
        competenceMonth: refCompetence,
        // Refund marker: only an income carries it (unticking clears a marked row)
        ...(!isRecurring && refundToSend(data.type, isRefund) !== undefined && { isRefund: refundToSend(data.type, isRefund) }),
        ...(isSplit && data.type === TransactionType.EXPENSE && isSharedHousehold && splits.length > 0 && {
          isSplit: true,
          splits: splits,
        }),
      };

      if (transaction) {
        if (transaction.id) {
          // Only send the amount when the user changed it: a recurrence that follows the last amount adopts the amount an
          // update carries, so editing just a note or the paid mark must not make it adopt the stored one.
          const { amount: editedAmount, ...withoutAmount } = transactionData;
          // P48 06: an invoice already paid changes with the new installments: the first tap only asks to confirm
          const planAcknowledged = planPaid && wantsInstallmentPlan(data.installments, planCurrent, planAmountCents);
          const planTotalAcknowledged = planTotalOver && wantsInstallmentPlan(data.installments, planCurrent, planAmountCents);
          if (planOffered && !planUnsupported && planAmountInvalid && Number(data.installments) >= 2) {
            setError('installments', { type: 'validate', message: st('statementPlanInstallmentAmountInvalid') });
            return;
          }
          if ((planAcknowledged || planTotalAcknowledged) && !planPaidArmed) {
            setPlanPaidArmed(true);
            return;
          }
          // P44: who paid changed: the payer route settles the account and the debt first; the rest of the edit follows
          if (payerDirty) {
            if (payerNeedsAccount(storedPayer, payerNow, data.accountId)) {
              showError(peopleTx('pplPayPickAccount'));
              return;
            }
            await convertPayer.mutateAsync({ transactionId: transaction.id, body: payerConversionBody(payerNow, data.accountId, false) });
          }
          const outcome = await updateTransaction(transaction.id, amountChanged(transaction.amount, editedAmount) ? transactionData : withoutAmount);
          success(t.transactionUpdated);
          // P48 04: the purchase in cash becomes installments, after the rest of the edit (the server splits what is stored)
          if (planOffered && !planUnsupported && wantsInstallmentPlan(data.installments, planCurrent, planAmountCents)) {
            try {
              const plan = await installmentPlan.mutateAsync({
                transactionId: transaction.id,
                installments: data.installments,
                preview: false,
                acknowledgePaidInvoices: planAcknowledged,
                installmentAmountCents: planAmountCents,
                acknowledgeTotalChange: planTotalAcknowledged,
              });
              success(plan.installments === 1 ? st('statementPlanSavedInCash') : st('statementPlanSaved', { count: plan.installments }));
            } catch (err) {
              setError('installments', { type: 'server', message: getErrorMessage(err, st('statementPlanFailed')) });
              return;
            }
          }
          // Phase 5: the server moved the amount of the recurrence this occurrence belongs to.
          const recurrenceMessage = recurrenceUpdatedMessage(outcome?.recurringUpdated, (value) => formatCurrency(value, baseCurrency));
          if (recurrenceMessage) success(recurrenceMessage);
          // P37 L2: the amount of a split purchase changed: say what happened to the parts of the people
          const notices = splitEditNotices(outcome ?? undefined, (personId) => people.find((p) => p.id === personId)?.name, (value) => formatCurrency(value, baseCurrency));
          if (notices.recalculated) success(notices.recalculated);
          if (notices.outOfSync && outcome?.sharesOutOfSync) {
            showWarning(notices.outOfSync);
            setAdjustingSplit({ id: transaction.id, description: transactionData.description, amount: outcome.sharesOutOfSync.amount });
            return;
          }
        }
        if (!shouldCreateNew) {
          onClose();
        }
      } else if (isRecurring) {
        // Early-payment discount: the same rules as the server, checked before anything is sent
        const discountCheck = validateDiscount(data.type === TransactionType.EXPENSE ? recurringDiscount : emptyDiscountDraft(), data.amount);
        if (!discountCheck.ok) {
          showError(earlyDiscountText(t, discountCheck.key));
          return;
        }
        // Criar transação recorrente (the recurrence has its own default split: the person chosen here is not applied)
        await addRecurringTransaction({
          ...(discountFields(discountCheck, 'create') as Partial<RecurringTransaction>),
          ...transactionData,
          category: transactionData.category || '', // Garantir que category seja string
          frequency: recurringFrequency,
          startDate: recurringStartDate,
          endDate: recurringEndDate,
          nextDueDate: recurringNextDueDate,
          isActive: true,
          competenceOffsetMonths: offsetToSend(recurringCompetenceOffset),
        });
        success(t.transactionCreated);
        warnSplitDropped();
        if (!shouldCreateNew) {
          onClose();
        } else {
          // Reset form for new recurring transaction
          const defaultDate = new Date();
          setIsRecurring(false);
          setRecurringFrequency('monthly');
          setRecurringStartDate(defaultDate);
          setRecurringEndDate(undefined);
          setRecurringNextDueDate(calculateNextDueDate(defaultDate, 'monthly'));
          setIsSplit(false);
          setSplits([]);
          setSplitBalanceErrors({});
          let selectedAccountId = defaultAccountId || '';
          if (!selectedAccountId && availableAccounts.length > 0) {
            selectedAccountId = availableAccounts[0].id || '';
          }
          reset({
            description: '',
            amount: 0,
            type: isCreditCardContext ? TransactionType.EXPENSE : TransactionType.EXPENSE,
            category: '',
            date: defaultDate,
            paid: defaultDate >= new Date(new Date().setHours(0, 0, 0, 0)),
            accountId: selectedAccountId,
            fromAccountId: '',
            toAccountId: '',
            installments: 1,
          });
          currencyMask.setValue('');
          setValue('amount', 0);
        }
      } else if (offers.installments && data.installments > 1 && (data.type === TransactionType.INCOME || data.type === TransactionType.EXPENSE)) {
        // Criar parcelas (não permitido para transferências)
        // Installments are dated one per month: a single reference month would not fit them all.
        const installmentIds = await createInstallments({ ...transactionData, competenceMonth: null }, data.installments);
        // P37 L3: the split goes on the first installment and the server repeats it on the later ones (one request)
        if (!(await saveSplitOf(installmentIds[0], data.installments))) return;
        success(t.installmentsCreated);
        setQuickSplit('mine');
        if (!shouldCreateNew) {
          onClose();
        } else {
          // Reset form for new installment transaction
          const defaultDate = new Date();
          setIsRecurring(false);
          setRecurringFrequency('monthly');
          setRecurringStartDate(defaultDate);
          setRecurringEndDate(undefined);
          setRecurringNextDueDate(calculateNextDueDate(defaultDate, 'monthly'));
          setIsSplit(false);
          setSplits([]);
          setSplitBalanceErrors({});
          let selectedAccountId = defaultAccountId || '';
          if (!selectedAccountId && availableAccounts.length > 0) {
            selectedAccountId = availableAccounts[0].id || '';
          }
          const defaultType = isCreditCardContext ? TransactionType.EXPENSE : TransactionType.EXPENSE;
          reset({
            description: '',
            amount: 0,
            type: defaultType,
            category: '',
            date: defaultDate,
            paid: defaultDate >= new Date(new Date().setHours(0, 0, 0, 0)),
            accountId: selectedAccountId,
            fromAccountId: '',
            toAccountId: '',
            installments: 1,
          });
          currencyMask.setValue('');
          setValue('amount', 0);
        }
      } else {
        // Criar transação simples
        // P48 07: only the first entry saved from this form is the occurrence ("Salvar e criar outro" sends a plain one next)
        const occurrenceOf = prefill?.occurrenceOf && !occurrenceSent.current && (data.type === TransactionType.INCOME || data.type === TransactionType.EXPENSE) ? prefill.occurrenceOf : undefined;
        // P48 ticket 01: "Estornar" on a purchase links the refund to it, while "É estorno" stays ticked on an income
        const refundOfTransactionId = prefill?.refundOf && !refundLinkSent.current && isRefund && data.type === TransactionType.INCOME ? prefill.refundOf : undefined;
        // P48 08: the same once-per-form rule for the event of an employment, and only on an income that is not a refund
        const payrollEvent = prefill?.payrollEvent && !occurrenceSent.current && data.type === TransactionType.INCOME && !isRefund ? prefill.payrollEvent : undefined;
        const { id: createdId, linked, coversPayrollEvent } = await addTransactionLinked({ ...transactionData, ...(occurrenceOf && { occurrenceOf }), ...(refundOfTransactionId && { refundOfTransactionId }), ...(payrollEvent && { payrollEvent }) });
        if (occurrenceOf || payrollEvent) occurrenceSent.current = true;
        if (refundOfTransactionId) refundLinkSent.current = true;
        if (!(await saveSplitOf(createdId, 1))) return;
        setQuickSplit('mine');
        // P34 L3: an entry the server took as the occurrence of a recurrence says so, and can be let go
        const notice = createdNotice(t.transactionCreated, linked);
        const coveredEvent = payrollEvent && coversPayrollEvent && createdId ? (payrollEventLabel(payrollEvent.key) ?? data.description) : null;
        if (coveredEvent && createdId) {
          // P48 08: "Lançado. O previsto de Férias saiu do Fluxo." with Desfazer (the entry stays, the forecast comes back)
          successWithAction(ax('appPayrollCoveredNotice', { event: coveredEvent }), {
            label: ax('appOccUndo'),
            onClick: () => void uncoverPayrollEvent(createdId).catch((err: unknown) => showError(getErrorMessage(err, ax('appPayrollUndoFail')))),
          });
        } else if (notice.undo && createdId && linked) {
          successWithAction(notice.message, {
            label: notice.undo.label,
            onClick: () => void unlinkRecurrence(linked.id, createdId).catch((err: unknown) => showError(getErrorMessage(err, st('statementUnlinkFailed')))),
          });
        } else {
          success(notice.message);
        }
        if (!shouldCreateNew) {
          onClose();
        } else {
          // Reset form for new transaction
          const defaultDate = new Date();
          setIsRecurring(false);
          setRecurringFrequency('monthly');
          setRecurringStartDate(defaultDate);
          setRecurringEndDate(undefined);
          setRecurringNextDueDate(calculateNextDueDate(defaultDate, 'monthly'));
          setIsSplit(false);
          setSplits([]);
          let selectedAccountId = defaultAccountId || '';
          if (!selectedAccountId && availableAccounts.length > 0) {
            selectedAccountId = availableAccounts[0].id || '';
          }
          const defaultType = isCreditCardContext ? TransactionType.EXPENSE : TransactionType.EXPENSE;
          reset({
            description: '',
            amount: 0,
            type: defaultType,
            category: '',
            date: defaultDate,
            paid: defaultDate >= new Date(new Date().setHours(0, 0, 0, 0)),
            accountId: selectedAccountId,
            fromAccountId: '',
            toAccountId: '',
            installments: 1,
          });
          currencyMask.setValue('');
          setValue('amount', 0);
        }
      }
    } catch (err: unknown) {
      // The interceptor already gives the app's text of the code (P49 03 and 04); a code the app does not know yet gives
      // the form's own sentence with the code. Never the server's sentence.
      showError(getErrorMessage(err, st('statementSaveFailed')));
    }
  };

  // The parts did not follow the new amount: only the division is on screen; closing it closes the form too.
  if (adjustingSplit) {
    return (
      <DivideTransactionDialog
        open
        onClose={() => { setAdjustingSplit(null); onClose(); }}
        householdId={householdId ?? undefined}
        transaction={adjustingSplit}
      />
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out" 
        onClick={requestClose}
        aria-hidden="true"
      />
      
      {/* Scrollable Container */}
      <div className="flex min-h-full items-center justify-center p-4">
        <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="transaction-modal-title" className="outline-none relative w-full sm:w-[450px] max-w-lg p-4 sm:p-6 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto min-w-0 animate-slide-in-bottom">
          <TransactionModalHeader
            titleId="transaction-modal-title"
            title={readOnly ? t.viewDetails : (transaction ? t.editTransaction : t.newTransaction)}
            onClose={requestClose}
            readOnly={readOnly}
          />

          {/* noValidate: the schema validates (and says what is wrong); the native check of a field hidden behind the more options
              (installments min="1") would block the submit with nothing on the screen */}
          <form ref={formRef} noValidate onSubmit={handleSubmit((data) => onSubmit(data, false), onInvalid)} className="space-y-4 min-w-0">
            <CaptureMapLink location={storedEntry.data?.captureLocation} />
            {readOnly && transaction && (
              <RefundLinkBlock transaction={transaction} stored={storedEntry.data} onRefund={onRefund} onOpenLinked={onOpenLinked} onUnlinkRefund={onUnlinkRefund} />
            )}
            {coverLine && (
              <div data-testid="payroll-cover" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-300">
                <span>{coverLine}</span>
                {/* P48 09: the entry stops covering the event; the forecast comes back to the Fluxo if it is still ahead */}
                {coveredId && (
                  <button
                    type="button"
                    data-testid="payroll-uncover"
                    disabled={uncovering}
                    onClick={() => {
                      setUncovering(true);
                      uncoverPayrollEvent(coveredId)
                        .then(() => success(ax('appPayrollUncovered')))
                        .catch((err: unknown) => showError(getErrorMessage(err, ax('appPayrollUndoFail'))))
                        .finally(() => setUncovering(false));
                    }}
                    className="min-h-[44px] text-primary-600 underline disabled:opacity-50 dark:text-primary-400"
                  >
                    {ax('appPayrollUncover')}
                  </button>
                )}
              </div>
            )}
            {!isCreditCardContext && (
              <TransactionTypeSelector
                control={control}
                errors={errors}
                accounts={accounts}
                disabled={readOnly}
              />
            )}

            {transactionType === TransactionType.TRANSFER && (
              <TransferFormFields
                control={control}
                watch={watch}
                setValue={setValue}
                errors={errors}
                accounts={accounts}
                disabled={readOnly}
                householdId={householdId ?? undefined}
              />
            )}

            <TransactionBasicFields
              control={control}
              register={register}
              watch={watch}
              setValue={setValue}
              errors={errors}
              transactionType={transactionType}
              accounts={accounts}
              currencyMask={currencyMask}
              isCreditCardContext={isCreditCardContext}
              isRefund={isRefund}
              disabled={readOnly}
              householdId={householdId ?? undefined}
              amountHint={amountHint}
              onPaidToggle={() => { paidChosen.current = true; }}
              onDateChange={(picked) => {
                // Only a new lançamento: opening a stored one keeps the mark it has
                if (transaction) return;
                setValue('paid', paidAfterDateChange({ date: picked, todayKey, userChose: paidChosen.current, current: watch('paid') }));
              }}
            />

            {!payerOffered && !!transaction?.id && payerFromBank(transaction) && payerRowVisible('EXPENSE', people) && (
              <p data-testid="payer-from-bank" className="text-xs font-light text-gray-500 dark:text-gray-400">{peopleTx('pplPayFromBankHint')}</p>
            )}
            {payerOffered && (
              <PayerPills
                people={people}
                value={payerId}
                onChange={(personId) => setPayerId(personId)}
                disabled={readOnly || isSubmitting}
                current={storedPayerPerson}
                label={isRecurring ? peopleTx('pplPayWhoPays') : undefined}
                labelClass="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
                groupClass="flex flex-wrap gap-2 py-1"
                pillClass={(selected) =>
                  `min-h-[44px] px-3 py-2 text-sm font-light rounded-full border transition-opacity disabled:opacity-50 ${
                    selected
                      ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
                      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
                  }`
                }
              >
                {isRecurring && payerNow && <p className="mt-1 text-xs font-light text-gray-500 dark:text-gray-400">{peopleTx('pplPayRecurringHint')}</p>}
                {!isRecurring && (payerDirty || payerNow) && <p className="mt-1 text-xs font-light text-gray-500 dark:text-gray-400">{payerDirty ? peopleTx('pplPayEditHint') : peopleTx('pplPayHint')}</p>}
                {payerDirty && payerPreview?.status === 'loading' && <p role="status" className="mt-1 text-xs text-gray-500 dark:text-gray-400">{peopleTx('pplPayPreviewLoading')}</p>}
                {payerDirty && payerPreview?.status === 'ready' && payerPreview.lines.map((line) => (
                  <p key={line} data-testid="payer-preview" className="mt-1 text-sm text-primary-700 dark:text-primary-300">{line}</p>
                ))}
                {payerDirty && payerPreview?.status === 'failed' && <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{payerPreview.message ?? peopleTx('pplPayPreviewFailed')}</p>}
              </PayerPills>
            )}

            {transactionType !== TransactionType.TRANSFER && !isSplit && !singlePayer && (
              <AccountField
                control={control}
                watch={watch}
                errors={errors}
                availableAccounts={availableAccounts as AccountWithPersonal[]}
                isCreditCardContext={isCreditCardContext}
                hasNoAccountsAvailable={hasNoAccountsAvailable}
                authUser={authUser}
                disabled={readOnly}
              />
            )}

            {/* The installments of a stored card purchase stay in sight (0.57.1): nothing said they were behind the more options */}
            {planOffered && (
              <div data-testid="installment-plan">
                <InstallmentsField register={register} errors={errors} disabled={readOnly || planUnsupported} />
                {planInstallments === 1 && planCurrent > 1 && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{st('statementPlanInCashOption')}</p>}
                {planInstallments >= 2 && !planUnsupported && (
                  <div className="mt-3">
                    <label htmlFor="installment-plan-amount" className="block text-sm font-medium text-gray-700 dark:text-gray-300">{st('statementPlanInstallmentAmount')}</label>
                    <MoneyInput
                      id="installment-plan-amount"
                      data-testid="installment-plan-amount"
                      value={planAmountText}
                      onValueChange={setPlanAmountText}
                      disabled={readOnly || isSubmitting}
                      aria-describedby="installment-plan-amount-hint"
                      aria-invalid={planAmountInvalid || undefined}
                      className="mt-1 block w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 text-right text-sm text-gray-900 dark:text-white"
                    />
                    <p id="installment-plan-amount-hint" className="mt-1 text-xs text-gray-500 dark:text-gray-400">{st('statementPlanInstallmentAmountHint')}</p>
                    {planAmountInvalid && <p role="alert" data-field-error className="mt-1 text-sm text-red-600 dark:text-red-400">{st('statementPlanInstallmentAmountInvalid')}</p>}
                  </div>
                )}
                {planPreview?.status === 'loading' && <p role="status" className="mt-1 text-xs text-gray-500 dark:text-gray-400">{st('statementPlanLoading')}</p>}
                {planPreview?.status === 'ready' && planPreview.plan && (
                  <div role="status" aria-live="polite" data-testid="installment-plan-preview" className="mt-2 text-sm text-gray-700 dark:text-gray-300">
                    {planSwap && <p className="mb-1 font-medium">{planSwap}</p>}
                    <p>{st('statementPlanTitle')}</p>
                    <ul className="mt-1 space-y-0.5">
                      {installmentPlanLines(planPreview.plan, (value) => formatCurrency(value, baseCurrency), st).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    {planTotalNotice && <p data-testid="installment-plan-total" className="mt-2 font-medium tabular-nums">{planTotalNotice}</p>}
                    {[...planPaidNotices, ...planClosedNotices].map((notice) => (
                      <p key={notice} data-testid="installment-plan-invoice-notice" className="mt-2 rounded-md bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-amber-800 dark:text-amber-200">{notice}</p>
                    ))}
                    {planPaid && planPaidArmed && <p role="alert" className="mt-2 font-medium">{st('statementPlanConfirmHint')}</p>}
                    {planTotalOver && !planPaid && planPaidArmed && <p role="alert" className="mt-2 font-medium">{st('statementPlanTotalConfirmHint')}</p>}
                  </div>
                )}
                {planPreview?.status === 'failed' && <p role="alert" data-field-error className="mt-1 text-sm text-red-600 dark:text-red-400">{planPreview.message}</p>}
              </div>
            )}

            {/* P47 #19: the essentials in sight; the rest (refund, reference month, split, installments, repeat) behind
                the more options. The fields stay mounted (hidden), so the form and the body it sends do not change. */}
            <div className="border-t border-gray-100 pt-3 dark:border-gray-800">
              <button
                type="button"
                data-testid="more-options-toggle"
                aria-expanded={moreShown}
                aria-controls="transaction-more-options"
                onClick={() => setMoreOpen((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-sm font-medium text-primary-600 dark:text-primary-400"
              >
                {t.moreOptions}
                <ChevronDown className={`h-4 w-4 transition-transform ${moreShown ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>
            <div id="transaction-more-options" data-testid="more-options" hidden={!moreShown} className="space-y-4">
            {(transactionType === TransactionType.INCOME || isCreditCardContext) && !isRecurring && (
              <RefundField
                checked={isRefund}
                onChange={(checked) => {
                  setIsRefund(checked);
                  // On a card the form is always an expense: a refund there is an income, and unticking goes back
                  if (isCreditCardContext) setValue('type', checked ? TransactionType.INCOME : TransactionType.EXPENSE, { shouldValidate: true });
                }}
                disabled={readOnly}
              />
            )}

            {(transactionType === TransactionType.INCOME || transactionType === TransactionType.EXPENSE) && !isRecurring && (
              <ReferenceMonthField
                enabled={refEnabled}
                month={refMonth}
                date={transactionDate || new Date()}
                onEnabledChange={(enabled) => {
                  refTouched.current = true;
                  setRefEnabled(enabled);
                  if (enabled && !refMonth) setRefMonth(defaultReferenceMonth(transactionDate || new Date()));
                }}
                onMonthChange={(month) => {
                  refTouched.current = true;
                  setRefMonth(month);
                }}
                disabled={readOnly}
              />
            )}

            {transactionType === TransactionType.EXPENSE && isSharedHousehold && householdMembers && householdMembers.length > 1 && !readOnly && !payerNow && (
              <SplitTransactionForm
                isSplit={isSplit}
                onSplitChange={(newIsSplit) => {
                  setIsSplit(newIsSplit);
                  if (!newIsSplit) {
                    setSplits([]);
                    hasAutoSplit.current = false;
                    lastMemberCount.current = 0;
                  }
                }}
                splits={splits}
                onSplitsChange={setSplits}
                transactionAmount={transactionAmount}
                householdMembers={householdMembers}
                accounts={accounts as AccountWithPersonal[]}
                splitBalanceErrors={splitBalanceErrors}
                getDefaultAccountIdForMember={getDefaultAccountIdForMember}
                disabled={readOnly}
                currentUser={currentUser}
                authUser={authUser}
              />
            )}

            {!transaction && !readOnly && transactionType === TransactionType.EXPENSE && !isRecurring && !isSplit && !payerNow && (
              <QuickSplitPills
                value={quickSplit}
                onChange={setQuickSplit}
                person={splitPerson}
                people={people}
                onPersonChange={(person) => setChosenPersonId(person.id)}
                disabled={isSubmitting}
                labelClass="block text-sm font-medium text-gray-700 dark:text-gray-300"
                selectClass="mt-1 block w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white"
                pillClass={(selected) =>
                  `min-h-[44px] px-3 py-2 text-sm font-light rounded-full border transition-opacity disabled:opacity-50 ${
                    selected
                      ? 'border-primary-600 dark:border-primary-500 bg-primary-600 dark:bg-primary-500 text-white'
                      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white'
                  }`
                }
              />
            )}

            {!transaction && transactionType !== TransactionType.TRANSFER && offers.recurring && (
              <>
                {offers.installments && !payerNow && (
                  <>
                    <InstallmentsField
                      register={register}
                      errors={errors}
                      disabled={readOnly}
                    />

                    {!isRecurring && (
                      <InstallmentPreviewNote
                        total={Number(transactionAmount) || 0}
                        installments={Number(watch('installments'))}
                        date={transactionDate ? formatDateForAPI(transactionDate) : ''}
                        closingDay={effectiveClosingDay(accounts.find((a) => a.id === selectedAccountId))}
                        hasCard={!!selectedAccountId}
                      />
                    )}
                  </>
                )}

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="isRecurring"
                    checked={isRecurring}
                    onChange={(e) => {
                      if (!readOnly) {
                        setIsRecurring(e.target.checked);
                        if (e.target.checked) {
                          const selectedDate = watch('date') || new Date();
                          setRecurringStartDate(selectedDate);
                          setRecurringNextDueDate(calculateNextDueDate(selectedDate, recurringFrequency));
                        }
                      }
                    }}
                    disabled={readOnly}
                    className={`h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded ${readOnly ? 'cursor-not-allowed opacity-60' : ''}`}
                  />
                  <label htmlFor="isRecurring" className="ml-2 block text-sm text-gray-900 dark:text-gray-100 cursor-pointer">
                    {t.recurring}
                  </label>
                </div>

                <RecurringTransactionFields
                  isRecurring={isRecurring}
                  frequency={recurringFrequency}
                  startDate={recurringStartDate}
                  endDate={recurringEndDate}
                  nextDueDate={recurringNextDueDate}
                  onFrequencyChange={(freq) => {
                    setRecurringFrequency(freq);
                  }}
                  onStartDateChange={(date) => {
                    setRecurringStartDate(date);
                  }}
                  onEndDateChange={(date) => setRecurringEndDate(date)}
                  onNextDueDateChange={(date) => setRecurringNextDueDate(date)}
                  competenceOffsetMonths={recurringCompetenceOffset}
                  onCompetenceOffsetChange={setRecurringCompetenceOffset}
                  earlyDiscount={transactionType === TransactionType.EXPENSE ? { draft: recurringDiscount, onChange: setRecurringDiscount, amount: Number(transactionAmount) || 0 } : undefined}
                  disabled={readOnly}
                />
              </>
            )}

            </div>

            <TransactionModalFooter
              readOnly={readOnly}
              onClose={requestClose}
              isSubmitting={isSubmitting}
              hasErrors={isSplit && Object.keys(splitBalanceErrors).length > 0}
              isUpdate={!!transaction}
              submitLabel={planPaid || planTotalOver ? st(planPaidArmed ? 'statementPlanConfirmAnyway' : 'statementPlanSaveAnyway') : undefined}
              onSaveAndCreateNew={!transaction ? () => {
                handleSubmit((data) => onSubmit(data, true), onInvalid)();
              } : undefined}
            />
          </form>
        </div>
      </div>
      {confirmingClose && <DiscardConfirm onKeep={() => setConfirmingClose(false)} onDiscard={onClose} />}
    </div>,
    document.body
  );
};

export default TransactionModal;
