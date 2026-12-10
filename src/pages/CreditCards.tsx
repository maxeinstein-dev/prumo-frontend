import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { consumeNewFlag } from "../utils/firstUse";
import { useSearchParams } from "react-router-dom";
import { useTransactions } from "../context/TransactionsContext";
import { useI18n } from "../context/I18nContext";
import { appLocale, percentLabel } from "../utils/locale";
import { makeCardsTx } from "../utils/cardsTexts";
import { useCurrency } from "../context/CurrencyContext";
import { PageHeader } from "../components/PageHeader";
import { formatCurrency, formatDateForAPI, parseDateFromAPI } from "../utils/format";
import {
  CreditCard,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  ClipboardCheck,
  Upload,
} from "lucide-react";
import { AccountActionsMenu } from "../components/AccountActionsMenu";
import { CreditCardCommitmentPanel, CreditCardStatementPanel } from "../components/credit-cards";
import { buildInvoiceStatement } from "../utils/invoiceStatement";
import {
  isSameMonth,
  format,
  isBefore,
  startOfMonth,
  subMonths,
  addMonths,
} from "date-fns";
import { ptBR as ptBRLocale } from "date-fns/locale/pt-BR";
import { enUS as enUSLocale } from "date-fns/locale/en-US";
import { es as esLocale } from "date-fns/locale/es";
import { fr as frLocale } from "date-fns/locale/fr";
import { ru as ruLocale } from "date-fns/locale/ru";
import { ja as jaLocale } from "date-fns/locale/ja";
import { zhCN as zhCNLocale } from "date-fns/locale/zh-CN";
import { arSA as arSALocale } from "date-fns/locale/ar-SA";
import { Transaction, Account } from "../types";
import { EmptyState } from "../components/EmptyState";
import { AccountsSkeleton } from "../components/PageSkeletons";
import { useToastContext } from "../context/ToastContext";
import { updateFailureMessage } from "../utils/transactionConflict";
import { effectiveClosingDay } from "../utils/closingDay";
import TransactionModal from "../components/TransactionModal";
import { CreditCardModal } from "../components/CreditCardModal";
import { PageButton } from "../components/PageButton";
import ConfirmModal from "../components/ConfirmModal";
import InstallmentDeleteModal from "../components/InstallmentDeleteModal";
import { useInstallmentDelete } from "../hooks/useInstallmentDelete";
import ImportHubDialog from "../components/ImportHubDialog";
import CardsNoticeStrip from "../components/credit-cards/CardsNoticeStrip";
import { shellText } from "../utils/shellTexts";
import { invoiceRowCategoryLabel } from "../utils/categoryLabel";
import CardOfxReviewDialog from "../components/CardOfxReviewDialog";
import DivideTransactionDialog from "../components/people/DivideTransactionDialog";
import { canWritePeople } from "../utils/people";
import { AccountType, TransactionType } from "../lib/enums";
import { TransactionActionsMenu } from "../components/TransactionActionsMenu";
import PayInvoiceDialog from "../components/credit-cards/PayInvoiceDialog";
import UndoPaymentDialog from "../components/credit-cards/UndoPaymentDialog";
import { coveredLabel, invoicePaymentRows, paymentSuggestion, previousOpenLine } from "../utils/invoicePayment";
import { cardLimitFigures } from "../utils/cardLimit";
import { useAppTx } from "../utils/appTexts";
import { defaultPayingAccountId, payingAccountOptions, previousOpenMonthKey } from "../utils/cardPayer";
import { MonthNavigator } from "../components/shared";
import {
  useCreditCardInvoice,
  useLoadMoreCreditCardInvoice,
  usePayCreditCardInvoice, 
  useUndoCreditCardPayment 
} from "../hooks/api/useTransactions";
import { useDefaultHousehold } from "../hooks/useDefaultHousehold";
import { useIsMobileShell } from "../hooks/useIsMobileShell";
import { useToday } from "../hooks/useToday";
import { useAccountsSummary } from "../hooks/api/useAccounts";
import { cardDebtLine, cardDebtOf, debtFigures, readCardDebt } from "../utils/moneyDefinitions";
import { homeTx } from "../utils/homeTexts";
import { monthOfDayKey } from "../utils/currentDay";
import { useSelectedMonth } from "../context/SelectedMonthContext";
import MobileCreditCards from "../components/credit-cards/MobileCreditCards";
import CardBankCheck from "../components/credit-cards/CardBankCheck";
import { addMonthKey, invoiceMemo, monthStartOf, openInvoiceMonthKey, openingInvoiceMonth } from "../utils/cardsMobile";

const CreditCards = () => {
  const {
    accounts,
    transactions,
    loading,
    deleteTransaction,
    deleteAccount,
    updateTransaction,
    customCategories,
  } = useTransactions();
  const { t, locale } = useI18n();
  const ax = useAppTx();
  const cx = makeCardsTx(t);
  const { baseCurrency } = useCurrency();
  const { success, error: showError } = useToastContext();
  const { householdId, household } = useDefaultHousehold();
  // P36: the card debt as the server defines it (parcels included, the invoice of the month apart), the same figures
  // Economias and Patrimônio show; absent on an older backend, and then the screen shows what it showed before.
  const accountsSummary = useAccountsSummary(householdId ?? '');
  const cardDebt = useMemo(() => readCardDebt(accountsSummary.data?.cardDebt), [accountsSummary.data]);
  // Dividing writes shares: EDITOR or more.
  const canSplitShares = canWritePeople(household);
  
  const payInvoiceMutation = usePayCreditCardInvoice();
  const undoPaymentMutation = useUndoCreditCardPayment();

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null
  );
  const [selectedMonth, setSelectedMonth] = useState(new Date());
  // Mobile shell (below 768 px): the month of the header chooses the invoice; the desktop keeps its own navigator.
  const isMobileShell = useIsMobileShell();
  const { monthKey: headerMonthKey, setMonthKey: setHeaderMonthKey } = useSelectedMonth();
  // The current day, used to tell the open invoice from the closed ones
  // (refreshed when the app comes back to the front; the card's opening month, already decided, is not re-decided).
  const todayIso = useToday();
  // The user chose a month by hand in this visit: from then on the rule does not pick the month of this visit.
  const manualMonthRef = useRef(false);
  // The header month this screen last wrote. Starts as the header at entry, so that is not read as a choice.
  const headerWrittenRef = useRef(headerMonthKey);
  // The header month at entry: given back when leaving, so the other screens are not left on the rule's month.
  const [headerAtEntry] = useState(headerMonthKey);
  // The card whose invoice the rule already decided for this visit.
  const [ruleAppliedFor, setRuleAppliedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!isMobileShell) return;
    if (headerMonthKey !== headerWrittenRef.current) manualMonthRef.current = true;
    setSelectedMonth(monthStartOf(headerMonthKey));
  }, [isMobileShell, headerMonthKey]);
  useEffect(() => {
    if (!isMobileShell) return undefined;
    return () => {
      if (!manualMonthRef.current) setHeaderMonthKey(headerAtEntry);
    };
  }, [isMobileShell, setHeaderMonthKey, headerAtEntry]);
  
  // Format month for API: "YYYY-MM"
  const selectedMonthKey = format(selectedMonth, "yyyy-MM");
  
  // Get invoice data from backend with pagination
  const { data: invoiceResponse, isLoading: invoiceLoading, isError: invoiceError, refetch: refetchInvoice } = useCreditCardInvoice({
    accountId: selectedAccountId,
    month: selectedMonthKey,
    householdId,
    limit: 25,
  });
  
  const invoiceData = invoiceResponse?.data;
  const invoicePagination = invoiceResponse?.pagination;
  
  const loadMoreInvoiceMutation = useLoadMoreCreditCardInvoice();
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isUndoModalOpen, setIsUndoModalOpen] = useState(false);
  // A dialog of one invoice never stays open on another: leaving the month or the card closes the pay and undo dialogs
  useEffect(() => {
    setIsPayModalOpen(false);
    setIsUndoModalOpen(false);
  }, [selectedAccountId, selectedMonthKey]);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  // "Revisar lançamentos sem comprovante" do cartão selecionado (a fila exige EDITOR ou mais).
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [sharingTransaction, setSharingTransaction] = useState<Transaction | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [viewingTransaction, setViewingTransaction] =
    useState<Transaction | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  // P41 L2: "Comece por aqui" opens the registration with ?new=1
  useEffect(() => {
    if (consumeNewFlag()) {
      setEditingAccount(null);
      setIsAccountModalOpen(true);
    }
  }, []);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{
    isOpen: boolean;
    transactionId: string | null;
  }>({
    isOpen: false,
    transactionId: null,
  });
  const [confirmDeleteAccountModal, setConfirmDeleteAccountModal] = useState<{
    isOpen: boolean;
    accountId: string | null;
  }>({
    isOpen: false,
    accountId: null,
  });
  const { target: installmentTarget, ask: askInstallmentDelete, close: closeInstallmentDelete, run: runInstallmentDelete, closedCounts: installmentClosedCounts } = useInstallmentDelete({ householdId, deleteOne: deleteTransaction });

  const currentLocale = useMemo(() => {
    switch (locale) {
      case "pt-BR":
        return ptBRLocale;
      case "es-ES":
        return esLocale;
      case "fr-FR":
        return frLocale;
      case "ru-RU":
        return ruLocale;
      case "ja-JP":
        return jaLocale;
      case "zh-CN":
        return zhCNLocale;
      case "ar-SA":
        return arSALocale;
      default:
        return enUSLocale;
    }
  }, [locale]);

  const creditCards = useMemo(() => {
    return accounts.filter((account) => account.type === AccountType.CREDIT);
  }, [accounts]);

  // Selecionar o cartão pedido na URL (?card=&month=, vindo de "Contas a pagar") ou, sem ele, o primeiro cartão
  const [searchParams] = useSearchParams();
  const cardParam = searchParams.get('card');
  const monthParam = searchParams.get('month');
  useEffect(() => {
    if (creditCards.length > 0 && !selectedAccountId) {
      const wanted = cardParam ? creditCards.find((acc) => acc.id === cardParam) : undefined;
      setSelectedAccountId((wanted ?? creditCards[0]).id || null);
    }
  }, [creditCards, selectedAccountId, cardParam]);

  // The accounts that can pay an invoice (never a card): the pay modal's choices
  const payingAccounts = useMemo(() => payingAccountOptions(accounts, selectedAccountId ?? undefined), [accounts, selectedAccountId]);
  const selectedAccount = useMemo(() => {
    return creditCards.find((acc) => acc.id === selectedAccountId);
  }, [creditCards, selectedAccountId]);

  // The debt lines of the desktop block (the mobile screen draws its own from the same figures): the invoice told is the
  // one of the current month, whatever month the header shows.
  const hx = homeTx(t);
  const debtMoney = (cents: number): string => formatCurrency(cents / 100, baseCurrency);
  const householdDebtLine = cardDebtLine(debtFigures(cardDebt, null), monthOfDayKey(todayIso), debtMoney, hx);
  const selectedCardDebtLine = selectedAccount?.id ? cardDebtLine(cardDebtOf(cardDebt, selectedAccount.id), monthOfDayKey(todayIso), debtMoney, hx) : null;

  // The closing day is also the best day to buy; without one it is the due day - 7.
  const effectiveClosing = effectiveClosingDay(selectedAccount);

  // Which invoice opens (pedido do usuário, item 31). The open one is the default; a closed one not paid comes first
  // (the oldest of the two before the open one). Only the state of those two earlier invoices is read.
  const openKey = selectedAccountId ? openInvoiceMonthKey(todayIso, effectiveClosing ?? null) : null;
  const earlierKey1 = openKey ? addMonthKey(openKey, -1) : "";
  const earlierKey2 = openKey ? addMonthKey(openKey, -2) : "";
  // A month in the link (?card=&month=) applies to the card it names, and wins over the rule.
  const urlMonthForCard =
    selectedAccountId && cardParam === selectedAccountId && monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)
      ? monthParam
      : null;
  const earlier1 = useCreditCardInvoice({ accountId: selectedAccountId, month: earlierKey1, householdId, limit: 1 });
  const earlier2 = useCreditCardInvoice({ accountId: selectedAccountId, month: earlierKey2, householdId, limit: 1 });
  const earlierReady = !earlier1.isPending && !earlier2.isPending;
  // The invoice the server says is due first (the one the Início shows): P41 L3, the same month on every screen. The
  // card waits for the summary to answer (or fail: an older server sends no month and the rule decides).
  const summaryReady = !accountsSummary.isPending || !householdId;
  const serverMonth = selectedAccountId ? cardDebt?.cards.find((c) => c.accountId === selectedAccountId)?.currentInvoiceMonth ?? null : null;
  const decision =
    selectedAccountId && openKey && (urlMonthForCard || (summaryReady && (serverMonth || earlierReady)))
      ? openingInvoiceMonth({
          today: todayIso,
          closingDay: effectiveClosing ?? null,
          urlMonth: urlMonthForCard,
          serverMonth,
          statusOf: (key) =>
            key === earlierKey1
              ? invoiceMemo(earlier1.data?.data)
              : key === earlierKey2
                ? invoiceMemo(earlier2.data?.data)
                : "unknown",
        })
      : null;
  const decidedKey = decision?.monthKey ?? null;
  // Applies the decision once per card and visit. A month the user already chose by hand is kept when the card changes.
  useEffect(() => {
    if (!selectedAccountId || ruleAppliedFor === selectedAccountId) return;
    if (manualMonthRef.current) {
      setRuleAppliedFor(selectedAccountId);
      return;
    }
    if (!decidedKey) return;
    setSelectedMonth(monthStartOf(decidedKey));
    if (isMobileShell) {
      headerWrittenRef.current = decidedKey;
      setHeaderMonthKey(decidedKey);
    }
    setRuleAppliedFor(selectedAccountId);
  }, [selectedAccountId, ruleAppliedFor, decidedKey, isMobileShell, setHeaderMonthKey]);
  // While the rule has not decided the card's month, the invoice shows as loading (no flash of the wrong month).
  const rulePending = !!selectedAccountId && ruleAppliedFor !== selectedAccountId && !manualMonthRef.current;
  const invoiceBusy = invoiceLoading || rulePending;


  // Helper function to convert backend transaction to frontend format
  // The category label of an invoice row: the translated system name or the name of the custom category. Kept apart
  // from the converter below, whose parameter is also called `t` (it used to pass the row itself as the translations
  // and no custom categories, so a custom category showed as its raw id).
  const invoiceCategoryLabel = useCallback(
    (categoryName: string | undefined): string => invoiceRowCategoryLabel(categoryName, t as unknown as Record<string, string>, customCategories),
    [t, customCategories],
  );

  const convertTransaction = useMemo(() => {
    return (t: { id: string; description: string; amount: number | string; categoryName?: string; type?: string; date: string | Date; paid: boolean; accountId?: string; recurringTransactionId?: string; attachmentUrl?: string; installmentId?: string; installmentNumber?: number; totalInstallments?: number }): Transaction | null => {
      // Use type from backend first, fallback to categoryName inference
      let transactionType: TransactionType;
      if (t.type === 'INCOME' || t.type === 'EXPENSE' || t.type === 'TRANSFER' || t.type === 'ALLOCATION') {
        transactionType = t.type as TransactionType;
      } else {
        // Fallback: infer from categoryName if type is not available
        const incomeCategories = ['SALARY', 'FREELANCE', 'INVESTMENTS', 'SALES', 'RENTAL_INCOME', 'OTHER_INCOME'];
        const isIncome = t.categoryName && incomeCategories.includes(t.categoryName);
        transactionType = isIncome ? TransactionType.INCOME : TransactionType.EXPENSE;
      }
      
      // Parse and validate date
      let parsedDate: Date;
      try {
        parsedDate = parseDateFromAPI(t.date);
        // Validate date
        if (isNaN(parsedDate.getTime())) {
          return null; // Skip invalid transactions
        }
      } catch (error) {
        return null; // Skip invalid transactions
      }
      
      return {
        id: t.id,
        description: t.description,
        amount: typeof t.amount === 'string' ? parseFloat(t.amount) : Number(t.amount),
        type: transactionType,
        category: invoiceCategoryLabel(t.categoryName),
        date: parsedDate,
        paid: t.paid,
        accountId: t.accountId,
        recurringTransactionId: t.recurringTransactionId,
        attachmentUrl: t.attachmentUrl,
        installmentId: t.installmentId,
        installmentNumber: t.installmentNumber,
        totalInstallments: t.totalInstallments,
        competenceMonth: (t as { competenceMonth?: string | null }).competenceMonth ?? null,
      };
    };
  }, [invoiceCategoryLabel]);

  // Use invoice transactions from backend
  // Convert backend format to frontend format
  const invoiceTransactions = useMemo(() => {
    if (!invoiceData?.invoiceTransactions) return [];
    return invoiceData.invoiceTransactions
      .map(convertTransaction)
      .filter((t): t is Transaction => t !== null); // Filter out null (invalid) transactions
  }, [invoiceData, convertTransaction]);

  // Use invoice stats from backend
  const invoiceStats = useMemo(() => {
    if (!invoiceData) {
      return {
        expenses: 0,
        incomes: 0,
        total: 0,
        previousBalance: 0,
        isPaid: false,
        paymentTransactions: [],
      };
    }
    
    // Convert payment transactions
    const paymentTransactions = (invoiceData.paymentTransactions || [])
      .map(convertTransaction)
      .filter((t): t is Transaction => t !== null); // Filter out null (invalid) transactions
    
    return {
      expenses: invoiceData.currentExpenses || 0,
      incomes: invoiceData.currentPayments || 0,
      total: invoiceData.total || 0,
      previousBalance: invoiceData.previousBalance || 0,
      isPaid: invoiceData.isPaid || false,
      paymentTransactions,
    };
  }, [invoiceData, convertTransaction]);

  // What the "Pagar fatura" modal pays: what is left of THIS invoice (never the debt of the whole card), and its payments.
  const paymentInfo = useMemo(() => paymentSuggestion(invoiceData), [invoiceData]);
  const paymentRows = useMemo(() => invoicePaymentRows(invoiceData), [invoiceData]);
  // The months whose payment covered this invoice when it has none of its own
  const coveredByMonths = (invoiceData as { coveredByMonths?: string[] } | undefined)?.coveredByMonths ?? [];

  // Statement view: invoice amount, open amount from earlier invoices, payments, debt, dates and forecast at closing
  const statementView = useMemo(() => buildInvoiceStatement(invoiceData), [invoiceData]);

  // Calcular fatura atual de cada cartão (para exibir nos cards de seleção)
  const creditCardsInvoices = useMemo(() => {
    const invoices: Record<string, number> = {};
    
    creditCards.forEach((card) => {
      const monthKey = `${selectedMonth.getFullYear()}-${selectedMonth.getMonth()}`;
      const technicalIdentifier = `invoice_pay:${card.id}:${monthKey}`;
      
      // Buscar transações do cartão no mês selecionado
      const cardTransactions = transactions.filter((t_item) => {
        // Validate date before using
        if (!t_item.date) return false;
        const transactionDate = t_item.date instanceof Date ? t_item.date : parseDateFromAPI(String(t_item.date));
        if (isNaN(transactionDate.getTime())) return false;
        
        const isCardTransaction =
          t_item.accountId === card.id &&
          isSameMonth(transactionDate, selectedMonth);
        const isPaymentTransaction =
          t_item.attachmentUrl === technicalIdentifier;
        return isCardTransaction || isPaymentTransaction;
      });
      
      // Calcular saldo anterior (dívida herdada do mês anterior)
      const previousMonth = subMonths(selectedMonth, 1);
      const previousMonthKey = `${previousMonth.getFullYear()}-${previousMonth.getMonth()}`;
      const previousMonthTechnicalIdentifier = `invoice_pay:${card.id}:${previousMonthKey}`;
      
      const previousMonthPayment = transactions.find(
        (t) => t.attachmentUrl === previousMonthTechnicalIdentifier
      );
      
      let previousBalance = 0;
      
      if (previousMonthPayment) {
        const monthStart = startOfMonth(selectedMonth);
        const previousMonthTransactions = transactions.filter((t_prev) => {
          if (!t_prev.date) return false;
          const transactionDate = t_prev.date instanceof Date ? t_prev.date : parseDateFromAPI(String(t_prev.date));
          if (isNaN(transactionDate.getTime())) return false;
          return t_prev.accountId === card.id && isBefore(transactionDate, monthStart);
        });
        
        const prevExpenses = previousMonthTransactions
          .filter((t_prev) => t_prev.type === TransactionType.EXPENSE)
          .reduce((sum, t_prev) => sum + t_prev.amount, 0);
        
        const prevIncomes = previousMonthTransactions
          .filter((t_prev) => t_prev.type === TransactionType.INCOME)
          .reduce((sum, t_prev) => sum + t_prev.amount, 0);
        
        const previousMonthInvoiceTotal = prevExpenses - prevIncomes;
        
        if (previousMonthPayment.amount < previousMonthInvoiceTotal) {
          previousBalance = Number((previousMonthInvoiceTotal - previousMonthPayment.amount).toFixed(2));
        }
      } else {
        const monthStart = startOfMonth(selectedMonth);
        const previousCardTransactions = transactions.filter((t_prev) => {
          if (!t_prev.date) return false;
          const transactionDate = t_prev.date instanceof Date ? t_prev.date : parseDateFromAPI(String(t_prev.date));
          if (isNaN(transactionDate.getTime())) return false;
          return t_prev.accountId === card.id && isBefore(transactionDate, monthStart);
        });

        const prevExpenses = previousCardTransactions
          .filter((t_prev) => t_prev.type === TransactionType.EXPENSE)
          .reduce((sum, t_prev) => sum + t_prev.amount, 0);

        const prevIncomes = previousCardTransactions
          .filter((t_prev) => t_prev.type === TransactionType.INCOME)
          .reduce((sum, t_prev) => sum + t_prev.amount, 0);

        previousBalance = Number((prevExpenses - prevIncomes).toFixed(2));
      }
      
      // Calcular despesas do mês atual (apenas compras no cartão, não pagamentos)
      const currentExpenses = cardTransactions
        .filter(
          (t_item) =>
            t_item.accountId === card.id && 
            t_item.type === TransactionType.EXPENSE &&
            !t_item.attachmentUrl // Excluir transações de pagamento
        )
        .reduce((sum, t_item) => sum + t_item.amount, 0);
      
      // Calcular pagamentos do mês atual
      const currentPayments = cardTransactions
        .filter((t_item) => t_item.attachmentUrl === technicalIdentifier)
        .reduce((sum, t_item) => sum + t_item.amount, 0);
      
      // Fatura total = saldo anterior + despesas do mês - pagamentos do mês
      const total = Number(
        (previousBalance + currentExpenses - currentPayments).toFixed(2)
      );
      
      invoices[card.id || ""] = Math.max(0, total);
    });
    
    return invoices;
  }, [creditCards, transactions, selectedMonth]);

  // Limit figures of one card (the same calculation for every card, so the carousel and the statement agree).
  const limitsOf = useCallback((accountId: string) => {
    // Buscar conta atualizada diretamente do array de accounts
    const currentAccount = accounts.find(acc => acc.id === accountId);
    if (!currentAccount) return null;
    return cardLimitFigures(accountId, currentAccount, transactions);
  }, [accounts, transactions]);

  const cardDetails = useMemo(() => (selectedAccountId ? limitsOf(selectedAccountId) : null), [selectedAccountId, limitsOf]);

  const handleMonthChange = (month: Date) => {
    manualMonthRef.current = true;
    setSelectedMonth(month);
  };

  // The earlier open invoices: a tap goes to the oldest one still open (the route says which), else to the previous month.
  const goToPreviousOpen = () => {
    manualMonthRef.current = true;
    const targetKey = previousOpenMonthKey(selectedMonthKey, (invoiceData as { oldestOpenMonth?: string | null } | undefined)?.oldestOpenMonth);
    setSelectedMonth(monthStartOf(targetKey));
    if (isMobileShell) setHeaderMonthKey(targetKey);
    setIsPayModalOpen(false);
  };

  const handleNewTransaction = () => {
    // Se não tiver cartão selecionado, seleciona o primeiro
    if (!selectedAccountId && creditCards.length > 0) {
      setSelectedAccountId(creditCards[0].id || null);
    }
    setEditingTransaction(null);
    setIsTransactionModalOpen(true);
  };

  const handleEditTransaction = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setIsTransactionModalOpen(true);
  };

  const handleMarkAsPaid = async (id: string, paid: boolean): Promise<void> => {
    const transaction = transactions.find(t => t.id === id);
    if (transaction) {
      try {
      await updateTransaction(id, { paid });
    } catch (err) {
      showError(updateFailureMessage(err));
    }
    }
  };

  const handleEditAccount = (account: Account) => {
    setEditingAccount(account);
    setIsAccountModalOpen(true);
  };

  const handleDeleteAccountClick = (accountId: string) => {
    setConfirmDeleteAccountModal({ isOpen: true, accountId });
  };

  const handleConfirmDeleteAccount = async (deleteTransactions = false) => {
    if (!confirmDeleteAccountModal.accountId) return;

    try {
      await deleteAccount(confirmDeleteAccountModal.accountId, deleteTransactions);
      success(t.accountDeleted);
      setConfirmDeleteAccountModal({ isOpen: false, accountId: null });
      setSelectedAccountId(null);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : t.errorDeletingAccount;
      showError(message);
    }
  };

  const handleDeleteClick = (e: React.MouseEvent, transaction: Transaction) => {
    e.stopPropagation();
    if (transaction.installmentId && (transaction.totalInstallments ?? 0) > 1) {
      askInstallmentDelete({
        id: transaction.id,
        description: transaction.description,
        amount: Number(transaction.amount) || 0,
        date: formatDateForAPI(transaction.date),
        accountId: transaction.accountId,
        installmentId: transaction.installmentId,
        installmentNumber: transaction.installmentNumber,
        totalInstallments: transaction.totalInstallments,
        closingDay: effectiveClosingDay(accounts.find((a) => a.id === transaction.accountId)),
      });
    } else {
      setConfirmDeleteModal({
        isOpen: true,
        transactionId: transaction.id || null,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteModal.transactionId) return;

    try {
      await deleteTransaction(confirmDeleteModal.transactionId);
      success(t.transactionDeleted);
      setConfirmDeleteModal({ isOpen: false, transactionId: null });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : t.errorDeletingTransaction;
      showError(message);
    }
  };

  const handlePayInvoiceClick = () => {
    setIsPayModalOpen(true);
  };

  // A second tap before the re-render (isPending only arrives after it) must not pay twice: the ref closes the gap.
  const payInFlight = useRef(false);
  const undoInFlight = useRef(false);

  const handlePayInvoice = async ({ sourceAccountId, amount }: { sourceAccountId: string; amount: number }) => {
    if (!selectedAccount || !sourceAccountId || amount <= 0) return;
    if (payInFlight.current || payInvoiceMutation.isPending) return;
    payInFlight.current = true;

    try {
      const monthName = format(selectedMonth, "MMMM", {
        locale: currentLocale,
      });
      const yearName = format(selectedMonth, "yyyy");
      const description = `${t.invoicePaymentDescription} - ${monthName}/${yearName}`;

      await payInvoiceMutation.mutateAsync({
        accountId: selectedAccount.id!,
        sourceAccountId,
        amount,
        month: selectedMonthKey,
        description,
        householdId: householdId || undefined,
      });

      success(t.invoicePaymentRecorded);
      setIsPayModalOpen(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t.errorPayingInvoice;
      showError(message);
    } finally {
      payInFlight.current = false;
    }
  };

  const handleUndoPayment = async (transactionId: string) => {
    if (!selectedAccount) return;
    if (undoInFlight.current || undoPaymentMutation.isPending) return;
    undoInFlight.current = true;

    try {
      // One payment at a time: the one the user chose (the most recent by default).
      if (!paymentRows.some((p) => p.id === transactionId)) {
        showError(t.errorUndoingPayment || cx('cardsPaymentNotFound'));
        return;
      }

      await undoPaymentMutation.mutateAsync({
        accountId: selectedAccount.id!,
        transactionId,
      });

      success(t.invoicePaymentUndone);
      setIsUndoModalOpen(false);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : t.errorUndoingPayment;
      showError(message);
    } finally {
      undoInFlight.current = false;
    }
  };

  const dialogs = (
    <>
  {/* Modal de Pagamento de Fatura */}
  {isPayModalOpen && (
    <PayInvoiceDialog
      monthLabel={`${format(selectedMonth, "MMMM", { locale: currentLocale })}/${format(selectedMonth, "yyyy")}`}
      suggestedAmount={paymentInfo.amount}
      previousOpenAmount={paymentInfo.previousOpen}
      onGoToPreviousOpen={goToPreviousOpen}
      accounts={payingAccounts}
      defaultAccountId={defaultPayingAccountId(selectedAccount, paymentRows, payingAccounts)}
      pending={payInvoiceMutation.isPending}
      onConfirm={handlePayInvoice}
      onClose={() => setIsPayModalOpen(false)}
    />
  )}

  {/* Modal de Desfazer Pagamento: um pagamento por vez */}
  {isUndoModalOpen && paymentRows.length > 0 && (
    <UndoPaymentDialog
      payments={paymentRows}
      pending={undoPaymentMutation.isPending}
      onConfirm={handleUndoPayment}
      onClose={() => setIsUndoModalOpen(false)}
    />
  )}

  {/* Modal de Transação */}
  {isTransactionModalOpen && selectedAccountId && (
    <TransactionModal
      transaction={editingTransaction || viewingTransaction}
      defaultAccountId={selectedAccountId}
      defaultPaid={false}
      onClose={() => {
        setIsTransactionModalOpen(false);
        setEditingTransaction(null);
        setViewingTransaction(null);
      }}
      readOnly={!!viewingTransaction}
    />
  )}

  {/* Importar (faturas OFX, extratos, planilha): o cartão selecionado vem preselecionado */}
  {isImportOpen && (
    <ImportHubDialog
      open={isImportOpen}
      onClose={() => setIsImportOpen(false)}
      householdId={householdId ?? undefined}
      defaultAccountId={selectedAccountId || null}
    />
  )}

  {/* Linhas da planilha do cartão sem par no OFX: manter, mover ou excluir */}
  {isReviewOpen && selectedAccountId && (
    <CardOfxReviewDialog
      open={isReviewOpen}
      onClose={() => setIsReviewOpen(false)}
      householdId={householdId ?? undefined}
      accountId={selectedAccountId}
    />
  )}

  {/* Dividir uma compra da fatura com pessoas */}
  {sharingTransaction?.id && (
    <DivideTransactionDialog
      open
      onClose={() => setSharingTransaction(null)}
      householdId={householdId ?? undefined}
      transaction={{ id: sharingTransaction.id, description: sharingTransaction.description, amount: sharingTransaction.amount, installmentNumber: sharingTransaction.installmentNumber, totalInstallments: sharingTransaction.totalInstallments }}
    />
  )}

  {/* Modal de Cartão de Crédito */}
  {isAccountModalOpen && (
    <CreditCardModal
      account={editingAccount}
      onClose={() => {
        setIsAccountModalOpen(false);
        setEditingAccount(null);
      }}
    />
  )}

  {/* Modal de Confirmação de Exclusão */}
  <ConfirmModal
    isOpen={confirmDeleteModal.isOpen}
    onClose={() =>
      setConfirmDeleteModal({ isOpen: false, transactionId: null })
    }
    onConfirm={handleConfirmDelete}
    title={t.delete}
    message={
      t.confirmDeleteTransaction ||
      cx('cardsConfirmDeleteTransaction')
    }
    variant="danger"
  />

  {/* Modal de Confirmação de Exclusão de Conta */}
  <ConfirmModal
    isOpen={confirmDeleteAccountModal.isOpen}
    onClose={() =>
      setConfirmDeleteAccountModal({ isOpen: false, accountId: null })
    }
    onConfirm={handleConfirmDeleteAccount}
    title={t.delete}
    message={
      t.confirmDeleteAccount || cx('cardsConfirmDeleteAccount')
    }
    variant="danger"
  />

  {/* Modal de Exclusão de Parcelas */}
  <InstallmentDeleteModal
    isOpen={installmentTarget !== null}
    onClose={closeInstallmentDelete}
    onDelete={(scope) => { void runInstallmentDelete(scope); }}
    description={installmentTarget?.description ?? ""}
    installmentNumber={installmentTarget?.installmentNumber}
    totalInstallments={installmentTarget?.totalInstallments}
    amount={installmentTarget?.amount ?? 0}
    closedCounts={installmentClosedCounts}
  />
    </>
  );

  if (isMobileShell) {
    const purchases = invoiceTransactions;
    const payerId = invoiceStats.paymentTransactions?.[0]?.accountId;
    return (
      <>
        <MobileCreditCards
          loading={loading}
          invoiceError={!!invoiceError && !invoiceData}
          onRetryInvoice={() => { void refetchInvoice(); }}
          cards={creditCards}
          cardDebt={cardDebt}
          selectedAccount={selectedAccount}
          onSelectCard={(id) => setSelectedAccountId(id)}
          limitsOf={limitsOf}
          effectiveClosing={effectiveClosing ?? null}
          statementView={statementView}
          invoiceLoading={invoiceBusy}
          invoiceTotal={paymentInfo.amount}
          isPaid={invoiceStats.isPaid}
          hasPayments={paymentRows.length > 0}
          previousOpenAmount={paymentInfo.previousOpen}
          coveredByMonths={coveredByMonths}
          onGoToPreviousOpen={goToPreviousOpen}
          paidWithName={payerId ? accounts.find((a) => a.id === payerId)?.name ?? null : null}
          monthName={format(selectedMonth, "MMMM", { locale: currentLocale })}
          purchases={purchases}
          purchasesCount={Number(invoicePagination?.total ?? purchases.length)}
          hasMorePurchases={!!invoicePagination?.hasMore}
          loadingMorePurchases={loadMoreInvoiceMutation.isPending}
          onLoadMorePurchases={async () => {
            if (invoicePagination?.nextCursor && selectedAccountId) {
              await loadMoreInvoiceMutation.mutateAsync({
                accountId: selectedAccountId,
                month: selectedMonthKey,
                householdId,
                limit: 25,
                cursor: invoicePagination.nextCursor,
              });
            }
          }}
          onPay={handlePayInvoiceClick}
          onUndoPayment={() => setIsUndoModalOpen(true)}
          onEditTransaction={handleEditTransaction}
          onDeleteTransaction={(item) => handleDeleteClick({ stopPropagation: () => {} } as React.MouseEvent, item)}
          onMarkAsPaid={handleMarkAsPaid}
          onViewTransaction={(item) => {
            setViewingTransaction(item);
            setEditingTransaction(null);
            setIsTransactionModalOpen(true);
          }}
          onSplitShares={canSplitShares ? setSharingTransaction : undefined}
          onNewCard={() => {
            setEditingAccount(null);
            setIsAccountModalOpen(true);
          }}
          onEditCard={handleEditAccount}
          onDeleteCard={(account) => handleDeleteAccountClick(account.id!)}
          onNewPurchase={handleNewTransaction}
          onImport={() => setIsImportOpen(true)}
          onReview={canSplitShares && selectedAccountId ? () => setIsReviewOpen(true) : undefined}
          householdId={householdId ?? undefined}
          baseCurrency={baseCurrency}
        />
        {dialogs}
      </>
    );
  }

  if (loading) return <AccountsSkeleton />;

  if (creditCards.length === 0) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
        <PageHeader
          title={t.creditCards}
          description={t.creditCardsDescription}
        />
        <EmptyState
          title={t.noCreditCards}
          description={t.creditCardsDescription}
          icon={CreditCard}
          action={{
            label: t.newCreditCard || cx('cardsAddCard'),
            onClick: () => {
              setEditingAccount(null);
              setIsAccountModalOpen(true);
            },
          }}
        />
        {isAccountModalOpen && (
          <CreditCardModal
            account={editingAccount}
            onClose={() => {
              setIsAccountModalOpen(false);
              setEditingAccount(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 space-y-6 dashboard-fade-in">
      <PageHeader title={t.creditCards} description={t.creditCardsDescription}>
        {canSplitShares && selectedAccountId && (
          <PageButton
            onClick={() => setIsReviewOpen(true)}
            variant="secondary"
            icon={ClipboardCheck}
            aria-label={cx('cardsReviewNoReceipt')}
            mobileLabel={cx('cardsReviewShort')}
          >
            {cx('cardsReviewNoReceiptButton')}
          </PageButton>
        )}
        {selectedAccountId && (
          <PageButton
            onClick={() => setIsImportOpen(true)}
            variant="secondary"
            icon={Upload}
            aria-label={shellText(t, 'shellCardImport')}
            mobileLabel={cx('cardsImportShort')}
          >
            {shellText(t, 'shellCardImport')}
          </PageButton>
        )}
        <PageButton
          onClick={handleNewTransaction}
          variant="primary"
          icon={Plus}
        >
          {t.newTransaction}
        </PageButton>
      </PageHeader>

      {/* P27 L9: the strip of L8 (bill or installments different from the bank's), also on desktop */}
      <CardsNoticeStrip selectedCardId={selectedAccountId} onOpen={(cardId) => setSelectedAccountId(cardId)} />

      {householdDebtLine && (
        <section aria-label={hx('cardsDebtTitle')} className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4" data-testid="cards-debt">
          <h2 className="text-sm font-light text-gray-500 dark:text-gray-400">{hx('cardsDebtTitle')}</h2>
          <p className="mt-1 text-sm font-light tabular-nums text-gray-900 dark:text-white" data-testid="cards-debt-total">{householdDebtLine}</p>
          {selectedCardDebtLine && creditCards.length > 1 && selectedAccount && (
            <p className="mt-1 text-xs font-light tabular-nums text-gray-500 dark:text-gray-400" data-testid="cards-debt-card">{selectedAccount.name}: {selectedCardDebtLine}</p>
          )}
        </section>
      )}

      {/* Seletor de Cartões */}
      <div className="flex overflow-x-auto pb-2 gap-4 scrollbar-hide">
        {creditCards.map((card) => {
          const tileDebt = card.id ? cardDebtOf(cardDebt, card.id) : null;
          return (
          <button
            key={card.id}
            onClick={() => setSelectedAccountId(card.id || null)}
            className={`flex-shrink-0 w-[200px] flex items-center p-4 rounded-lg border transition-all ${
              selectedAccountId === card.id
                ? "border-primary-500 dark:border-primary-500 bg-white dark:bg-gray-900"
                : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:opacity-80"
            }`}
          >
            <div
              className="p-2 rounded-lg mr-3"
              style={{
                backgroundColor: `${card.color || "#3b82f6"}20`,
                color: card.color || "#3b82f6",
              }}
            >
              <CreditCard className="h-5 w-5" />
            </div>
            <div className="text-left">
              <div className="text-sm font-light text-gray-900 dark:text-white">
                {card.name}
              </div>
              <div className="text-xs font-light text-gray-500 dark:text-gray-400">
                {formatCurrency(
                  // P36: the debt of the card as the server defines it (the same as the lines above and in Economias);
                  // without it (older backend) the statement panel's payload for the selected card, a client estimate for the others.
                  tileDebt
                    ? tileDebt.totalCents / 100
                    : card.id === selectedAccountId && statementView
                      ? statementView.debtTotal
                      : creditCardsInvoices[card.id || ""] || 0,
                  baseCurrency
                )}
              </div>
              <div className="text-[10px] font-light text-gray-400 dark:text-gray-500 mt-0.5">
                {t.cardStmtDebtTile || "Total debt"}{tileDebt ? "" : ` ${format(selectedMonth, "MMM", { locale: currentLocale })}`}
              </div>
            </div>
          </button>
          );
        })}

        {/* Botão para Adicionar Novo Cartão */}
        <button
          onClick={() => {
            setEditingAccount(null);
            setIsAccountModalOpen(true);
          }}
          className="flex-shrink-0 w-[200px] flex items-center p-4 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:opacity-80 transition-opacity group"
        >
          <div className="p-2 rounded-lg mr-3 bg-gray-50 dark:bg-gray-900 text-gray-400 group-hover:text-primary-500 transition-colors">
            <Plus className="h-5 w-5" />
          </div>
          <div className="text-left">
            <div className="text-sm font-light text-gray-500 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white">
              {t.creditCard}
            </div>
            <div className="text-xs font-light text-gray-400 dark:text-gray-500">{t.newCreditCard}</div>
          </div>
        </button>
      </div>

      {/* Quanto as próximas faturas do cartão selecionado já comprometem (parcelas, recorrências e renda esperada). */}
      {selectedAccountId && (
        <CreditCardCommitmentPanel
          householdId={householdId}
          accountId={selectedAccountId}
          baseCurrency={baseCurrency}
          className="mb-6"
        />
      )}

      {/* Conferência com o banco (Open Finance): só aparece para cartão vinculado. */}
      {selectedAccountId && <CardBankCheck accountId={selectedAccountId} className="mb-6" />}

      {selectedAccount && cardDetails ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Sidebar Stats (Limit Usage) - Agora primeiro no mobile (até 1280px) */}
          <div className="space-y-6 order-1 xl:order-2">
            <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-6">
              <div className="flex items-center justify-between mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
                <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">
                  {t.limitUsage}
                </h3>
                <AccountActionsMenu
                  account={selectedAccount}
                  onEdit={handleEditAccount}
                  onDelete={(account) => handleDeleteAccountClick(account.id!)}
                />
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="font-medium text-gray-500 dark:text-gray-300">
                      {t.usedLimit}
                    </span>
                    <span className="font-light text-gray-900 dark:text-white">
                      {percentLabel(cardDetails.usagePercent)}
                      {cardDetails.overLimit && <span className="ml-2 text-red-600 dark:text-red-400">{ax('appOverLimit')}</span>}
                    </span>
                  </div>
                  <div className="h-1 w-full bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        cardDetails.usagePercent > 90
                          ? "bg-red-500"
                          : cardDetails.usagePercent > 70
                          ? "bg-yellow-500"
                          : "bg-primary-500"
                      }`}
                      style={{
                        width: `${Math.min(100, cardDetails.usagePercent)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="p-4 border border-gray-100 dark:border-gray-800 rounded-lg">
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-2">
                      {t.availableLimit}
                    </div>
                    <div className="text-sm font-light text-green-500">
                      {formatCurrency(cardDetails.available, baseCurrency)}
                    </div>
                  </div>
                  <div className="p-4 border border-gray-100 dark:border-gray-800 rounded-lg">
                    <div className="text-xs font-medium text-gray-500 dark:text-gray-300 mb-2">
                      {t.totalLimit}
                    </div>
                    <div className="text-sm font-light text-gray-900 dark:text-white">
                      {formatCurrency(cardDetails.limit, baseCurrency)}
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-gray-100 dark:border-gray-800 space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-300">
                      <Clock className="h-4 w-4" />
                      {t.dueDay}
                    </div>
                    <span className="text-sm font-light text-gray-900 dark:text-white">
                      {selectedAccount.dueDay || "--"}
                    </span>
                  </div>

                  {effectiveClosing && (
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-300">
                        <Calendar className="h-4 w-4" />
                        {t.closingDay}
                      </div>
                      <span className="text-sm font-light text-gray-900 dark:text-white">
                        {effectiveClosing}
                      </span>
                    </div>
                  )}

                  {effectiveClosing && (
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-300">
                        <CheckCircle2 className="h-4 w-4" />
                        {t.bestDayToBuy}
                      </div>
                      <span className="text-sm font-light text-green-500">
                        {effectiveClosing}
                      </span>
                    </div>
                  )}
                </div>

                {/* Botão de Pagamento agora dentro do card */}
                <div className="pt-6 border-t border-gray-100 dark:border-gray-800">
                  {invoiceStats.isPaid && paymentRows.length === 0 ? (
                    <p className="text-sm font-light text-gray-500 dark:text-gray-400 text-center">{coveredLabel(coveredByMonths, cx, appLocale())}</p>
                  ) : invoiceStats.isPaid ? (
                    <button
                      onClick={() => setIsUndoModalOpen(true)}
                      className="w-full py-2.5 px-6 text-sm font-light tracking-tight text-red-500 border border-red-300 dark:border-red-700 rounded-md hover:opacity-80 transition-opacity flex items-center justify-center gap-2"
                    >
                      <AlertCircle className="h-5 w-5" />
                      {t.undoInvoicePayment}
                    </button>
                  ) : (
                    <button
                      onClick={handlePayInvoiceClick}
                      disabled={paymentInfo.amount <= 0}
                      className="w-full py-2.5 px-6 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                      {t.payInvoice}
                    </button>
                  )}
                  {/* A partial payment leaves the invoice open: it can still be undone, one payment at a time. */}
                  {!invoiceStats.isPaid && paymentRows.length > 0 && (
                    <button
                      onClick={() => setIsUndoModalOpen(true)}
                      className="mt-3 w-full py-2.5 px-6 text-sm font-light tracking-tight text-red-500 border border-red-300 dark:border-red-700 rounded-md hover:opacity-80 transition-opacity flex items-center justify-center gap-2"
                    >
                      <AlertCircle className="h-5 w-5" />
                      {t.undoInvoicePayment}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card Summary (Lista de Transações) - Segundo no mobile (até 1280px) */}
          <div className="xl:col-span-2 space-y-6 order-2 xl:order-1">
            <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg overflow-hidden">
              <div className="p-6 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {/* The month is shown once: the navigator is the title */}
                  <div className="flex flex-col">
                    <MonthNavigator
                      selectedMonth={selectedMonth}
                      onMonthChange={handleMonthChange}
                      locale={locale}
                    />
                    {effectiveClosing && (
                      <span className="text-xs text-primary-600 dark:text-primary-400 font-light mt-1 px-2">
                        {t.bestDayToBuy}:{" "}
                        {effectiveClosing}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-sm font-medium text-gray-500 dark:text-gray-300">
                    {t.invoice} (
                    {format(selectedMonth, "MMMM", { locale: currentLocale })})
                  </div>
                  <div className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">
                    {formatCurrency(statementView ? statementView.statementTotal : invoiceStats.total, baseCurrency)}
                  </div>
                  <div className="text-[10px] font-light text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                    {statementView?.dueLabel
                      ? `${t.dueDay} ${statementView.dueLabel}`
                      : `${t.dueDay} ${selectedAccount.dueDay}/${format(addMonths(selectedMonth, 1), "MM")}`}
                  </div>
                </div>
              </div>

              {paymentInfo.previousOpen > 0 && !invoiceBusy && (
                <div className="px-6 pt-4">
                  <button
                    type="button"
                    onClick={goToPreviousOpen}
                    className="text-sm font-light text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    {previousOpenLine(paymentInfo.previousOpen, cx)}: {formatCurrency(paymentInfo.previousOpen, baseCurrency)}
                  </button>
                </div>
              )}

              {statementView && !invoiceBusy && (
                <div className="px-6 pt-6">
                  <CreditCardStatementPanel
                    view={statementView}
                    monthName={format(selectedMonth, "MMMM", { locale: currentLocale })}
                    baseCurrency={baseCurrency}
                  />
                </div>
              )}

              <div className="p-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-light text-gray-500 dark:text-gray-400">
                    {t.creditCardTransactions}
                  </h3>
                  <span className="text-xs text-gray-500">
                    {invoiceTransactions.length} {t.items}
                  </span>
                </div>

                <div className="space-y-4">
                  {invoiceBusy ? (
                    <div className="space-y-4 animate-pulse">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="flex items-center justify-between p-3">
                          <div className="flex items-center gap-3 flex-1">
                            <div className="w-10 h-10 bg-gray-200 dark:bg-gray-700 rounded-lg"></div>
                            <div className="flex-1">
                              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 mb-2"></div>
                              <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
                            </div>
                          </div>
                          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {invoiceTransactions.length === 0 ? (
                        <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                          {t.noInvoiceTransactions}
                        </div>
                      ) : (
                        <>
                          {invoiceTransactions.map((t_item: Transaction) => {
                      // Identificar transação de pagamento de fatura
                      // Verificar se tem attachmentUrl que indica pagamento
                      const isPayment = !!t_item.attachmentUrl && t_item.attachmentUrl.startsWith('invoice_pay:');
                      return (
                        <div
                          key={t_item.id}
                          className="flex items-center justify-between group hover:bg-gray-50/50 dark:hover:bg-gray-900/50 p-3 xl:p-2 -mx-2 transition-colors border-b border-gray-100 dark:border-gray-800 last:border-0"
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-light text-gray-900 dark:text-white truncate mb-1">
                                {t_item.description}
                              </div>
                              <div className="text-xs font-light text-gray-500 dark:text-gray-400 flex items-center gap-2">
                                {(() => {
                                  try {
                                    const transactionDate = t_item.date instanceof Date ? t_item.date : parseDateFromAPI(String(t_item.date));
                                    if (isNaN(transactionDate.getTime())) return '';
                                    return format(transactionDate, "dd/MM");
                                  } catch {
                                    return '';
                                  }
                                })()} •{" "}
                                {t_item.category}
                                {t_item.installmentNumber && (
                                  <span className="text-gray-400 dark:text-gray-500">
                                    {t_item.installmentNumber}/{t_item.totalInstallments}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 xl:gap-2 ml-4">
                            <div
                              className={`text-base font-light whitespace-nowrap ${
                                isPayment
                                  ? "text-green-500"
                                  : "text-red-500"
                              }`}
                            >
                              {isPayment ? "-" : ""}
                              {formatCurrency(t_item.amount, baseCurrency)}
                            </div>

                            <TransactionActionsMenu
                              transaction={t_item}
                              onEdit={handleEditTransaction}
                              onDelete={(id: string) => {
                                const transaction = invoiceTransactions.find((t: Transaction) => t.id === id);
                                if (transaction) {
                                  handleDeleteClick({ stopPropagation: () => {} } as React.MouseEvent, transaction);
                                }
                              }}
                              onMarkAsPaid={handleMarkAsPaid}
                              onView={(transaction) => {
                                setViewingTransaction(transaction);
                                setEditingTransaction(null);
                                setIsTransactionModalOpen(true);
                              }}
                              onSplitShares={canSplitShares && !isPayment && t_item.type === TransactionType.EXPENSE ? setSharingTransaction : undefined}
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Load More Button */}
                    {invoicePagination?.hasMore && (
                      <div className="mt-6 text-center">
                        <PageButton
                          onClick={async () => {
                            if (invoicePagination.nextCursor && selectedAccountId) {
                              await loadMoreInvoiceMutation.mutateAsync({
                                accountId: selectedAccountId,
                                month: selectedMonthKey,
                                householdId,
                                limit: 25,
                                cursor: invoicePagination.nextCursor,
                              });
                            }
                          }}
                          variant="secondary"
                          disabled={loadMoreInvoiceMutation.isPending}
                        >
                          {loadMoreInvoiceMutation.isPending ? t.loading : cx('cardsLoadMore')}
                        </PageButton>
                        {invoicePagination.total && (
                          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                            Mostrando {invoiceTransactions.length} de {invoicePagination.total} transações
                          </p>
                        )}
                      </div>
                    )}
                      </>
                    )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : selectedAccountId && invoiceBusy ? (
        // Skeleton quando tem cartão selecionado mas está carregando fatura
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Sidebar Stats skeleton */}
          <div className="space-y-6 order-1 xl:order-2">
            <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-6 animate-pulse">
              <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-32 mb-6"></div>
              <div className="space-y-6">
                <div>
                  <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-24 mb-2"></div>
                  <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-32"></div>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                  <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                    <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-16 mb-2"></div>
                    <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
                  </div>
                  <div className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                    <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-16 mb-2"></div>
                    <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Lista de transações skeleton */}
          <div className="xl:col-span-2 space-y-6 order-2 xl:order-1">
            <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg overflow-hidden">
              <div className="p-6 border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-4">
                  <div className="h-5 w-5 bg-gray-200 dark:bg-gray-700 rounded"></div>
                  <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-32"></div>
                </div>
              </div>
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-24"></div>
                  <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-16"></div>
                </div>
                <div className="space-y-4">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex items-center justify-between p-3">
                      <div className="flex items-center gap-3 flex-1">
                        <div className="w-10 h-10 bg-gray-200 dark:bg-gray-700 rounded-lg"></div>
                        <div className="flex-1">
                          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 mb-2"></div>
                          <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
                        </div>
                      </div>
                      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {dialogs}
    </div>
  );
};

export default CreditCards;
