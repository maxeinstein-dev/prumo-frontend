import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { consumeNewFlag } from "../utils/firstUse";
import { useSearchParams } from "react-router-dom";
import { useTransactions } from "../context/TransactionsContext";
import { useI18n } from "../context/I18nContext";
import { makeCardsTx } from "../utils/cardsTexts";
import { useCurrency } from "../context/CurrencyContext";
import { formatDateForAPI, parseDateFromAPI } from "../utils/format";
import { buildInvoiceStatement } from "../utils/invoiceStatement";
import { format } from "date-fns";
import { ptBR as ptBRLocale } from "date-fns/locale/pt-BR";
import { enUS as enUSLocale } from "date-fns/locale/en-US";
import { es as esLocale } from "date-fns/locale/es";
import { fr as frLocale } from "date-fns/locale/fr";
import { ru as ruLocale } from "date-fns/locale/ru";
import { ja as jaLocale } from "date-fns/locale/ja";
import { zhCN as zhCNLocale } from "date-fns/locale/zh-CN";
import { arSA as arSALocale } from "date-fns/locale/ar-SA";
import { Transaction, Account } from "../types";
import { useToastContext } from "../context/ToastContext";
import { updateFailureMessage } from "../utils/transactionConflict";
import { getErrorMessage } from "../utils/apiError";
import { effectiveClosingDay } from "../utils/closingDay";
import TransactionModal from "../components/TransactionModal";
import { CreditCardModal } from "../components/CreditCardModal";
import ConfirmModal from "../components/ConfirmModal";
import InstallmentDeleteModal from "../components/InstallmentDeleteModal";
import RefundsDeleteModal from "../components/transactions/RefundsDeleteModal";
import { useInstallmentDelete } from "../hooks/useInstallmentDelete";
import ImportHubDialog from "../components/ImportHubDialog";
import { invoiceRowCategoryLabel } from "../utils/categoryLabel";
import CardOfxReviewDialog from "../components/CardOfxReviewDialog";
import DivideTransactionDialog from "../components/people/DivideTransactionDialog";
import { canWritePeople } from "../utils/people";
import { AccountType, TransactionType } from "../lib/enums";
import PayInvoiceDialog from "../components/credit-cards/PayInvoiceDialog";
import UndoPaymentDialog from "../components/credit-cards/UndoPaymentDialog";
import { invoicePaymentRows, paymentSuggestion } from "../utils/invoicePayment";
import { cardLimitFigures } from "../utils/cardLimit";
import { defaultPayingAccountId, payingAccountOptions, previousOpenMonthKey } from "../utils/cardPayer";
import {
  useCreditCardInvoice,
  useLoadMoreCreditCardInvoice,
  usePayCreditCardInvoice, 
  useUndoCreditCardPayment 
} from "../hooks/api/useTransactions";
import { useDefaultHousehold } from "../hooks/useDefaultHousehold";
import { useToday } from "../hooks/useToday";
import { useAccountsSummary } from "../hooks/api/useAccounts";
import { readCardDebt } from "../utils/moneyDefinitions";
import { useSelectedMonth } from "../context/SelectedMonthContext";
import MobileCreditCards from "../components/credit-cards/MobileCreditCards";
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
  // P47 #22: one screen at every width; the month of the header chooses the invoice.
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
    if (headerMonthKey !== headerWrittenRef.current) manualMonthRef.current = true;
    setSelectedMonth(monthStartOf(headerMonthKey));
  }, [headerMonthKey]);
  useEffect(() => {
    return () => {
      if (!manualMonthRef.current) setHeaderMonthKey(headerAtEntry);
    };
  }, [setHeaderMonthKey, headerAtEntry]);
  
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
  const { target: installmentTarget, ask: askInstallmentDelete, close: closeInstallmentDelete, run: runInstallmentDelete, closedCounts: installmentClosedCounts, refundsQuestion: installmentRefundsQuestion, answerRefunds: answerInstallmentRefunds, dismissRefunds: dismissInstallmentRefunds } = useInstallmentDelete({ householdId, deleteOne: deleteTransaction });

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
    headerWrittenRef.current = decidedKey;
    setHeaderMonthKey(decidedKey);
    setRuleAppliedFor(selectedAccountId);
  }, [selectedAccountId, ruleAppliedFor, decidedKey, setHeaderMonthKey]);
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
    return (t: { id: string; description: string; amount: number | string; categoryName?: string; type?: string; date: string | Date; paid: boolean; accountId?: string; recurringTransactionId?: string; attachmentUrl?: string; installmentId?: string; installmentNumber?: number; totalInstallments?: number; isRefund?: boolean | null }): Transaction | null => {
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
        // The server sends it on every invoice row; the row shows "estorno" from it (utils/cardCredit.ts)
        isRefund: t.isRefund === true,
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


  // Limit figures of one card (the same calculation for every card, so the carousel and the statement agree).
  const limitsOf = useCallback((accountId: string) => {
    // Buscar conta atualizada diretamente do array de accounts
    const currentAccount = accounts.find(acc => acc.id === accountId);
    if (!currentAccount) return null;
    return cardLimitFigures(accountId, currentAccount, transactions);
  }, [accounts, transactions]);



  // The earlier open invoices: a tap goes to the oldest one still open (the route says which), else to the previous month.
  const goToPreviousOpen = () => {
    manualMonthRef.current = true;
    const targetKey = previousOpenMonthKey(selectedMonthKey, (invoiceData as { oldestOpenMonth?: string | null } | undefined)?.oldestOpenMonth);
    setSelectedMonth(monthStartOf(targetKey));
    setHeaderMonthKey(targetKey);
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
      const message = getErrorMessage(err, t.errorDeletingAccount);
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
      const message = getErrorMessage(err, t.errorDeletingTransaction);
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
      const message = getErrorMessage(err, t.errorPayingInvoice);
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
      const message = getErrorMessage(err, t.errorUndoingPayment);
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
    hasRefunds={installmentTarget?.hasRefunds}
  />
  {/* P48 ticket 03: deleting installments with linked refunds asks what happens to them */}
  <RefundsDeleteModal
    count={installmentRefundsQuestion?.count ?? null}
    description={installmentRefundsQuestion?.target.description ?? ""}
    onChoose={(refunds) => void answerInstallmentRefunds(refunds)}
    onClose={dismissInstallmentRefunds}
  />
    </>
  );

  const purchases = invoiceTransactions;
  const payerId = invoiceStats.paymentTransactions?.[0]?.accountId;
  // P47 #22: from 768 px up the same screen sits in a centered column, like Gastos and the Fluxo
  return (
    <div className="mx-auto w-full max-w-2xl">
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
    </div>
  );
};

export default CreditCards;
