import { oneSidedTitle } from '../utils/captureSavings';
import { appTx } from '../utils/appTexts';
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { consumeNewFlag } from "../utils/firstUse";
import { useTransactions } from "../context/TransactionsContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import { useCommandMenu } from "../context/CommandMenuContext";
import { formatCurrency, parseDateFromAPI } from "../utils/format";
import { useTransactions as useTransactionsQuery, useLoadMoreTransactions } from "../hooks/api/useTransactions";
import { useDefaultHousehold } from "../hooks/useDefaultHousehold";
import { useAuthUser } from "../hooks/api/useAuth";
import { useHouseholdMembers } from "../hooks/api/useHouseholds";
import {
  Plus,
  Wallet,
  Circle,
  Briefcase,
  TrendingUp,
  ShoppingBag,
  Home,
  DollarSign,
  UtensilsCrossed,
  Car,
  House,
  Heart,
  GraduationCap,
  Film,
  Shirt,
  Zap,
  CreditCard,
  ShoppingCart,
  ShoppingBasket,
  Utensils,
  Droplet,
  Pill,
  MoreHorizontal,
  ArrowLeftRight,
  ChevronLeft,
} from "lucide-react";
import DeleteAccountModal from "../components/DeleteAccountModal";
import { AccountModal } from "../components/AccountModal";
import AdjustBalanceDialog from "../components/accounts/AdjustBalanceDialog";
import { TransactionList } from "../components/transactions/TransactionList";
import { AccountSelector, AccountSidebar } from "../components/accounts";
import { MonthNavigator } from "../components/shared";
import { Account, Transaction } from "../types";
import { PageHeader } from "../components/PageHeader";
import { PageButton } from "../components/PageButton";
import { AccountsSkeleton } from "../components/PageSkeletons";
import { getAccountBalance } from "../utils/accountBalance";
import TransactionModal from "../components/TransactionModal";
import ConfirmModal from "../components/ConfirmModal";
import { CategoryName, getCategoryDisplayName, TransactionType, getCategoryIconName } from "../lib/enums";
import { EmptyState } from "../components/EmptyState";
import { LoadFailureNotice } from "../components/LoadFailureNotice";
import { isLoadFailure } from "../utils/loadFailure";
import type React from "react";
import { useToastContext } from "../context/ToastContext";
import { updateFailureMessage } from "../utils/transactionConflict";
import { useConfirmReceipt } from "../hooks/useConfirmReceipt";
import { canWritePeople } from "../utils/people";

const Accounts = () => {
  const { error: showError } = useToastContext();
  const { accounts: allAccounts, deleteAccount, deleteTransaction, updateTransaction, loading, loadFailed, retryLoad, customCategories } = useTransactions();
  const { baseCurrency } = useCurrency();
  const { t, locale } = useI18n();
  // The transactions map below calls its item t; the category names need the translations under their own name.
  const translations = t as unknown as Record<string, string>;
  const { registerHandler, unregisterHandler } = useCommandMenu();
  const { householdId, household } = useDefaultHousehold();
  const confirmReceipt = useConfirmReceipt();
  const { data: currentUser } = useAuthUser();
  const { data: householdMembers } = useHouseholdMembers(householdId || '');

  // Filtrar contas bancárias e investimentos (excluir apenas cartões de crédito)
  const accounts = useMemo(() => {
    if (!allAccounts || !Array.isArray(allAccounts)) {
      return [];
    }
    return allAccounts.filter(
      (account) => account && account.type !== "CREDIT"
    );
  }, [allAccounts]);

  // P47 #17: one view at a time. Without ?account= the page lists the accounts; with it, the statement of that account
  // (the month close links there too). The account is in the address, so the back button of the phone returns to the list.
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const selectedAccountId = searchParams.get('account');
  const lastOpenedRef = useRef<string | null>(null);
  const setSelectedAccountId = useCallback((id: string | null) => {
    if (id) {
      lastOpenedRef.current = id;
      // opened from the list: "‹ Contas" goes back in the history instead of stacking the list again
      setSearchParams({ account: id }, { state: { fromList: true } });
    } else if ((location.state as { fromList?: boolean } | null)?.fromList) {
      navigate(-1);
    } else {
      setSearchParams({}, { replace: true });
    }
  }, [setSearchParams, navigate, location.state]);
  const [selectedMonth, setSelectedMonth] = useState(new Date());
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [viewingTransaction, setViewingTransaction] = useState<Transaction | null>(null);
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    account: Account | null;
  }>({
    isOpen: false,
    account: null,
  });
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{
    isOpen: boolean;
    transactionId: string | null;
  }>({
    isOpen: false,
    transactionId: null,
  });
  const [adjustAccountId, setAdjustAccountId] = useState<string | null>(null);
  const adjustAccount = adjustAccountId ? allAccounts?.find((a) => a.id === adjustAccountId) : undefined;

  // P41 L2: "Comece por aqui" opens the registration with ?new=1
  useEffect(() => {
    if (consumeNewFlag()) {
      setEditingAccount(null);
      setIsModalOpen(true);
    }
  }, []);


  // An account that is gone (deleted, another household) goes back to the list
  useEffect(() => {
    if (selectedAccountId && accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
      setSearchParams({}, { replace: true });
    }
  }, [accounts, selectedAccountId, setSearchParams]);

  const selectedAccount = useMemo(() => {
    return accounts.find((acc) => acc.id === selectedAccountId);
  }, [accounts, selectedAccountId]);

  // P47 #17: the focus follows the view: the title of the account when it opens, its row when the list comes back
  const accountOpen = !!selectedAccount;
  useEffect(() => {
    if (accountOpen) {
      document.querySelector<HTMLElement>('[data-testid="account-title"]')?.focus();
    } else if (lastOpenedRef.current) {
      const id = lastOpenedRef.current;
      [...document.querySelectorAll<HTMLElement>('[data-testid="account-row"]')].find((row) => row.dataset.account === id)?.focus();
    }
  }, [accountOpen]);

  // Check if user is the owner of an account
  const isAccountOwner = useMemo(() => {
    if (!selectedAccount || !currentUser) return true; // Default to true if no account or user
    // If account is shared (isPersonal === true), check if current user is the owner
    if ((selectedAccount as any).isPersonal && (selectedAccount as any).accountOwnerId) {
      return (selectedAccount as any).accountOwnerId === currentUser.id;
    }
    // For household accounts, user is owner (can edit/delete)
    return true;
  }, [selectedAccount, currentUser]);

  // Get account owner info for display
  const accountOwnerInfo = useMemo(() => {
    if (!selectedAccount || !(selectedAccount as any).isPersonal || !(selectedAccount as any).accountOwnerId || !householdMembers) return null;
    const ownerMember = householdMembers.find(m => m.userId === (selectedAccount as any).accountOwnerId);
    return ownerMember?.user ? {
      name: ownerMember.user.displayName || ownerMember.user.email?.split('@')[0] || appTx('appAccUserFallback'),
      email: ownerMember.user.email || '',
    } : null;
  }, [selectedAccount, householdMembers]);

  // Build query params for transactions
  const transactionsQuery = useMemo(() => {
    const monthStart = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 1);
    const monthEnd = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 0);
    
    return {
      // nothing is fetched while the list of accounts is on the screen (or for an account that is not in it)
      householdId: selectedAccount ? householdId : undefined,
      accountId: selectedAccountId || undefined,
      startDate: monthStart,
      endDate: monthEnd,
      limit: 25,
    };
  }, [householdId, selectedAccountId, selectedAccount, selectedMonth]);

  // Fetch transactions with pagination
  const { data: transactionsData, isLoading: transactionsLoading, isError: transactionsError, refetch: refetchTransactions } = useTransactionsQuery(transactionsQuery);
  const transactionsFailed = isLoadFailure({ isError: transactionsError, data: transactionsData });
  const loadMoreMutation = useLoadMoreTransactions();

  // Convert backend transactions to frontend format
  const transactions = useMemo(() => {
    if (!transactionsData?.data) return [];
    return transactionsData.data
      .map((t: any): Transaction | null => {
        // Check if it's a transfer or allocation
        if (t.type === 'TRANSFER' || t.type === 'ALLOCATION') {
          let parsedDate: Date;
          try {
            parsedDate = parseDateFromAPI(t.date);
            if (isNaN(parsedDate.getTime())) {
              return null;
            }
          } catch {
            return null;
          }
          
          let categoryName: CategoryName | string;
          if (t.categoryName) {
            categoryName = t.categoryName; // Can be CategoryName enum or "CUSTOM:uuid"
          } else {
            categoryName = t.type === 'TRANSFER' ? CategoryName.TRANSFER : CategoryName.ALLOCATION;
          }
          
          return {
            id: t.id,
            description: t.description,
            amount: typeof t.amount === 'string' ? parseFloat(t.amount) : Number(t.amount),
            type: t.type === 'TRANSFER' ? TransactionType.TRANSFER : TransactionType.ALLOCATION,
            category: getCategoryDisplayName(categoryName, translations, customCategories),
            date: parsedDate,
            paid: t.paid,
            accountId: t.accountId,
            fromAccountId: t.fromAccountId,
            toAccountId: t.toAccountId,
            relatedEntityId: t.relatedEntityId,
            recurringTransactionId: t.recurringTransactionId,
            attachmentUrl: t.attachmentUrl,
            installmentId: t.installmentId,
            installmentNumber: t.installmentNumber,
            totalInstallments: t.totalInstallments,
            competenceMonth: (t as { competenceMonth?: string | null }).competenceMonth ?? null,
            notes: t.notes,
            accountAmount: typeof t.accountAmount === 'number' ? t.accountAmount : undefined,
          };
        }
        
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
        
        let parsedDate: Date;
        try {
          parsedDate = parseDateFromAPI(t.date);
          if (isNaN(parsedDate.getTime())) {
            return null;
          }
        } catch {
          return null;
        }
        
        return {
          id: t.id,
          description: t.description,
          amount: typeof t.amount === 'string' ? parseFloat(t.amount) : Number(t.amount),
          type: transactionType,
          category: t.categoryName ? getCategoryDisplayName(t.categoryName as CategoryName, translations, customCategories) : '',
          date: parsedDate,
          paid: t.paid,
          accountId: t.accountId,
          fromAccountId: t.fromAccountId,
          toAccountId: t.toAccountId,
          relatedEntityId: t.relatedEntityId,
          recurringTransactionId: t.recurringTransactionId,
          attachmentUrl: t.attachmentUrl,
          installmentId: t.installmentId,
          installmentNumber: t.installmentNumber,
          totalInstallments: t.totalInstallments,
          competenceMonth: (t as { competenceMonth?: string | null }).competenceMonth ?? null,
          notes: t.notes,
          accountAmount: typeof t.accountAmount === 'number' ? t.accountAmount : undefined,
        };
      })
      .filter((t): t is Transaction => t !== null);
  }, [transactionsData, customCategories, translations]);

  // Helper function to get icon component for category
  const getCategoryIcon = useCallback((categoryName: string | undefined, customCategories?: Array<{ id: string; name: string; icon?: string | null }>) => {
    if (!categoryName) return Circle;
    const iconName = getCategoryIconName(categoryName, customCategories);
    const iconMap: Record<string, React.ComponentType<any>> = {
      Wallet, Briefcase, TrendingUp, ShoppingBag, Home, DollarSign,
      UtensilsCrossed, Car, House, Heart, GraduationCap, Film, Shirt,
      Zap, CreditCard, ShoppingCart, ShoppingBasket, Utensils, Droplet, Pill, MoreHorizontal, Circle,
      ArrowLeftRight
    };
    return iconMap[iconName] || Circle;
  }, []);

  // Format transaction description
  const formatTransactionDescription = useCallback((transaction: Transaction): string => {
    const oneSided = oneSidedTitle(transaction);
    if (oneSided) return oneSided;
    if (transaction.type === TransactionType.TRANSFER) {
      const transferLabel = t.categoryTRANSFER;
      let accountNames = '';
      
      if (transaction.fromAccountId && transaction.toAccountId) {
        const fromAccount = accounts.find(a => a.id === transaction.fromAccountId);
        const toAccount = accounts.find(a => a.id === transaction.toAccountId);
        if (fromAccount && toAccount) {
          accountNames = `${fromAccount.name} → ${toAccount.name}`;
        }
      }
      
      if (!accountNames) {
        const desc = transaction.description || '';
        const cleanDesc = desc.replace(/^(?:Transfer|Transferência|Movimentação\s+Financeira):\s*/i, '').trim();
        if (cleanDesc) {
          accountNames = cleanDesc;
        }
      }
      
      if (accountNames) {
        const cleanNames = accountNames.replace(/^(?:Transfer|Transferência|Movimentação\s+Financeira):\s*/i, '').trim();
        return `${transferLabel}: ${cleanNames}`;
      }
      return `${transferLabel}:`;
    }
    
    if (transaction.type === TransactionType.ALLOCATION) {
      const allocationLabel = t.categoryALLOCATION;
      let accountNames = '';
      
      if (transaction.relatedEntityId && transaction.accountId) {
        const account = accounts.find(a => a.id === transaction.accountId);
        const creditCard = accounts.find(a => a.id === transaction.relatedEntityId);
        if (account && creditCard) {
          const isDeallocation = transaction.amount < 0;
          if (isDeallocation) {
            accountNames = `${creditCard.name} → ${account.name}`;
          } else {
            accountNames = `${account.name} → ${creditCard.name}`;
          }
        }
      }
      
      if (!accountNames) {
        const desc = transaction.description || '';
        const cleanDesc = desc.replace(/^(?:Allocation|Deallocation|Alocar\s+Saldo|Desalocar\s+Saldo|Alocação):\s*/i, '').trim();
        const arrowMatch = cleanDesc.match(/(.+?)\s*→\s*(.+)/);
        if (arrowMatch) {
          accountNames = `${arrowMatch[1].trim()} → ${arrowMatch[2].trim()}`;
        } else if (cleanDesc) {
          accountNames = cleanDesc;
        }
      }
      
      if (accountNames) {
        const cleanNames = accountNames.replace(/^(?:Allocation|Deallocation|Alocar\s+Saldo|Desalocar\s+Saldo|Alocação):\s*/i, '').trim();
        return `${allocationLabel}: ${cleanNames}`;
      }
      return `${allocationLabel}:`;
    }
    
    return transaction.description || t.noDescription;
  }, [accounts, t]);

  // Check if transaction is shared and user participated
  const isTransactionSharedAndUserParticipated = useCallback((_transaction: Transaction): boolean => {
    // For Accounts page, we don't need to check for shared transactions
    return false;
  }, []);

  // Get date key for grouping
  const getDateKey = useCallback((date: Date): string => {
    try {
      const d = date instanceof Date ? date : (typeof date === 'string' ? parseDateFromAPI(date) : new Date(date));
      if (isNaN(d.getTime())) {
        const fallback = new Date();
        const year = fallback.getFullYear();
        const month = String(fallback.getMonth() + 1).padStart(2, '0');
        const day = String(fallback.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch (error) {
      const fallback = new Date();
      const year = fallback.getFullYear();
      const month = String(fallback.getMonth() + 1).padStart(2, '0');
      const day = String(fallback.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  }, []);

  // Group transactions by date
  const groupedTransactions = useMemo(() => {
    const groups: { [key: string]: Transaction[] } = {};
    
    const validTransactions = transactions.filter(transaction => {
      if (!transaction.date) return false;
      const date = transaction.date instanceof Date ? transaction.date : (typeof transaction.date === 'string' ? parseDateFromAPI(transaction.date) : new Date(transaction.date));
      return !isNaN(date.getTime());
    });
    
    validTransactions.forEach(transaction => {
      const dateKey = getDateKey(transaction.date);
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(transaction);
    });

    Object.keys(groups).forEach(key => {
      groups[key].sort((a, b) => {
        const dateA = a.date instanceof Date ? a.date : new Date(a.date);
        const dateB = b.date instanceof Date ? b.date : new Date(b.date);
        return dateB.getTime() - dateA.getTime();
      });
    });

    return Object.entries(groups)
      .sort(([keyA], [keyB]) => keyB.localeCompare(keyA))
      .map(([dateKey, transactions]) => {
        try {
          const date = parseDateFromAPI(dateKey);
          if (isNaN(date.getTime())) {
            return null;
          }
          return {
            dateKey,
            date,
            transactions
          };
        } catch (error) {
          return null;
        }
      })
      .filter((group): group is { dateKey: string; date: Date; transactions: Transaction[] } => group !== null);
  }, [transactions, getDateKey]);

  // Handle load more
  const handleLoadMore = useCallback(async () => {
    if (loadMoreMutation.isPending) {
      return;
    }
    
    if (!transactionsData?.pagination?.nextCursor) {
      return;
    }
    
    const nextCursor = transactionsData.pagination.nextCursor;
    
    const params: any = {
      ...transactionsQuery,
      cursor: nextCursor,
    };
    
    try {
      await loadMoreMutation.mutateAsync(params);
    } catch (error) {
      console.error('[Accounts] Erro ao carregar mais transações:', error); // pt-data: log de console de desenvolvedor, o usuário não vê
    }
  }, [
    transactionsData?.pagination?.nextCursor,
    transactionsQuery,
    loadMoreMutation,
  ]);

  useEffect(() => {
    const handleNewAccount = () => {
      setEditingAccount(null);
      setIsModalOpen(true);
    };

    registerHandler("newAccount", handleNewAccount);

    const handleTriggerCommand = (event: CustomEvent) => {
      if (event.detail?.handlerKey === "newAccount") {
        handleNewAccount();
      }
    };

    window.addEventListener(
      "triggerCommandHandler",
      handleTriggerCommand as EventListener
    );

    return () => {
      unregisterHandler("newAccount");
      window.removeEventListener(
        "triggerCommandHandler",
        handleTriggerCommand as EventListener
      );
    };
  }, [registerHandler, unregisterHandler]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isModalOpen) {
          setIsModalOpen(false);
          setEditingAccount(null);
        }
      }
    };
    if (isModalOpen) {
      window.addEventListener("keydown", handleEscape);
      return () => window.removeEventListener("keydown", handleEscape);
    }
  }, [isModalOpen]);

  useEffect(() => {
    if (!isModalOpen) return;
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, [isModalOpen]);

  // Calculate account balances (commented out - not currently used)
  // const accountBalances = useMemo(() => {
  //   const balances: Record<string, number> = {};
  //   accounts.forEach((account) => {
  //     const accountBalance = getAccountBalance(account);
  //     balances[account.id || ""] = accountBalance.totalBalance;
  //   });
  //   return balances;
  // }, [accounts]);

  const totalBalance = useMemo(() => {
    return accounts.reduce((sum, account) => {
      if (account.type === "CREDIT") {
        return sum;
      }
      const balances = getAccountBalance(account);
      return sum + balances.availableBalance;
    }, 0);
  }, [accounts]);

  const handleDelete = (account: Account) => {
    setDeleteModal({ isOpen: true, account });
  };

  const handleConfirmDelete = async (deleteTransactions: boolean) => {
    if (deleteModal.account?.id) {
      await deleteAccount(deleteModal.account.id, deleteTransactions);
      setDeleteModal({ isOpen: false, account: null });
      if (deleteModal.account.id === selectedAccountId) {
        setSelectedAccountId(null);
      }
    }
  };

  const handleDeleteClick = (e: React.MouseEvent, transaction: Transaction) => {
    e.stopPropagation();
    setConfirmDeleteModal({
      isOpen: true,
      transactionId: transaction.id || null,
    });
  };

  const handleConfirmDeleteTransaction = async () => {
    if (!confirmDeleteModal.transactionId) return;
    try {
      await deleteTransaction(confirmDeleteModal.transactionId);
      setConfirmDeleteModal({ isOpen: false, transactionId: null });
    } catch (err: unknown) {
      // Error deleting transaction
    }
  };

  const handleEditTransaction = (transaction: Transaction) => {
    // A transfer with only one side has no form: the one of transfers asks for both accounts
    if (oneSidedTitle(transaction)) {
      setViewingTransaction(transaction);
      setEditingTransaction(null);
      setIsTransactionModalOpen(true);
      return;
    }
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

  const handleMonthChange = (month: Date) => setSelectedMonth(month);

  if (loading) {
    return <AccountsSkeleton />;
  }

  // The accounts request failed and there is nothing to show: not "no accounts" (that would invite creating a duplicate).
  if (accounts.length === 0 && loadFailed.accounts) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
        <PageHeader title={t.accounts} description={t.accountsDescription} />
        <LoadFailureNotice onRetry={retryLoad} />
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
        <PageHeader title={t.accounts} description={t.accountsDescription}>
          <PageButton
            onClick={() => {
              setEditingAccount(null);
              setIsModalOpen(true);
            }}
            variant="primary"
            icon={Plus}
            aria-label={t.newAccount}
          >
            {t.newAccount}
          </PageButton>
        </PageHeader>
        <EmptyState
          title={t.noAccounts}
          description={t.accountsDescription}
          icon={Wallet}
          action={{
            label: t.newAccount,
            onClick: () => {
              setEditingAccount(null);
              setIsModalOpen(true);
            },
          }}
        />
        {isModalOpen && (
          <AccountModal
            account={editingAccount}
            onClose={() => {
              setIsModalOpen(false);
              setEditingAccount(null);
            }}
          />
        )}
      </div>
    );
  }

  const selectedAccountBalance = selectedAccount
    ? getAccountBalance(selectedAccount)
    : null;

  return (
    <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
      <div className="mx-auto max-w-2xl space-y-6">
      {!selectedAccount ? (
        <>
          <PageHeader title={t.accounts} description={t.accountsDescription} />

          {/* P47 #17: the total, then the accounts, one balance each; the statement opens with a tap */}
          <section className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-4" aria-labelledby="accounts-total-label">
            <p id="accounts-total-label" className="text-sm font-medium text-gray-500 dark:text-gray-300">{t.totalAvailableBalance}</p>
            <p className={`mt-1 text-3xl font-light tracking-tight tabular-nums ${totalBalance >= 0 ? "text-green-500" : "text-red-500"}`}>
              {formatCurrency(totalBalance, baseCurrency)}
            </p>
          </section>

          <AccountSelector
            accounts={accounts}
            selectedAccountId={selectedAccountId}
            onSelectAccount={setSelectedAccountId}
            onAddAccount={() => {
              setEditingAccount(null);
              setIsModalOpen(true);
            }}
            baseCurrency={baseCurrency}
            selectedMonth={selectedMonth}
            householdMembers={householdMembers}
            currentUserId={currentUser?.id}
            t={t as unknown as Record<string, string>} // Translations only holds strings; it just lacks the index signature
          />
        </>
      ) : (
        <>
          <button
            type="button"
            data-testid="accounts-back"
            onClick={() => setSelectedAccountId(null)}
            className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-primary-600 dark:text-primary-400"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t.accounts}
          </button>

          {selectedAccountBalance && (
            <AccountSidebar
              account={selectedAccount}
              accountBalance={selectedAccountBalance}
              baseCurrency={baseCurrency}
              accountOwnerInfo={accountOwnerInfo}
              isAccountOwner={isAccountOwner}
              onEdit={(account) => {
                setEditingAccount(account);
                setIsModalOpen(true);
              }}
              onDelete={handleDelete}
              onAdjustBalance={(account) => setAdjustAccountId(account.id ?? null)}
              t={t as unknown as Record<string, string>} // Translations only holds strings; it just lacks the index signature
            />
          )}

          <section aria-label={t.transactions} className="space-y-4">
            {/* The month is shown once: the navigator is the title */}
            <MonthNavigator selectedMonth={selectedMonth} onMonthChange={handleMonthChange} locale={locale} />
            {transactionsFailed && transactions.length === 0 ? (
              <LoadFailureNotice onRetry={() => void refetchTransactions()} />
            ) : transactionsLoading && transactions.length === 0 ? (
              <div className="space-y-4 animate-pulse" role="status">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center justify-between p-3">
                    <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
                    <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
                  </div>
                ))}
              </div>
            ) : (
              <TransactionList
                groupedTransactions={groupedTransactions}
                accounts={accounts}
                baseCurrency={baseCurrency}
                customCategories={customCategories}
                onEdit={handleEditTransaction}
                onDelete={(id: string) => {
                  const t = transactions.find((tr) => tr.id === id);
                  if (t) {
                    handleDeleteClick({ stopPropagation: () => {} } as React.MouseEvent, t);
                  }
                }}
                onMarkAsPaid={handleMarkAsPaid}
                onConfirm={canWritePeople(household) ? confirmReceipt.request : undefined}
                onView={(transaction) => {
                  setViewingTransaction(transaction);
                  setEditingTransaction(null);
                  setIsTransactionModalOpen(true);
                }}
                formatTransactionDescription={formatTransactionDescription}
                getCategoryIcon={getCategoryIcon}
                isTransactionSharedAndUserParticipated={isTransactionSharedAndUserParticipated}
                hasMore={transactionsData?.pagination?.hasMore || false}
                isLoadingMore={loadMoreMutation.isPending}
                onLoadMore={handleLoadMore}
                t={t as unknown as Record<string, string>} // Translations only holds strings; it just lacks the index signature
              />
            )}
          </section>
        </>
      )}
      </div>

      <DeleteAccountModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, account: null })}
        onConfirm={handleConfirmDelete}
        accountName={deleteModal.account?.name || ""}
      />

      {isModalOpen && (
        <AccountModal
          account={editingAccount}
          onClose={() => {
            setIsModalOpen(false);
            setEditingAccount(null);
          }}
        />
      )}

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

      <AdjustBalanceDialog
        open={adjustAccountId !== null}
        onClose={() => setAdjustAccountId(null)}
        accountId={adjustAccountId}
        accountName={adjustAccount?.name ?? ""}
        currentBalance={getAccountBalance(adjustAccount).totalBalance}
      />

      <ConfirmModal
        isOpen={confirmDeleteModal.isOpen}
        onClose={() =>
          setConfirmDeleteModal({ isOpen: false, transactionId: null })
        }
        onConfirm={handleConfirmDeleteTransaction}
        title={t.delete}
        message={
          t.confirmDeleteTransaction
        }
        variant="danger"
      />

      {confirmReceipt.dialog}
    </div>
  );
};

export default Accounts;
