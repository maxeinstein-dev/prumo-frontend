import { oneSidedTitle } from '../utils/captureSavings';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { consumeNewFlag } from '../utils/firstUse';
import type React from 'react';
import { useTransactions as useTransactionsContext } from '../context/TransactionsContext';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import { useSearchParams } from 'react-router-dom';
import { formatCurrency, formatDate, formatDateForAPI, parseDateFromAPI } from '../utils/format';
import { useTransactions, useLoadMoreTransactions } from '../hooks/api/useTransactions';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useAuthUser } from '../hooks/api/useAuth';
import { useHouseholds } from '../hooks/api/useHouseholds';
import { type DateRange } from '../components/DateRangePicker';
import { CategoryType } from '../lib/enums';
import { 
  Wallet, Briefcase, TrendingUp, ShoppingBag, Home, DollarSign,
  UtensilsCrossed, Car, House, Heart, GraduationCap, Film, Shirt,
  Zap, CreditCard, ShoppingCart, ShoppingBasket, Utensils, Droplet, Pill, MoreHorizontal, Circle,
  ArrowLeftRight
} from 'lucide-react';
import TransactionModal, { type TransactionModalPrefill } from '../components/TransactionModal';
import { apiClient } from '../utils/api';
import type { Transaction as StoredTransaction } from '../hooks/api/useTransactions';
import DivideTransactionDialog from '../components/people/DivideTransactionDialog';
import { canWritePeople } from '../utils/people';
import { isLoadFailure } from '../utils/loadFailure';
import ConfirmModal from '../components/ConfirmModal';
import InstallmentDeleteModal from '../components/InstallmentDeleteModal';
import { useInstallmentDelete } from '../hooks/useInstallmentDelete';
import { describeInstallment } from '../utils/installmentScreens';
import { effectiveClosingDay } from '../utils/closingDay';
import { Transaction } from '../types';
import { CategoryName, getCategoryIconName, getCategoryDisplayName, TransactionType } from '../lib/enums';
import { DueToConfirmPanel } from '../components/transactions';
import { useConfirmReceipt } from '../hooks/useConfirmReceipt';
import { useToastContext } from '../context/ToastContext';
import { updateFailureMessage } from '../utils/transactionConflict';
import { useSelectedMonth } from '../context/SelectedMonthContext';
import { statementText } from '../utils/statementTexts';
import { rowAccountOrPayer } from '../utils/payerExpense';
import { extratoPeriod, dayKeyOf, dayLabel, groupByDay, signedAmount, matchesShortFilter, filterByAccount, listTotal, type ShortFilter, extratoRowMeta } from '../utils/extratoMobile';
import MobileCaptureBox from '../components/transactions/MobileCaptureBox';
import MobileExtrato, { type ExtratoDayView } from '../components/transactions/MobileExtrato';
import { AccountType } from '../lib/enums';
import MobileRowActions from '../components/transactions/MobileRowActions';
import { rowActions, type RowAction } from '../utils/extratoMobile';
import { cardCreditKind, cardCreditLabel } from '../utils/cardCredit';
import { canRefund, hasLinkedRefunds, refundFieldsOf, refundPrefill, refundSeal, refundSealText, refundsCountOfDeleteRefusal, type RefundsOnDelete } from '../utils/refundLink';
import RefundsDeleteModal from '../components/transactions/RefundsDeleteModal';
import { getErrorMessage } from '../utils/apiError';
import { useUpdateTransaction } from '../hooks/api/useTransactions';
import { confirmCopy, isConfirmable } from '../utils/confirmReceipt';
import { normalizeDecimalText } from '../utils/locale';

// Helper function to get icon component for category (supports enum or CUSTOM:uuid)
const getCategoryIcon = (categoryName: string | undefined, customCategories?: { id: string; name: string; icon?: string | null }[]) => {
  if (!categoryName) return Circle;
  const iconName = getCategoryIconName(categoryName, customCategories);
  const iconMap: Record<string, React.ComponentType<any>> = {
    Wallet, Briefcase, TrendingUp, ShoppingBag, Home, DollarSign,
    UtensilsCrossed, Car, House, Heart, GraduationCap, Film, Shirt,
    Zap, CreditCard, ShoppingCart, ShoppingBasket, Utensils, Droplet, Pill, MoreHorizontal, Circle,
    ArrowLeftRight
  };
  
  return iconMap[iconName] || Circle;
};

const Transactions = () => {
  const { error: showError, success: showSuccess } = useToastContext();
  // P48 ticket 02: "Desligar da compra" in the detail of a refund (PATCH refundOfTransactionId: null)
  const updateEntry = useUpdateTransaction();
  const { exportToCSV, accounts, deleteTransaction, updateTransaction, customCategories } = useTransactionsContext();
  const { baseCurrency } = useCurrency();
  const { t, locale } = useI18n();
  const { householdId, household } = useDefaultHousehold();
  // Dividing writes shares: EDITOR or more.
  const canSplitShares = canWritePeople(household);
  const { data: authUser } = useAuthUser();
  const { data: households } = useHouseholds();
  const [searchParams, setSearchParams] = useSearchParams();
  const confirmReceipt = useConfirmReceipt();
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [viewingTransaction, setViewingTransaction] = useState<Transaction | null>(null);
  const [sharingTransaction, setSharingTransaction] = useState<Transaction | null>(null);
  // P48 ticket 01: the form of a refund opened from a purchase ("Estornar")
  const [refundForm, setRefundForm] = useState<TransactionModalPrefill | null>(null);
  // P48 ticket 02: deleting a purchase with linked refunds asks what happens to them
  const [refundsDelete, setRefundsDelete] = useState<{ id: string; description: string; count: number } | null>(null);

  // P41 L2: "Comece por aqui" opens the registration with ?new=1
  useEffect(() => {
    if (consumeNewFlag()) {
      setEditingTransaction(null);
      setIsModalOpen(true);
    }
  }, []);
  const [searchInput, setSearchInput] = useState<string>(''); // Input value (updates immediately)
  const [searchTerm, setSearchTerm] = useState<string>(''); // Debounced value (used in query)
  const [dateRange, setDateRange] = useState<DateRange>({ startDate: null, endDate: null }); // Applied date range (used in query)
  const [tempDateRange, setTempDateRange] = useState<DateRange>({ startDate: null, endDate: null }); // Temporary date range (while user is selecting)
  // cursor não é mais necessário no estado - é gerenciado pelo React Query cache
  const [activeTab, setActiveTab] = useState<'transactions' | 'scheduled'>('transactions');
  // P47 #24: one screen at every width; the header's month is the period when no other is set.
  const { monthKey } = useSelectedMonth();
  const [cardOnly, setCardOnly] = useState<boolean>(false);
  // P41 L3: the account filter of the mobile Extrato ('all' = every account).
  const [accountFilter, setAccountFilter] = useState<string>('all');
  // P47 #24: choosing a month in the header leaves "Próximos" (which reads no month), so the header never looks stuck
  useEffect(() => {
    setActiveTab('transactions');
  }, [monthKey]);
  // The row whose actions sheet is open (mobile only).
  const [rowMenu, setRowMenu] = useState<Transaction | null>(null);
  
  // Inicializar filtro de tipo a partir dos query params
  const getInitialTypeFilter = () => {
    const typeParam = searchParams.get('type');
    // Aceitar tanto valores do enum quanto valores em português (para compatibilidade)
    if (typeParam === TransactionType.INCOME || typeParam === 'receita' || typeParam?.toLowerCase() === 'income') {
      return TransactionType.INCOME;
    }
    if (typeParam === TransactionType.EXPENSE || typeParam === 'despesa' || typeParam?.toLowerCase() === 'expense') {
      return TransactionType.EXPENSE;
    }
    return 'todos';
  };
  
  const [typeFilter, setTypeFilter] = useState<string>(getInitialTypeFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [paidFilter, setPaidFilter] = useState<string>('todos');
  
  // Resetar filtro de categoria quando o idioma mudar (para evitar incompatibilidade)
  useEffect(() => {
    setCategoryFilter('todas');
  }, [locale]);
  
  // Build query params for API
  // Note: cursor is NOT included here - it's only used in loadMore mutation
  // The search that counts: what was typed (after the pause of the search), without the spaces around it
  const typedSearch = searchTerm.trim();
  const transactionsQuery = useMemo(() => {
    const params: any = {
      householdId,
      limit: 25,
      // cursor is NOT included here - it's only used in loadMore mutation
      ...(typedSearch && { search: typedSearch }),
      ...(typeFilter !== 'todos' && { type: typeFilter === TransactionType.INCOME ? CategoryType.INCOME : CategoryType.EXPENSE }),
      ...(categoryFilter && categoryFilter !== 'todas' && categoryFilter !== '' && { categoryName: categoryFilter }),
      // P47 #24: the same period at both widths: "Próximos", else a range of "Filtros", else the month of the header
      ...extratoPeriod({ upcoming: activeTab === 'scheduled', searching: !!typedSearch, range: dateRange, monthKey, today: new Date() }),
    };
    return params;
  }, [householdId, dateRange, typedSearch, typeFilter, categoryFilter, activeTab, monthKey]);
  
  // Fetch transactions with pagination
  const { data: transactionsData, isLoading: transactionsLoading, isError: transactionsError, refetch: refetchTransactions } = useTransactions(transactionsQuery);
  // A failed request with nothing to show is a failure, not "no transactions".
  const transactionsFailed = isLoadFailure({ isError: transactionsError, data: transactionsData });
  const loadMoreMutation = useLoadMoreTransactions();
  
  // Memoizar função de carregar mais para evitar re-renders desnecessários
  const handleLoadMore = useCallback(async () => {
    // Verificar se já está carregando ou se não há mais dados
    if (loadMoreMutation.isPending) {
      return;
    }
    
    if (!transactionsData?.pagination?.nextCursor) {
      return;
    }
    
    const nextCursor = transactionsData.pagination.nextCursor;
    
    // Usar os mesmos parâmetros da query original, apenas adicionando o cursor
    // Isso garante que a query key corresponda exatamente
    const params: any = {
      ...transactionsQuery,
      cursor: nextCursor,
    };
    
    try {
      await loadMoreMutation.mutateAsync(params);
    } catch (error) {
      console.error('[Transactions] Failed to load more transactions:', error);
    }
  }, [
    transactionsData?.pagination?.nextCursor,
    transactionsQuery,
    loadMoreMutation,
  ]);
  
  // Convert backend transactions to frontend format
  const transactions = useMemo(() => {
    if (!transactionsData?.data) return [];
    return transactionsData.data
      .map((raw: { id: string; description: string; amount: number | string; categoryName?: string; type?: string; date: string | Date; paid: boolean; accountId?: string; fromAccountId?: string; toAccountId?: string; relatedEntityId?: string; recurringTransactionId?: string; attachmentUrl?: string; installmentId?: string; installmentNumber?: number; totalInstallments?: number; notes?: string; sourceRef?: string | null; paidByPerson?: { id: string; name: string } | null; isSplit?: boolean; splits?: Array<{ userId: string; amount: number | string; accountId?: string }> }): Transaction | null => {
        // Check if it's a transfer or allocation - these should not appear in income/expense calculations
        if (raw.type === 'TRANSFER' || raw.type === 'ALLOCATION') {
          // Parse and validate date
          let parsedDate: Date;
          try {
            parsedDate = parseDateFromAPI(raw.date);
            if (isNaN(parsedDate.getTime())) {
              return null;
            }
          } catch (error) {
            return null;
          }
          
          // For transfers and allocations, use the categoryName from backend (should be TRANSFER or ALLOCATION)
          let categoryName: CategoryName;
          if (raw.categoryName) {
            categoryName = raw.categoryName as CategoryName;
          } else {
            // Legacy fallback: infer from type
            categoryName = raw.type === 'TRANSFER' ? CategoryName.TRANSFER : CategoryName.ALLOCATION;
          }
          
          return {
            id: raw.id,
            description: raw.description,
            amount: typeof raw.amount === 'string' ? parseFloat(raw.amount) : Number(raw.amount),
            type: raw.type === 'TRANSFER' ? TransactionType.TRANSFER : TransactionType.ALLOCATION,
            category: getCategoryDisplayName(categoryName as string, t as unknown as Record<string, string>, customCategories),
            categoryName: categoryName as string,
            date: parsedDate,
            paid: raw.paid,
            accountId: raw.accountId,
            fromAccountId: raw.fromAccountId,
            toAccountId: raw.toAccountId,
            relatedEntityId: raw.relatedEntityId,
            recurringTransactionId: raw.recurringTransactionId,
            attachmentUrl: raw.attachmentUrl,
            installmentId: raw.installmentId,
            installmentNumber: raw.installmentNumber,
            totalInstallments: raw.totalInstallments,
            competenceMonth: (raw as { competenceMonth?: string | null }).competenceMonth ?? null,
            notes: raw.notes,
            isSplit: (raw as any).isSplit || false,
            splits: (raw as any).splits ? (raw as any).splits.map((split: any) => ({
              userId: split.userId,
              amount: typeof split.amount === 'number' ? split.amount : Number(split.amount),
              accountId: split.accountId || undefined,
            })) : undefined,
          };
        }

        // Use type from backend first, fallback to categoryName inference
        let transactionType: TransactionType;
        if (raw.type === 'INCOME' || raw.type === 'EXPENSE' || raw.type === 'TRANSFER' || raw.type === 'ALLOCATION') {
          transactionType = raw.type as TransactionType;
        } else {
          // Fallback: infer from categoryName if type is not available
          const incomeCategories = ['SALARY', 'FREELANCE', 'INVESTMENTS', 'SALES', 'RENTAL_INCOME', 'OTHER_INCOME'];
          const isIncome = raw.categoryName && incomeCategories.includes(raw.categoryName);
          transactionType = isIncome ? TransactionType.INCOME : TransactionType.EXPENSE;
        }

        let parsedDate: Date;
        try {
          parsedDate = parseDateFromAPI(raw.date);
          if (isNaN(parsedDate.getTime())) return null;
        } catch {
          return null;
        }

        const catName = raw.categoryName || 'OTHER_EXPENSES';
        return {
          id: raw.id,
          description: raw.description,
          amount: typeof raw.amount === 'string' ? parseFloat(raw.amount) : Number(raw.amount),
          type: transactionType,
          category: getCategoryDisplayName(catName, t as unknown as Record<string, string>, customCategories),
          categoryName: catName,
          date: parsedDate,
          paid: raw.paid,
          accountId: raw.accountId,
          fromAccountId: raw.fromAccountId,
          toAccountId: raw.toAccountId,
          relatedEntityId: raw.relatedEntityId,
          recurringTransactionId: raw.recurringTransactionId,
          attachmentUrl: raw.attachmentUrl,
          installmentId: raw.installmentId,
          installmentNumber: raw.installmentNumber,
          totalInstallments: raw.totalInstallments,
          competenceMonth: (raw as { competenceMonth?: string | null }).competenceMonth ?? null,
          notes: raw.notes,
          sourceRef: raw.sourceRef ?? null,
          // P48 ticket 01: the refund mark (the edit form keeps it), the link and what is left to refund
          ...refundFieldsOf(raw as Parameters<typeof refundFieldsOf>[0]),
          paidByPersonId: raw.paidByPerson?.id,
          paidByPersonName: raw.paidByPerson?.name,
          isSplit: (raw as any).isSplit || false,
          splits: (raw as any).splits ? (raw as any).splits.map((split: any) => ({
            userId: split.userId,
            amount: typeof split.amount === 'number' ? split.amount : Number(split.amount),
            accountId: split.accountId || undefined,
          })) : undefined,
        };
      })
      .filter((row): row is Transaction => row !== null);
  }, [transactionsData, customCategories, t]);
  
  const loading = transactionsLoading;
  
  // Debounce do search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
      // Reset cache quando search muda - o React Query vai fazer nova query sem cursor
    }, 300); // 300ms delay

    return () => clearTimeout(timer);
  }, [searchInput]);

  // Atualizar filtro quando os query params mudarem (vindo de navegação externa)
  useEffect(() => {
    const typeParam = searchParams.get('type');
    // Aceitar tanto valores do enum quanto valores em português (para compatibilidade)
    if (typeParam === TransactionType.INCOME || typeParam === 'receita' || typeParam?.toLowerCase() === 'income') {
      setTypeFilter(TransactionType.INCOME);
    } else if (typeParam === TransactionType.EXPENSE || typeParam === 'despesa' || typeParam?.toLowerCase() === 'expense') {
      setTypeFilter(TransactionType.EXPENSE);
    } else if (!typeParam && searchParams.has('type')) {
      // Se há query param 'type' mas é vazio, reseta para 'todos'
      setTypeFilter('todos');
    }

    // ?paid=pending|paid (vindo do Fechamento do mês) abre a lista já filtrada
    const paidParam = searchParams.get('paid');
    if (paidParam === 'pending' || paidParam === 'paid') setPaidFilter(paidParam);

    // Ler datas dos query params (formato ISO: YYYY-MM-DD)
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    
    // Só atualizar se houver pelo menos uma data nos query params
    if (startDateParam || endDateParam) {
      try {
        const newDateRange: DateRange = {
          startDate: startDateParam ? new Date(startDateParam + 'T00:00:00') : null,
          endDate: endDateParam ? new Date(endDateParam + 'T23:59:59') : null,
        };
        // Validar se as datas são válidas
        if ((!startDateParam || !isNaN(newDateRange.startDate!.getTime())) && 
            (!endDateParam || !isNaN(newDateRange.endDate!.getTime()))) {
          setDateRange(newDateRange);
          setTempDateRange(newDateRange);
        }
      } catch (error) {
        // Ignorar erros de parsing de data
        console.error('Failed to parse the dates of the query params:', error);
      }
    }
  }, [searchParams]);
  
  // Atualizar query params quando o filtro mudar manualmente
  const handleTypeFilterChange = (value: string) => {
    setTypeFilter(value);
    if (value === TransactionType.INCOME || value === TransactionType.EXPENSE) {
      setSearchParams({ type: value }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };
  const [confirmModal, setConfirmModal] = useState<{ isOpen: boolean; transactionId: string | null }>({
    isOpen: false,
    transactionId: null,
  });

  useEffect(() => {
    const handleNewTransaction = () => {
      setEditingTransaction(null);
      setIsModalOpen(true);
    };
    // P47 #23: Ctrl+K "Nova transação" is the "+" of the shell (one sheet on every screen); this page keeps only the
    // event of the first use, which opens its own form with the type chosen there

    // Escuta eventos do onboarding
    const handleTriggerCommand = (event: CustomEvent) => {
      if (event.detail?.handlerKey === 'newTransaction') {
        handleNewTransaction();
        // Verifica se há um tipo de transação pendente no sessionStorage
        const pendingType = sessionStorage.getItem('pendingTransactionType');
        if (pendingType && (pendingType === TransactionType.INCOME || pendingType === TransactionType.EXPENSE)) {
          sessionStorage.removeItem('pendingTransactionType');
          // Define o tipo no modal através de um evento customizado
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('setTransactionType', { detail: { type: pendingType } }));
          }, 100);
        }
      }
    };
    
    window.addEventListener('triggerCommandHandler', handleTriggerCommand as EventListener);
    
    // Verifica se há um tipo de transação pendente no sessionStorage ao carregar a página
    const pendingType = sessionStorage.getItem('pendingTransactionType');
    if (pendingType && (pendingType === TransactionType.INCOME || pendingType === TransactionType.EXPENSE)) {
      sessionStorage.removeItem('pendingTransactionType');
      // Aguarda um pouco para garantir que o modal está pronto
      setTimeout(() => {
        handleNewTransaction();
        // Define o tipo no modal através de um evento customizado
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('setTransactionType', { detail: { type: pendingType } }));
        }, 100);
      }, 100);
    }
    
    return () => {
      window.removeEventListener('triggerCommandHandler', handleTriggerCommand as EventListener);
    };
  }, []);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(transaction => {
      // Busca expandida - busca em todos os campos visíveis no card
      // Usa searchInput para filtro local imediato (não espera debounce)
      // Nota: A busca ainda é feita no frontend porque o backend só busca em description e notes
      const searchValue = searchInput || searchTerm; // Usa input se houver, senão usa o termo com debounce
      if (searchValue) {
        const searchLower = searchValue.toLowerCase().trim();
        const descriptionMatch = transaction.description?.toLowerCase().includes(searchLower) || false;
        const categoryMatch = transaction.category?.toLowerCase().includes(searchLower) || false;
        // Busca no tipo traduzido
        const typeLabel = transaction.type === TransactionType.INCOME 
          ? t.income 
          : transaction.type === TransactionType.TRANSFER || transaction.type === TransactionType.ALLOCATION
          ? t.operation
          : t.expense;
        const typeMatch = typeLabel.toLowerCase().includes(searchLower);
        
        // Busca por valor numérico (mais robusta)
        let amountMatch = false;
        if (searchLower.match(/[\d.,]/)) {
          // Remove caracteres não numéricos exceto ponto e vírgula
          const numericSearch = searchLower.replace(/[^\d.,]/g, '');
          if (numericSearch) {
            // Lê no formato do idioma (dinheiro: 1.000,50 ou 1,000.50) e normaliza para ponto decimal
            const normalizedSearch = normalizeDecimalText(numericSearch, undefined, true) ?? '';
            const searchAmount = parseFloat(normalizedSearch);
            
            if (!isNaN(searchAmount) && isFinite(searchAmount)) {
              // Busca no valor absoluto da transação
              const transactionAmount = Math.abs(transaction.amount || 0);
              // Compara valores (com tolerância para diferenças de formatação)
              amountMatch = Math.abs(transactionAmount - searchAmount) < 0.01 ||
                           transactionAmount.toString().includes(normalizedSearch) ||
                           transactionAmount.toString().includes(numericSearch);
            }
          }
        }
        
        // Busca no valor formatado da moeda (fallback)
        if (!amountMatch) {
          const amountFormatted = formatCurrency(Math.abs(transaction.amount || 0), baseCurrency);
          amountMatch = amountFormatted.toLowerCase().includes(searchLower) || 
                       amountFormatted.replace(/[^\d,.-]/g, '').includes(searchLower);
        }
        
        // Busca na data formatada
        const dateFormatted = formatDate(transaction.date);
        const dateMatch = dateFormatted.toLowerCase().includes(searchLower);
        
        const matchesSearch = descriptionMatch || categoryMatch || typeMatch || amountMatch || dateMatch;
        if (!matchesSearch) return false;
      }
      
      // Filtro de tipo ainda é feito no frontend porque pode haver TRANSFER/ALLOCATION que não são filtrados pelo backend quando typeFilter é 'todos'
      const matchesType = typeFilter === 'todos' || transaction.type === typeFilter;
      
      // Filtro de categoria agora é feito no backend, então não precisa filtrar aqui
      // Mas mantemos a verificação para garantir compatibilidade
      
      // Filtro de paid ainda é feito no frontend (backend não suporta ainda)
      const matchesPaid = 
        paidFilter === 'todos' || 
        (paidFilter === 'paid' && transaction.paid !== false) || 
        (paidFilter === 'pending' && transaction.paid === false);
      return matchesType && matchesPaid;
    });
  }, [transactions, searchInput, searchTerm, typeFilter, paidFilter, baseCurrency, t]);

  // Determine personal household (oldest by createdAt)
  const personalHouseholdId = useMemo(() => {
    if (!households || households.length === 0) return null;
    const sorted = [...households].sort((a, b) => {
      const dateA = new Date(a.createdAt || a.joinedAt || 0).getTime();
      const dateB = new Date(b.createdAt || b.joinedAt || 0).getTime();
      return dateA - dateB; // Oldest first
    });
    return sorted[0]?.id || null;
  }, [households]);

  // Check if current household is personal household
  const isPersonalHousehold = useMemo(() => {
    return personalHouseholdId !== null && householdId === personalHouseholdId;
  }, [personalHouseholdId, householdId]);

  // Helper function to check if transaction is shared and user participated
  const isTransactionSharedAndUserParticipated = useCallback((transaction: Transaction): boolean => {
    if (!isPersonalHousehold) return false; // Only check when in personal household
    if (!transaction.isSplit || !transaction.splits || transaction.splits.length === 0) return false;
    if (!authUser?.id) return false;
    // Check if current user has a split in this transaction
    return transaction.splits.some(split => split.userId === authUser.id);
  }, [isPersonalHousehold, authUser?.id]);

  const handleEdit = (transaction: Transaction): void => {
    // Prevent editing shared transactions when in personal household
    // A transfer with only one side has no form: the one of transfers asks for both accounts
    if (oneSidedTitle(transaction) || isTransactionSharedAndUserParticipated(transaction)) {
      // Show view mode instead
      setViewingTransaction(transaction);
      setEditingTransaction(null);
      setIsModalOpen(true);
      return;
    }
    setEditingTransaction(transaction);
    setIsModalOpen(true);
  };

  const { target: installmentTarget, ask: askInstallmentDelete, close: closeInstallmentDelete, run: runInstallmentDelete, closedCounts: installmentClosedCounts, refundsQuestion: installmentRefundsQuestion, answerRefunds: answerInstallmentRefunds, dismissRefunds: dismissInstallmentRefunds } = useInstallmentDelete({ householdId, deleteOne: deleteTransaction });

  const handleDelete = (id: string): void => {
    const transaction = transactions.find(t => t.id === id);
    // Prevent deleting shared transactions when in personal household
    if (transaction && isTransactionSharedAndUserParticipated(transaction)) {
      return; // Do nothing - menu should be disabled, but add safety check
    }
    // A purchase in installments asks what to delete (only this, this and the following, all) and names the installment
    if (transaction?.installmentId && (transaction.totalInstallments ?? 0) > 1) {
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
        hasRefunds: hasLinkedRefunds(transaction),
      });
      return;
    }
    // P48 ticket 02: a purchase with linked refunds asks whether they go too (the detail says how many there are)
    if (transaction && hasLinkedRefunds(transaction)) {
      void askRefundsDelete(id, transaction.description);
      return;
    }
    setConfirmModal({ isOpen: true, transactionId: id });
  };

  /** P48 ticket 02: how many refunds the purchase has (GET /transactions/:id), then the window with the two choices. */
  const askRefundsDelete = async (id: string, description: string): Promise<void> => {
    let count = 1;
    try {
      const raw = (await apiClient.get<StoredTransaction>(`/transactions/${id}`)).data;
      count = raw?.refunds?.length ?? 1;
    } catch {
      // the window still asks; the server refuses again if the list was stale
    }
    if (count === 0) {
      setConfirmModal({ isOpen: true, transactionId: id });
      return;
    }
    setRefundsDelete({ id, description, count });
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (confirmModal.transactionId) {
      const id = confirmModal.transactionId;
      try {
        await deleteTransaction(id);
        setConfirmModal({ isOpen: false, transactionId: null });
      } catch (err) {
        setConfirmModal({ isOpen: false, transactionId: null });
        // P48 ticket 02: a refund was linked after the list was read: the server says how many, the window asks
        const count = refundsCountOfDeleteRefusal(err);
        if (count !== null) {
          setRefundsDelete({ id, description: transactions.find((tx) => tx.id === id)?.description ?? '', count });
          return;
        }
        showError(getErrorMessage(err, statementText(t, 'statementRefundsDeleteFailed')));
      }
    }
  };

  const handleRefundsDelete = async (refunds: RefundsOnDelete): Promise<void> => {
    if (!refundsDelete) return;
    const { id } = refundsDelete;
    setRefundsDelete(null);
    try {
      await deleteTransaction(id, { refunds });
    } catch (err) {
      showError(getErrorMessage(err, statementText(t, 'statementRefundsDeleteFailed')));
    }
  };

  /** P48 ticket 02: "Desligar da compra": the refund stays a refund (still off the spending of the category), unlinked. */
  const unlinkRefund = async (refundId: string): Promise<void> => {
    try {
      await updateEntry.mutateAsync({ id: refundId, refundOfTransactionId: null });
      setIsModalOpen(false);
      setViewingTransaction(null);
      setEditingTransaction(null);
      showSuccess(statementText(t, 'statementRefundUnlinked'));
    } catch (err) {
      showError(getErrorMessage(err, statementText(t, 'statementRefundUnlinkFailed')));
    }
  };

  const handleMarkAsPaid = async (id: string, paid: boolean): Promise<void> => {
    const transaction = transactions.find(t => t.id === id);
    if (!transaction) return;
    // Prevent marking shared transactions as paid/pending when in personal household
    if (isTransactionSharedAndUserParticipated(transaction)) {
      return; // Do nothing - menu should be disabled, but add safety check
    }
    try {
      await updateTransaction(id, { paid });
    } catch (err) {
      showError(updateFailureMessage(err));
    }
  };

  // Helper function to format transaction description
  const formatTransactionDescription = useCallback((transaction: Transaction): string => {
    const oneSided = oneSidedTitle(transaction);
    if (oneSided) return oneSided;
    // For transfers, ALWAYS format as "Movimentação Financeira: Origem → Destino"
    if (transaction.type === TransactionType.TRANSFER) {
      const transferLabel = t.transfer;
      let accountNames = '';
      
      // First priority: get account names from IDs
      if (transaction.fromAccountId && transaction.toAccountId) {
        const fromAccount = accounts.find(a => a.id === transaction.fromAccountId);
        const toAccount = accounts.find(a => a.id === transaction.toAccountId);
        if (fromAccount && toAccount) {
          accountNames = `${fromAccount.name} → ${toAccount.name}`;
        }
      }
      
      // Second priority: extract from description if we don't have account names
      if (!accountNames) {
        const desc = transaction.description || '';
        // Remove any existing prefix
        const cleanDesc = desc.replace(/^(?:Transfer|Movimentação\s+Financeira):\s*/i, '').trim();
        
        // Try to extract "X → Y" format
        const arrowMatch = cleanDesc.match(/(.+?)\s*→\s*(.+)/);
        if (arrowMatch) {
          accountNames = `${arrowMatch[1].trim()} → ${arrowMatch[2].trim()}`;
        } else if (cleanDesc) {
          accountNames = cleanDesc;
        }
      }
      
      // ALWAYS return with prefix "Movimentação Financeira: " for transfers
      // Force the prefix even if it already exists to ensure consistency
      if (accountNames) {
        // Remove any existing prefix to avoid duplication
        const cleanNames = accountNames.replace(/^(?:Transfer|Movimentação\s+Financeira):\s*/i, '').trim();
        return `${transferLabel}: ${cleanNames}`;
      }
      return `${transferLabel}:`;
    }
    
    // For allocations, ALWAYS format as "Alocação: Origem → Destino"
    if (transaction.type === TransactionType.ALLOCATION) {
      const allocationLabel = t.categoryALLOCATION;
      let accountNames = '';
      
      // First priority: get account names from IDs
      if (transaction.relatedEntityId && transaction.accountId) {
        const account = accounts.find(a => a.id === transaction.accountId);
        const creditCard = accounts.find(a => a.id === transaction.relatedEntityId);
        if (account && creditCard) {
          // Check if amount is negative (deallocation)
          const isDeallocation = transaction.amount < 0;
          if (isDeallocation) {
            // Deallocation: credit card → account
            accountNames = `${creditCard.name} → ${account.name}`;
          } else {
            // Allocation: account → credit card
            accountNames = `${account.name} → ${creditCard.name}`;
          }
        }
      }
      
      // Second priority: extract from description if we don't have account names
      if (!accountNames) {
        const desc = transaction.description || '';
        // Remove any existing prefix
        const cleanDesc = desc.replace(/^(?:Allocation|Deallocation|Alocar\s+Saldo|Desalocar\s+Saldo|Alocação):\s*/i, '').trim();
        
        // Try to extract "X → Y" format
        const arrowMatch = cleanDesc.match(/(.+?)\s*→\s*(.+)/);
        if (arrowMatch) {
          accountNames = `${arrowMatch[1].trim()} → ${arrowMatch[2].trim()}`;
        } else if (cleanDesc) {
          accountNames = cleanDesc;
        }
      }
      
      // ALWAYS return with prefix "Alocação: " for allocations
      // Force the prefix even if it already exists to ensure consistency
      if (accountNames) {
        // Remove any existing prefix to avoid duplication
        const cleanNames = accountNames.replace(/^(?:Allocation|Deallocation|Alocar\s+Saldo|Desalocar\s+Saldo|Alocação):\s*/i, '').trim();
        return `${allocationLabel}: ${cleanNames}`;
      }
      return `${allocationLabel}:`;
    }
    
    // For other transactions, use the description as is, or show "Sem descrição" if empty
    return describeInstallment(transaction.description || t.noDescription || '', transaction.installmentNumber, transaction.totalInstallments);
  }, [accounts, t]);

  const dialogs = (
    <>
      {isModalOpen && (
        <TransactionModal
          // A new key per entry: the detail of the other side of a refund link opens fresh
          key={(editingTransaction || viewingTransaction)?.id ?? 'new'}
          transaction={editingTransaction || viewingTransaction}
          onClose={() => {
            setIsModalOpen(false);
            setEditingTransaction(null);
            setViewingTransaction(null);
          }}
          defaultAccountId={null}
          readOnly={!!viewingTransaction}
          onRefund={canSplitShares ? startRefund : undefined}
          onOpenLinked={(id) => void openLinked(id)}
          onUnlinkRefund={canSplitShares ? (id) => void unlinkRefund(id) : undefined}
        />
      )}

      {refundForm && (
        <TransactionModal transaction={null} prefill={refundForm} defaultAccountId={null} onClose={() => setRefundForm(null)} />
      )}

      <InstallmentDeleteModal
        isOpen={installmentTarget !== null}
        onClose={closeInstallmentDelete}
        onDelete={(scope) => { void runInstallmentDelete(scope); }}
        description={installmentTarget?.description ?? ''}
        installmentNumber={installmentTarget?.installmentNumber}
        totalInstallments={installmentTarget?.totalInstallments}
        amount={installmentTarget?.amount ?? 0}
        closedCounts={installmentClosedCounts}
        hasRefunds={installmentTarget?.hasRefunds}
      />
      {/* P48 ticket 03: deleting installments with linked refunds asks what happens to them (same window as ticket 02) */}
      <RefundsDeleteModal
        count={installmentRefundsQuestion?.count ?? null}
        description={installmentRefundsQuestion?.target.description ?? ''}
        onChoose={(refunds) => void answerInstallmentRefunds(refunds)}
        onClose={dismissInstallmentRefunds}
      />

      <RefundsDeleteModal
        count={refundsDelete?.count ?? null}
        description={refundsDelete?.description ?? ''}
        onChoose={(refunds) => void handleRefundsDelete(refunds)}
        onClose={() => setRefundsDelete(null)}
      />

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, transactionId: null })}
        onConfirm={handleConfirmDelete}
        title={t.delete}
        message={`${t.delete} ${t.transaction?.toLowerCase() || t.transactions.toLowerCase()}?`}
        variant="danger"
      />

      {confirmReceipt.dialog}
      {sharingTransaction?.id && (
        <DivideTransactionDialog
          open
          onClose={() => setSharingTransaction(null)}
          householdId={householdId ?? undefined}
          transaction={{ id: sharingTransaction.id, description: sharingTransaction.description, amount: sharingTransaction.amount, installmentNumber: sharingTransaction.installmentNumber, totalInstallments: sharingTransaction.totalInstallments }}
        />
      )}
    </>
  );

  // Props of the filters of the Extrato (the search bar is the screen's own, on the line of "Filtros").
  const sharedFilterProps = {
    dateRange,
    tempDateRange,
    onDateRangeChange: setTempDateRange,
    onDateRangeApply: (range: DateRange) => {
      setDateRange(range);
      setTempDateRange(range);
    },
    typeFilter,
    onTypeFilterChange: handleTypeFilterChange,
    categoryFilter,
    onCategoryFilterChange: (value: string) => {
      if (!value || value === t.all) setCategoryFilter('todas');
      else setCategoryFilter(value);
    },
    paidFilter,
    onPaidFilterChange: setPaidFilter,
    activeTab,
    householdId: householdId ?? undefined,
    t: t as unknown as Record<string, string>,
    locale,
    onClearFilters: () => {
      setSearchInput('');
      setSearchTerm('');
      handleTypeFilterChange('todos');
      setCategoryFilter('todas');
      setPaidFilter('todos');
      setDateRange({ startDate: null, endDate: null });
      setCardOnly(false);
      // P47 #24: "Próximos" and the account count as filters too
      setActiveTab('transactions');
      setAccountFilter('all');
    },
    hasActiveFilters: !!(searchInput || typeFilter !== 'todos' || categoryFilter !== 'todas' || paidFilter !== 'todos' || dateRange.startDate || dateRange.endDate || activeTab === 'scheduled' || accountFilter !== 'all'),
    disabled: loading,
  };

  const isCard = (tx: Transaction): boolean => accounts.find((a) => a.id === tx.accountId)?.type === AccountType.CREDIT;
  const shortFilter: ShortFilter = cardOnly
    ? 'cartao'
    : typeFilter === TransactionType.EXPENSE
      ? 'despesas'
      : typeFilter === TransactionType.INCOME
        ? 'receitas'
        : 'todos';
  const changeShortFilter = (filter: ShortFilter): void => {
    if (filter === 'cartao') {
      setCardOnly(true);
      handleTypeFilterChange('todos');
      return;
    }
    setCardOnly(false);
    handleTypeFilterChange(filter === 'despesas' ? TransactionType.EXPENSE : filter === 'receitas' ? TransactionType.INCOME : 'todos');
  };
  const totalText = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatCurrency(Math.abs(n), baseCurrency)}`;
  const todayKey = dayKeyOf(new Date());
  const accountOptions = accounts.flatMap((a) => (a.id ? [{ id: a.id, name: a.name }] : []));
  // A chosen account that is gone (or inactive) filters nothing, instead of leaving an empty list.
  const activeAccountFilter = accountOptions.some((a) => a.id === accountFilter) ? accountFilter : 'all';
  const rows = filterByAccount(
    (filteredTransactions as unknown as Array<Transaction | null>).filter(
      (tx): tx is Transaction => tx !== null && matchesShortFilter({ type: tx.type, onCard: isCard(tx) }, cardOnly ? 'cartao' : 'todos'),
    ),
    activeAccountFilter,
  );
  const listSummary = listTotal(rows);
  const summaryText =
    statementText(t, listSummary.count === 1 ? 'statementListTotalOne' : 'statementListTotalMany', { count: listSummary.count, total: totalText(listSummary.total) }) +
    (transactionsData?.pagination?.hasMore ? statementText(t, 'statementListTotalPartial') : '');
  const days: ExtratoDayView[] = groupByDay(
    rows.map((tx) => ({ id: tx.id ?? '', dayKey: dayKeyOf(tx.date), amount: signedAmount(tx.type, tx.amount), tx })),
  ).map((group) => ({
    dayKey: group.dayKey,
    label: dayLabel(group.dayKey, todayKey, (key, vars) => statementText(t, key, vars)),
    totalText: totalText(group.total),
    totalPositive: group.total > 0,
    rows: group.items.map(({ tx }) => {
      const accountName = accounts.find((a) => a.id === tx.accountId)?.name;
      const sign = tx.type === TransactionType.INCOME ? '+' : tx.type === TransactionType.EXPENSE ? '−' : '';
      const row = {
        id: tx.id ?? '',
        name: formatTransactionDescription(tx),
      };
      // P47 #05: the second line without what the first says (category = name, cash account) and the card as an icon;
      // "Paga por X" stays when another person paid (rowAccountOrPayer gives the account first, then the payer)
      const accountOrPayer = rowAccountOrPayer(tx, accountName);
      const meta = extratoRowMeta({ name: row.name, category: tx.category, onCard: isCard(tx), payer: accountName ? null : accountOrPayer });
      return {
        ...row,
        meta: meta.text,
        card: meta.card,
        // P48 ticket 02: "estornada" / "estorno parcial" (words only: the amounts are in the detail, P47)
        seal: refundSealText(refundSeal(tx), (key, vars) => statementText(t, key, vars)) || undefined,
        // A credit that is not plain income: "estorno", "pagamento da fatura", "desconto na fatura" (a word, no number)
        creditLabel: cardCreditLabel(cardCreditKind({ type: tx.type, description: tx.description, isRefund: tx.isRefund, onCard: isCard(tx) }), (key, vars) => statementText(t, key, vars)) || undefined,
        icon: getCategoryIcon(tx.categoryName, customCategories),
        amountText: `${sign}${formatCurrency(Math.abs(tx.amount || 0), baseCurrency)}`,
        positive: tx.type === TransactionType.INCOME,
        transaction: tx,
      };
    }),
  }));
  /** P48 ticket 01: "Estornar" a purchase: the usual form, as a refund of what is left of it (the server's number). */
  function startRefund(purchase: Transaction): void {
    const prefill = refundPrefill(purchase, new Date(), (key, vars) => statementText(t, key, vars));
    if (!prefill) return;
    setIsModalOpen(false);
    setEditingTransaction(null);
    setViewingTransaction(null);
    setRefundForm(prefill);
  }
  /** P48 ticket 01: the detail of the other side of a refund link (from the list when it is loaded, else from the server). */
  async function openLinked(id: string): Promise<void> {
    let row: Transaction | undefined = transactions.find((tx) => tx.id === id);
    if (!row) {
      try {
        const raw = (await apiClient.get<StoredTransaction>(`/transactions/${id}`)).data;
        if (!raw) return;
        const catName = raw.categoryName || 'OTHER_EXPENSES';
        row = {
          id: raw.id,
          description: raw.description,
          amount: Number(raw.amount),
          type: (raw.type ?? TransactionType.EXPENSE) as TransactionType,
          category: getCategoryDisplayName(catName, t as unknown as Record<string, string>, customCategories),
          categoryName: catName,
          date: parseDateFromAPI(raw.date),
          paid: raw.paid,
          accountId: raw.accountId,
          notes: (raw as { notes?: string }).notes,
          competenceMonth: raw.competenceMonth ?? null,
          ...refundFieldsOf(raw),
        };
      } catch {
        showError(statementText(t, 'statementRefundOpenFailed'));
        return;
      }
    }
    setEditingTransaction(null);
    setViewingTransaction(row);
    setIsModalOpen(true);
  }
  // The same actions of the desktop row menu, each wired to the handler the desktop uses.
  const runRowAction = (action: RowAction, tx: Transaction): void => {
    switch (action) {
      case 'view':
        setViewingTransaction(tx);
        setEditingTransaction(null);
        setIsModalOpen(true);
        return;
      case 'confirm':
        confirmReceipt.request(tx);
        return;
      case 'markAsPaid':
        if (tx.id) void handleMarkAsPaid(tx.id, true);
        return;
      case 'markAsPending':
        if (tx.id) void handleMarkAsPaid(tx.id, false);
        return;
      case 'edit':
        handleEdit(tx);
        return;
      case 'split':
        setSharingTransaction(tx);
        return;
      case 'refund':
        startRefund(tx);
        return;
      case 'delete':
        if (tx.id) handleDelete(tx.id);
        return;
    }
  };
  const rowFacts = (tx: Transaction) => ({
    paid: tx.paid,
    readOnly: false,
    canConfirm: canSplitShares && isConfirmable({ id: tx.id, type: tx.type, paid: tx.paid }),
    canSplit: canSplitShares && tx.type === TransactionType.EXPENSE && !tx.paidByPersonId && !tx.attachmentUrl?.startsWith('invoice_pay:') && !!tx.id,
    canRefund: canSplitShares && canRefund(tx),
    oneSided: !!oneSidedTitle(tx),
  });
  // P47 #24: from 768 px up the same screen sits in a centered column, like the other main screens
  return (
    <div className="mx-auto w-full max-w-2xl">
      {rowMenu && (
        <MobileRowActions
          title={formatTransactionDescription(rowMenu)}
          confirmLabel={confirmCopy(rowMenu.type).action}
          actions={rowActions(rowFacts(rowMenu))}
          onAction={(action) => runRowAction(action, rowMenu)}
          onClose={() => setRowMenu(null)}
        />
      )}
      <MobileExtrato
        captureBox={<MobileCaptureBox householdId={householdId ?? undefined} accounts={accounts} canEdit={canSplitShares} />}
        dueBox={!loading && canSplitShares ? <DueToConfirmPanel householdId={householdId ?? undefined} onConfirm={confirmReceipt.request} compact /> : null}
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        shortFilter={shortFilter}
        onShortFilterChange={changeShortFilter}
        days={days}
        loading={loading}
        failed={transactionsFailed}
        onRetry={() => void refetchTransactions()}
        hasMore={transactionsData?.pagination?.hasMore || false}
        isLoadingMore={loadMoreMutation.isPending}
        onLoadMore={handleLoadMore}
        onOpen={setRowMenu}
        onExport={exportToCSV}
        accountOptions={accountOptions}
        accountId={activeAccountFilter}
        onAccountChange={setAccountFilter}
        summaryText={summaryText}
        filters={sharedFilterProps}
        upcoming={activeTab === 'scheduled'}
        searchAllMonths={!!typedSearch && activeTab !== 'scheduled' && !dateRange.startDate && !dateRange.endDate}
        onUpcomingChange={(on) => setActiveTab(on ? 'scheduled' : 'transactions')}
      />
      {dialogs}
    </div>
  );
};

export default Transactions;

