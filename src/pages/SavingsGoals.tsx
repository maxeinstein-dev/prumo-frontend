import { useState, useEffect, useMemo } from 'react';
import { consumeNewFlag } from '../utils/firstUse';
import { createPortal } from 'react-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransactions } from '../context/TransactionsContext';
import { useCurrency } from '../context/CurrencyContext';
import { useI18n } from '../context/I18nContext';
import { useToastContext } from '../context/ToastContext';
import { useCommandMenu } from '../context/CommandMenuContext';
import { useCurrencyMask } from '../hooks/useCurrencyMask';
import { formatCurrency, formatDate, parseDateFromAPI } from '../utils/format';
import { parseCurrencyValue } from '../utils/currency';
import { Plus, Target, X, Link2, PiggyBank, Undo2, Loader2, CheckCircle2, Clock } from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import { SavingsGoalsActionsMenu } from '../components/SavingsGoalsActionsMenu';
import { SavingsGoal, Account } from '../types';
import { differenceInDays } from 'date-fns';
import { createSchemas, SavingsGoalFormData } from '../schemas';
import { PageHeader } from '../components/PageHeader';
import { PageButton } from '../components/PageButton';
import { SavingsGoalsSkeleton } from '../components/PageSkeletons';
import SelectCombobox from '../components/SelectCombobox';
import { DatePicker } from '../components/DatePicker';
import { AccountType } from '../lib/enums';
import { useDefaultHousehold } from '../hooks/useDefaultHousehold';
import { useSavingsGoalsSummary, useUndoLastContribution } from '../hooks/api/useSavingsGoals';
import { AccountSplitPanel, useKeepNow } from '../components/goals/KeepNow';
import { GoalPriorityNote, RetirementDetail, RetirementFields, RetirementHeadline } from '../components/goals/RetirementGoal';
import { emptyRetirementDraft, rateOf, retirementDraftOf, retirementErrors, retirementPayload, retirementTargetCents, type RetirementDraft } from '../utils/retirement';
import {
  amountError,
  canContribute,
  hasPlan,
  planDraftOf,
  planErrors,
  planPayload,
  GOAL_KINDS,
  provisionMonthlyCents,
  splitsByAccount,
  thisMonthView,
  toCents,
  type GoalKind,
  type PlanDraft,
  type PlanError,
} from '../utils/savingsGoalsPlan';
import { goalsText, type GoalsTextKey } from '../utils/savingsGoalsTexts';
import { LoadFailureNotice } from '../components/LoadFailureNotice';
import { Link } from 'react-router-dom';
import { coverageHeadline, coverageHow, goalProgress, goalUpdateData, goalValueNotes, isFromPositions, takesManualMoney } from '../utils/goalPositions';
import { shortDate, investmentsPath } from '../utils/investments';
import { invText } from '../utils/investmentsTexts';
import { homeText } from '../utils/homeTexts';
import { dayMonthYear, percentLabel } from '../utils/locale';
import { getErrorMessage } from '../utils/apiError';

const PLAN_ERROR_KEY: Record<PlanError, GoalsTextKey> = {
  account: 'goalsErrAccountRequired',
  day: 'goalsErrDayRequired',
  dayRange: 'goalsErrDayRange',
  dueMonth: 'goalsErrDueMonth',
};

const KIND_TEXT: Record<GoalKind, { label: GoalsTextKey; hint: GoalsTextKey }> = {
  RESERVE: { label: 'goalsKindReserve', hint: 'goalsKindReserveHint' },
  EMERGENCY: { label: 'goalsKindEmergency', hint: 'goalsKindEmergencyHint' },
  RETIREMENT: { label: 'goalsKindRetirement', hint: 'goalsKindRetirementHint' },
  PROVISION: { label: 'goalsKindProvision', hint: 'goalsKindProvisionHint' },
};

/** Today as local 'YYYY-MM-DD' (the contribution day is a calendar day of the user). */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 'YYYY-MM' as 'MM/yyyy'. */
const monthText = (month: string | null): string => (month && /^\d{4}-\d{2}$/.test(month) ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '');

const INPUT_CLS =
  'block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight';

/**
 * Resolve the currentAmount for display:
 * - If the goal is linked to an investment account, sync to the account balance
 *   so the meta (goal) reflects the money actually stored there.
 * - Otherwise, use the manually tracked currentAmount.
 */
function resolveGoalCurrentAmount(goal: SavingsGoal, accounts: Account[]): number {
  // A goal fed by investment positions already carries the value (the sum of the positions)
  if (isFromPositions(goal)) return goal.currentAmount;
  // The numbers of a retirement come from the server with its own kept amount, never with the balance of the account
  if (goal.accountId && goal.kind !== 'RETIREMENT' && !hasPlan(planDraftOf(goal))) {
    const linkedAccount = accounts.find((a) => a.id === goal.accountId);
    if (linkedAccount && linkedAccount.type === AccountType.INVESTMENT) {
      return Math.max(0, Number(linkedAccount.totalBalance ?? linkedAccount.balance ?? 0));
    }
  }
  return goal.currentAmount;
}

function isGoalSyncedWithInvestment(goal: SavingsGoal, accounts: Account[]): boolean {
  if (isFromPositions(goal) || !goal.accountId || goal.kind === 'RETIREMENT' || hasPlan(planDraftOf(goal))) return false;
  const linkedAccount = accounts.find((a) => a.id === goal.accountId);
  return !!linkedAccount && linkedAccount.type === AccountType.INVESTMENT;
}

const SavingsGoals = () => {
  const { savingsGoals, accounts, addSavingsGoal, updateSavingsGoal, deleteSavingsGoal, loading, loadFailed, retryLoad } = useTransactions();
  const { baseCurrency } = useCurrency();
  const { t } = useI18n();
  const { success, error: showError } = useToastContext();
  const { savingsGoalSchema } = createSchemas(t);
  const { registerHandler, unregisterHandler } = useCommandMenu();
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);

  // P41 L2: "Comece por aqui" opens the registration with ?new=1
  useEffect(() => {
    if (consumeNewFlag()) {
      setEditingGoal(null);
      setIsModalOpen(true);
    }
  }, []);
  const [confirmModal, setConfirmModal] = useState<{ isOpen: boolean; goalId: string | null }>({
    isOpen: false,
    goalId: null,
  });
  const targetAmountMask = useCurrencyMask();
  const currentAmountMask = useCurrencyMask();
  const monthlyMask = useCurrencyMask();
  const gx = (key: GoalsTextKey, vars?: Record<string, string | number>) => goalsText(t, key, vars);
  const { householdId } = useDefaultHousehold();
  const summaryQuery = useSavingsGoalsSummary(householdId ?? undefined);
  const splits = useMemo(() => splitsByAccount(summaryQuery.data), [summaryQuery.data]);
  const keepNow = useKeepNow();
  const undo = useUndoLastContribution();
  const [undoingId, setUndoingId] = useState<string | null>(null);
  // Plan fields of the form (kept apart from the form library: the rules depend on the account too)
  const [plan, setPlan] = useState<Omit<PlanDraft, 'accountId'>>({ kind: 'RESERVE', monthlyContribution: null, contributionDay: null, dueMonth: null });
  const [planTouched, setPlanTouched] = useState(false);
  const [retirement, setRetirement] = useState<RetirementDraft>(emptyRetirementDraft);
  // Goal whose amount is being asked for a contribution, and the typed text
  const [askingId, setAskingId] = useState<string | null>(null);
  // P47 #12: the goals opened with a tap (saved, target, percent, deadline, account)
  const [openGoals, setOpenGoals] = useState<Set<string>>(() => new Set());
  const toggleGoal = (id: string) => setOpenGoals((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const amountMask = useCurrencyMask();
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const today = localToday();

  useEffect(() => {
    registerHandler('newGoal', () => {
      setEditingGoal(null);
      setIsModalOpen(true);
    });
    return () => {
      unregisterHandler('newGoal');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handler para fechar modal com ESC e prevenir scroll do body
  useEffect(() => {
    if (!isModalOpen) return;
    
    // Prevenir scroll do body quando modal estiver aberto
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsModalOpen(false);
        setEditingGoal(null);
      }
    };
    window.addEventListener('keydown', handleEscape);
    
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isModalOpen]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    watch,
    setValue,
    control,
  } = useForm<SavingsGoalFormData>({
    resolver: zodResolver(savingsGoalSchema),
    defaultValues: {
      name: '',
      targetAmount: 0,
      currentAmount: 0,
      targetDate: undefined,
      accountId: '',
    },
  });

  useEffect(() => {
    if (editingGoal) {
      const targetDate = editingGoal.targetDate 
        ? (editingGoal.targetDate instanceof Date ? editingGoal.targetDate : new Date(editingGoal.targetDate))
        : undefined;
      
      reset({
        name: editingGoal.name,
        targetAmount: editingGoal.targetAmount || 0,
        currentAmount: editingGoal.currentAmount || 0,
        targetDate: targetDate,
        accountId: editingGoal.accountId || '',
      });
      targetAmountMask.setValue(editingGoal.targetAmount || 0);
      currentAmountMask.setValue(editingGoal.currentAmount || 0);
      const draft = planDraftOf(editingGoal);
      setPlan({ kind: draft.kind, monthlyContribution: draft.monthlyContribution, contributionDay: draft.contributionDay, dueMonth: draft.dueMonth });
      setRetirement(retirementDraftOf(editingGoal));
      monthlyMask.setValue(draft.monthlyContribution || '');
      setPlanTouched(false);
      setValue('targetAmount', editingGoal.targetAmount || 0);
      setValue('currentAmount', editingGoal.currentAmount || 0);
    } else {
      reset({
        name: '',
        targetAmount: 0,
        currentAmount: 0,
        targetDate: undefined,
        accountId: '',
      });
      targetAmountMask.setValue('');
      currentAmountMask.setValue('');
      setValue('targetAmount', 0);
      setValue('currentAmount', 0);
      setPlan({ kind: 'RESERVE', monthlyContribution: null, contributionDay: null, dueMonth: null });
      setRetirement(emptyRetirementDraft());
      monthlyMask.setValue('');
      setPlanTouched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingGoal?.id, reset, setValue]);

  // The target of a retirement comes from its income and rate; back to another kind it is the one typed
  const isRetirement = plan.kind === 'RETIREMENT';
  const retirementRate = rateOf(retirement);
  useEffect(() => {
    const targetCents = isRetirement
      ? retirement.income && retirementRate ? retirementTargetCents(toCents(retirement.income), retirementRate) : 0
      : toCents(targetAmountMask.numericValue || 0);
    setValue('targetAmount', targetCents / 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRetirement, retirement.income, retirementRate, setValue]);

  /** The first day of the month chosen; the day the goal already has while its month stays the same. */
  const retirementDate = (): Date | undefined => {
    if (!retirement.month) return undefined;
    const kept = editingGoal?.targetDate;
    return kept && retirementDraftOf(editingGoal).month === retirement.month ? kept : parseDateFromAPI(`${retirement.month}-01`);
  };

  const onSubmit = async (data: SavingsGoalFormData) => {
    const draft: PlanDraft = { ...plan, accountId: data.accountId || '' };
    if (planErrors(draft).length > 0 || (isRetirement && retirementErrors(retirement, today.slice(0, 7)).length > 0)) {
      setPlanTouched(true);
      return;
    }
    try {
      // When linked to an investment account, currentAmount is auto-derived
      // from the account balance at render time. Send the synced value so
      // server-side views stay consistent until next sync.
      const resolvedCurrentAmount = editingFromPositions
        ? editingGoal?.currentAmount ?? 0
        : isLinkedToInvestment
        ? Math.max(0, Number(linkedAccount?.totalBalance ?? linkedAccount?.balance ?? 0))
        : data.currentAmount || 0;

      const goalData: Omit<SavingsGoal, 'id' | 'userId'> = {
        name: data.name,
        targetAmount: data.targetAmount,
        currentAmount: resolvedCurrentAmount,
        targetDate: isRetirement ? retirementDate() : data.targetDate,
        accountId: data.accountId || undefined,
        ...(planPayload(draft, editingGoal?.id ? 'update' : 'create') as Partial<SavingsGoal>),
        ...(isRetirement ? retirementPayload(retirement, editingGoal?.id ? 'update' : 'create') : {}),
      };

      if (editingGoal?.id) {
        // The kept amount moves with the contributions: send it only when the user changed it here, so saving the form
        // never overwrites a contribution made while it was open; and never for a goal fed by positions (the API refuses it)
        await updateSavingsGoal(editingGoal.id, goalUpdateData(goalData, editingGoal));
        success(t.goalUpdated);
      } else {
        await addSavingsGoal(goalData);
        success(t.goalCreated);
      }
      setIsModalOpen(false);
      setEditingGoal(null);
      targetAmountMask.setValue('');
      currentAmountMask.setValue('');
    } catch (err: unknown) {
      showError(getErrorMessage(err, homeText(t, 'savingsGoalsSaveError')));
    }
  };

  const handleDelete = (id: string) => {
    setConfirmModal({ isOpen: true, goalId: id });
  };

  const handleConfirmDelete = async () => {
    if (confirmModal.goalId) {
      await deleteSavingsGoal(confirmModal.goalId);
      setConfirmModal({ isOpen: false, goalId: null });
    }
  };

  // Calcula quanto precisa guardar mensalmente
  const watchedTargetAmount = watch('targetAmount');
  const watchedCurrentAmount = watch('currentAmount');
  const watchedTargetDate = watch('targetDate');
  const watchedAccountId = watch('accountId');

  // Detect when the goal is linked to an investment account: in that case
  // currentAmount is auto-synced with the linked account balance.
  const linkedAccount = useMemo(
    () => accounts.find((a) => a.id === watchedAccountId) || null,
    [accounts, watchedAccountId]
  );
  const formDraft: PlanDraft = { ...plan, accountId: watchedAccountId || '' };
  const formPlanErrors = planErrors(formDraft);
  const formHasPlan = hasPlan(formDraft);
  // A goal with a plan is moved by its contributions; only a goal without one follows the investment balance
  const editingFromPositions = isFromPositions(editingGoal);
  const isLinkedToInvestment =
    !!linkedAccount && linkedAccount.type === AccountType.INVESTMENT && !formHasPlan && !isRetirement && !editingFromPositions;
  const provisionPreviewCents =
    plan.kind === 'PROVISION'
      ? provisionMonthlyCents({
          targetCents: toCents(watchedTargetAmount || 0),
          currentCents: toCents(watchedCurrentAmount || 0),
          monthlyCents: plan.monthlyContribution ? toCents(plan.monthlyContribution) : null,
          dueMonth: plan.dueMonth,
          month: today.slice(0, 7),
        })
      : 0;
  const planErrorText = (error: PlanError) =>
    planTouched && formPlanErrors.includes(error) ? <p className="mt-1 text-sm text-red-600 dark:text-red-400">{gx(PLAN_ERROR_KEY[error])}</p> : null;

  const startKeep = async (goal: SavingsGoal, mode: 'planned' | 'ask') => {
    if (!goal.id) return;
    if (mode === 'ask') {
      setAskingId(goal.id);
      amountMask.setValue('');
      setAmountErr(null);
      return;
    }
    await keepNow.keep({ goalId: goal.id, name: goal.name });
  };

  const confirmAskedAmount = async (goal: SavingsGoal) => {
    if (!goal.id) return;
    const cents = toCents(amountMask.numericValue || 0);
    // A retirement takes more than what is missing: its target is a projection
    const remaining = goal.kind === 'RETIREMENT' ? Infinity : toCents(goal.targetAmount) - toCents(goal.currentAmount);
    const err = amountError(cents, remaining);
    if (err) {
      setAmountErr(gx(err, { amount: formatCurrency(Math.max(0, remaining) / 100, baseCurrency) }));
      return;
    }
    const ok = await keepNow.keep({ goalId: goal.id, name: goal.name, amountCents: cents });
    if (ok) setAskingId(null);
  };

  const undoLast = async (goal: SavingsGoal) => {
    if (!goal.id || !goal.thisMonth) return;
    setUndoingId(goal.id);
    try {
      const undone = await undo.mutateAsync({ goalId: goal.id, month: goal.thisMonth.month });
      if (undone) success(gx('goalsUndone'));
    } catch {
      showError(gx('goalsErrUndo'));
    } finally {
      setUndoingId(null);
    }
  };

  // Accounts that keep goals, in the order of the goals
  const splitAccounts = useMemo(() => {
    const ids: string[] = [];
    for (const g of savingsGoals) if (g.accountId && splits.has(g.accountId) && !ids.includes(g.accountId)) ids.push(g.accountId);
    return ids;
  }, [savingsGoals, splits]);
  
  const monthlySavingsNeeded = useMemo(() => {
    const targetAmount = watchedTargetAmount || 0;
    const currentAmount = watchedCurrentAmount || 0;
    const targetDate = watchedTargetDate;
    
    if (isRetirement || !targetDate || targetAmount <= 0) {
      return null;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const target = targetDate instanceof Date ? targetDate : new Date(targetDate);
    target.setHours(0, 0, 0, 0);
    
    // Verifica se a data alvo é no futuro
    if (target <= today) {
      return null;
    }

    // Calcula a diferença em dias
    const daysRemaining = differenceInDays(target, today);
    
    // Só mostra se for maior que um mês (mais de 30 dias)
    if (daysRemaining <= 30) {
      return null;
    }

    const remainingAmount = targetAmount - currentAmount;
    
    if (remainingAmount <= 0) {
      return null;
    }

    // Calcula o valor mensal necessário baseado nos dias restantes
    // Converte dias para meses (aproximadamente 30 dias por mês)
    const monthlyRate = (remainingAmount / daysRemaining) * 30;
    return monthlyRate;
  }, [isRetirement, watchedTargetAmount, watchedCurrentAmount, watchedTargetDate]);

  if (loading) {
    return <SavingsGoalsSkeleton />;
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 dashboard-fade-in">
      <PageHeader
        title={t.goals}
        description={t.goalsDescription}
      >
        <PageButton
          onClick={() => {
            setEditingGoal(null);
            setIsModalOpen(true);
          }}
          variant="primary"
          icon={Plus}
          aria-label={t.newGoal}
        >
          {t.newGoal}
        </PageButton>
      </PageHeader>

      {/* Saldo livre e guardado das contas que têm metas */}
      {splitAccounts.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {splitAccounts.map((accountId) => (
            <section key={accountId} aria-label={accounts.find((a) => a.id === accountId)?.name ?? ''} className="rounded-lg border border-gray-100 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <h2 className="mb-3 text-sm font-medium text-gray-900 dark:text-white">{accounts.find((a) => a.id === accountId)?.name ?? t.account}</h2>
              <AccountSplitPanel split={splits.get(accountId)!} accountName={accounts.find((a) => a.id === accountId)?.name ?? ''} currency={baseCurrency} collapsible />
            </section>
          ))}
        </div>
      )}

      {/* Lista de metas */}
      <div className="grid grid-cols-1 items-start md:grid-cols-2 lg:grid-cols-3 gap-6">
        {savingsGoals.length === 0 && loadFailed.savingsGoals ? (
          // The request failed and there is nothing to show: not "no goals registered"
          <LoadFailureNotice className="col-span-full" onRetry={retryLoad} />
        ) : savingsGoals.length === 0 ? (
          <div className="col-span-full px-6 py-8 text-center font-light text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg">
            {t.noGoalsRegistered}
          </div>
        ) : (
          savingsGoals.map((goal) => {
            const isSynced = isGoalSyncedWithInvestment(goal, accounts);
            const displayCurrentAmount = resolveGoalCurrentAmount(goal, accounts);
            // The percent text may pass 100 (the market can pass the target); the bar never does
            const { percent: progress, barPercent } = goalProgress({ targetAmount: goal.targetAmount, currentAmount: displayCurrentAmount });
            const remaining = Math.max(0, goal.targetAmount - displayCurrentAmount);
            const fromPositions = isFromPositions(goal);
            const valueNotes = goalValueNotes(goal);
            const covers = coverageHeadline(goal);
            const how = coverageHow(goal, (amount) => formatCurrency(amount, baseCurrency));
            const daysRemaining = goal.targetDate 
              ? Math.ceil((goal.targetDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
              : null;

            // Calcula quanto precisa guardar mensalmente
            const calculateMonthlySavings = () => {
              if (!goal.targetDate || goal.targetAmount <= 0) {
                return null;
              }

              const today = new Date();
              today.setHours(0, 0, 0, 0);
              
              const target = goal.targetDate instanceof Date ? goal.targetDate : new Date(goal.targetDate);
              target.setHours(0, 0, 0, 0);
              
              // Verifica se a data alvo é no futuro
              if (target <= today) {
                return null;
              }

              // Calcula a diferença em dias
              const daysRemaining = differenceInDays(target, today);
              
              // Só mostra se for maior que um mês (mais de 30 dias)
              if (daysRemaining <= 30) {
                return null;
              }

              const remainingAmount = goal.targetAmount - displayCurrentAmount;
              
              if (remainingAmount <= 0) {
                return null;
              }

              // Calcula o valor mensal necessário baseado nos dias restantes
              // Converte dias para meses (aproximadamente 30 dias por mês)
              const monthlyRate = (remainingAmount / daysRemaining) * 30;
              return monthlyRate;
            };

            const monthlySavings = calculateMonthlySavings();
            const goalOpen = !!goal.id && openGoals.has(goal.id);
            // The deadline shows on the card only when it is near (under 30 days) or past, and the goal is not reached
            const dueLine = remaining <= 0 || daysRemaining === null || daysRemaining >= 30 ? null
              : daysRemaining < 0 ? gx('goalsDuePast')
              : daysRemaining === 0 ? gx('goalsDueToday')
              : daysRemaining === 1 ? gx('goalsDueTomorrow')
              : gx('goalsDueSoon', { days: daysRemaining });

            return (
              <div key={goal.id} data-goal={goal.id} className="self-start bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center">
                    <Target className="h-6 w-6 text-primary-600 dark:text-primary-400 mr-2" />
                    <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">{goal.name}</h3>
                  </div>
                  <SavingsGoalsActionsMenu
                    goal={goal}
                    onEdit={(goal) => {
                      setEditingGoal(goal);
                      setIsModalOpen(true);
                    }}
                    onDelete={handleDelete}
                  />
                </div>

                {/* P47 #12: the bar and one number ("faltam R$ X", or the badge); the rest opens with a tap */}
                <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1">
                  <div
                    className="bg-primary-600 dark:bg-primary-500 h-1 rounded-full transition-all"
                    style={{ width: `${barPercent}%` }}
                  />
                </div>
                <button
                  type="button"
                  data-testid="goal-toggle"
                  aria-expanded={goalOpen}
                  aria-controls={goalOpen ? `goal-detail-${goal.id}` : undefined}
                  onClick={() => goal.id && toggleGoal(goal.id)}
                  className="mt-3 block min-h-[44px] w-full text-left"
                >
                  {remaining <= 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{gx('goalsReached')}
                    </span>
                  ) : goal.retirement ? (
                    <RetirementHeadline goal={goal} view={goal.retirement} />
                  ) : (
                    <span className="block text-base font-light text-gray-900 dark:text-white">
                      {covers ? gx(...covers) : gx('goalsRemaining', { amount: formatCurrency(remaining, baseCurrency) })}
                      {/* a goal fed by positions with an estimated value says so on the front */}
                      {fromPositions && (valueNotes.estimated || valueNotes.noQuote) && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{gx('goalsEstimatedShort')}</span>
                      )}
                    </span>
                  )}
                  {dueLine && <span className={`block text-xs ${daysRemaining !== null && daysRemaining < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>{dueLine}</span>}
                </button>
                <GoalPriorityNote goal={goal} reached={remaining <= 0} />
                {goalOpen && (
                <div id={`goal-detail-${goal.id}`} className="mt-3 space-y-3 text-sm" data-testid="goal-detail">
                {how && (
                  <div className="space-y-1 font-light text-gray-600 dark:text-gray-300" data-testid="goal-coverage">
                    {remaining > 0 && <p>{gx('goalsRemaining', { amount: formatCurrency(remaining, baseCurrency) })}</p>}
                    {remaining <= 0 && covers && <p>{gx(...covers)}</p>}
                    <p className="text-xs">{gx(...how)}</p>
                  </div>
                )}
                {goal.retirement && <RetirementDetail goal={goal} view={goal.retirement} />}
                <div>
                  {!goal.retirement && (
                  <div className="flex justify-between text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                    <span>{formatCurrency(displayCurrentAmount, baseCurrency)}</span>
                    <span>{formatCurrency(goal.targetAmount, baseCurrency)}</span>
                  </div>
                  )}
                  <div className="mt-2 text-sm font-light text-gray-500 dark:text-gray-400">
                    {percentLabel(progress)} {t.completed}
                  </div>
                  {fromPositions && (
                    <div className="mt-3 space-y-2 rounded-md bg-gray-50 p-3 text-xs font-light text-gray-600 dark:bg-gray-800/60 dark:text-gray-300" data-testid="goal-from-positions">
                      {!!goal.positionsCount && <p className="font-medium text-gray-700 dark:text-gray-200">{invText(t, 'invGoalFromPositionsN', { count: goal.positionsCount })}</p>}
                      {goal.savings?.map((s) => (
                        <p key={s.id} className="break-words">{gx('goalsSavingsLine', { name: s.name, amount: formatCurrency(s.balance, baseCurrency), date: dayMonthYear(s.date) })}</p>
                      ))}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {valueNotes.estimated && (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{invText(t, 'invGoalEstimated')}</span>
                        )}
                        {valueNotes.noQuote && (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{invText(t, 'invGoalNoQuote')}</span>
                        )}
                        {valueNotes.valueDate && <span>{invText(t, 'invGoalValueDate', { date: shortDate(valueNotes.valueDate) })}</span>}
                      </div>
                      <p>{invText(t, 'invGoalFromPositionsHint')}</p>
                      {!!goal.positionsCount && <Link to={investmentsPath()} className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary-700 hover:underline dark:text-primary-300">{invText(t, 'invGoalSeePositions')}</Link>}
                    </div>
                  )}
                </div>

                <div className="space-y-3 text-sm">
                  {goal.targetDate && (
                    <div className="flex justify-between">
                      <span className="font-medium text-gray-500 dark:text-gray-300">{t.deadline}</span>
                      <span className="font-light text-gray-900 dark:text-white">
                        {formatDate(goal.targetDate)}
                        {daysRemaining !== null && (
                          <span className="ml-2 text-xs font-light text-gray-400 dark:text-gray-500">
                            ({daysRemaining > 0 ? `${daysRemaining} ${daysRemaining === 1 ? (t.day || 'dia') : (t.days || 'dias')}` : t.overdue})
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                  {goal.accountId && (
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-gray-500 dark:text-gray-300">{t.account}:</span>
                      <span className="font-light text-gray-900 dark:text-white inline-flex items-center gap-2">
                        {accounts.find(a => a.id === goal.accountId)?.name || t.notAvailable}
                        {isSynced && (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-light text-green-600 dark:text-green-400"
                            title={t.goalSyncedWithAccount || homeText(t, 'savingsGoalsSyncedFallback')}
                          >
                            <Link2 className="h-3 w-3" />
                            {t.synced || 'sync'}
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>
                {monthlySavings !== null && monthlySavings > 0 && !goal.retirement && !hasPlan(planDraftOf(goal)) && (
                  <div>
                    <div className="border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                      <p className="text-sm font-light text-gray-600 dark:text-gray-400">
                        <span className="font-medium text-blue-600 dark:text-blue-400">
                          {t.monthlySavingsNeeded}
                        </span>
                        {' '}
                        <span className="font-light text-blue-500 dark:text-blue-400">
                          {formatCurrency(monthlySavings, baseCurrency)}
                        </span>
                        {' '}
                        <span className="text-gray-500 dark:text-gray-500">
                          {t.perMonth} {t.toReachGoal}
                        </span>
                      </p>
                    </div>
                  </div>
                )}
                </div>
                )}
                {(() => {
                  // A goal fed by positions takes no "guardar" and no planned contribution: the money is in the positions
                  if (!takesManualMoney(goal)) return null;
                  const view = thisMonthView(goal.thisMonth, today);
                  const contributable = canContribute(goal);
                  if (!contributable && view.status === 'none' && !goal.accountId) return null;
                  const asking = askingId === goal.id;
                  const busy = keepNow.busyId === goal.id;
                  return (
                    <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3" data-testid="goal-this-month">
                      <div className="space-y-1 text-sm">
                        <p className="font-medium text-gray-500 dark:text-gray-300">
                          {gx('goalsThisMonth')}
                          {goal.kind === 'PROVISION' && goal.dueMonth ? (
                            <span className="ml-1 text-xs font-light text-gray-400 dark:text-gray-500">· {gx('goalsKindProvision')} {monthText(goal.dueMonth)}</span>
                          ) : null}
                        </p>
                        <p className="font-light">
                          {view.status === 'done' && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {gx('goalsStatusDone', { amount: formatCurrency(view.contributedCents / 100, baseCurrency) })}
                            </span>
                          )}
                          {view.status === 'pending' && (
                            <span className={`inline-flex items-center gap-1 ${view.late ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {/* P47 #12: the value is in the button "Guardar agora R$ X" when it shows it; once on the card */}
                              {contributable && view.mode === 'planned'
                                ? (view.day ? gx('goalsStatusPendingDay', { day: view.day }) : gx('goalsStatusPendingShort'))
                                : view.day
                                  ? gx('goalsStatusPending', { amount: formatCurrency(view.plannedCents / 100, baseCurrency), day: view.day })
                                  : gx('goalsStatusPendingNoDay', { amount: formatCurrency(view.plannedCents / 100, baseCurrency) })}
                              {view.late ? ` · ${gx('goalsStatusLate')}` : ''}
                            </span>
                          )}
                          {view.status === 'none' && <span className="text-gray-500 dark:text-gray-400">{gx('goalsStatusNone')}</span>}
                        </p>
                      </div>
                      {asking ? (
                        <div className="space-y-2">
                          <label className="block text-xs font-light text-gray-500 dark:text-gray-400" htmlFor={`keep-amount-${goal.id}`}>
                            {gx('goalsAmountLabel')}
                          </label>
                          <input
                            id={`keep-amount-${goal.id}`}
                            type="text"
                            inputMode="numeric"
                            autoFocus
                            value={amountMask.value}
                            onChange={(e) => {
                              amountMask.onChange(e);
                              setAmountErr(null);
                            }}
                            placeholder={t.currencyPlaceholder}
                            className={`${INPUT_CLS} ${amountErr ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'}`}
                          />
                          {amountErr && <p className="text-sm text-red-600 dark:text-red-400">{amountErr}</p>}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={keepNow.busy}
                              onClick={() => void confirmAskedAmount(goal)}
                              className="min-h-[44px] flex-1 rounded-md bg-primary-600 px-4 text-sm font-medium text-white disabled:opacity-60 dark:bg-primary-500"
                            >
                              {busy ? gx('goalsKeeping') : gx('goalsAmountConfirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAskingId(null)}
                              className="min-h-[44px] rounded-md border border-gray-200 px-4 text-sm font-light text-gray-900 dark:border-gray-800 dark:text-white"
                            >
                              {gx('goalsAmountCancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {contributable && (
                            <button
                              type="button"
                              disabled={keepNow.busy}
                              aria-label={view.mode === 'planned' && view.status !== 'done' ? gx('goalsKeepNowAmountFor', { amount: formatCurrency(view.plannedCents / 100, baseCurrency), name: goal.name }) : gx('goalsKeepNowFor', { name: goal.name })}
                              onClick={() => void startKeep(goal, view.mode)}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary-600 px-4 text-sm font-medium text-white disabled:opacity-60 dark:bg-primary-500"
                            >
                              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PiggyBank className="h-4 w-4" aria-hidden="true" />}
                              {busy ? gx('goalsKeeping') : view.status === 'done' ? gx('goalsKeepMore') : gx('goalsKeepNow')}
                              {!busy && view.mode === 'planned' ? ` ${formatCurrency(view.plannedCents / 100, baseCurrency)}` : ''}
                            </button>
                          )}
                          {view.canUndo && (
                            <button
                              type="button"
                              disabled={undoingId !== null}
                              aria-label={gx('goalsUndoFor', { name: goal.name })}
                              onClick={() => void undoLast(goal)}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-gray-200 px-4 text-sm font-light text-gray-900 disabled:opacity-60 dark:border-gray-800 dark:text-white"
                            >
                              {undoingId === goal.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Undo2 className="h-4 w-4" aria-hidden="true" />}
                              {gx('goalsUndo')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative w-full sm:w-96 max-w-md p-4 sm:p-5 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 max-h-[90vh] overflow-y-auto min-w-0">
            <div className="flex items-center justify-between mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
              <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">
                {editingGoal ? t.editGoal : t.newGoal}
              </h3>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setEditingGoal(null);
                }}
                className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit, () => setPlanTouched(true))} className="space-y-4 min-w-0">
              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.goalName}
                </label>
                <input
                  type="text"
                  {...register('name')}
                  className={`block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
                    errors.name ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
                  }`}
                />
                {errors.name && (
                  <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.name.message}</p>
                )}
              </div>

              <fieldset>
                <legend className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">{gx('goalsKindLabel')}</legend>
                <div role="radiogroup" aria-label={gx('goalsKindLabel')} className="grid grid-cols-2 gap-2">
                  {GOAL_KINDS.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      role="radio"
                      aria-checked={plan.kind === kind}
                      onClick={() => setPlan((prev) => ({ ...prev, kind }))}
                      className={`min-h-[44px] rounded-md border px-3 text-sm ${
                        plan.kind === kind
                          ? 'border-primary-600 bg-primary-50 text-primary-700 dark:border-primary-500 dark:bg-primary-900/30 dark:text-primary-300'
                          : 'border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {gx(KIND_TEXT[kind].label)}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs font-light text-gray-400 dark:text-gray-500">
                  {gx(KIND_TEXT[plan.kind].hint)}
                </p>
              </fieldset>

              {isRetirement ? (
                <RetirementFields
                  draft={retirement}
                  onChange={(patch) => setRetirement((prev) => ({ ...prev, ...patch }))}
                  errors={planTouched ? retirementErrors(retirement, today.slice(0, 7)) : []}
                />
              ) : (
              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.targetAmount}
                </label>
                <input
                  type="text"
                  value={targetAmountMask.value}
                  onChange={(e) => {
                    targetAmountMask.onChange(e);
                    const numericValue = parseCurrencyValue(e.target.value);
                    setValue('targetAmount', numericValue, { shouldValidate: true });
                  }}
                  placeholder={t.currencyPlaceholder}
                  className={`block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
                    errors.targetAmount ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
                  }`}
                />
                <input
                  type="hidden"
                  {...register('targetAmount', {
                    valueAsNumber: true,
                  })}
                />
                {errors.targetAmount && (
                  <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.targetAmount.message}</p>
                )}
              </div>
              )}

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.currentAmount}
                </label>
                <input
                  type="text"
                  value={
                    editingFromPositions
                      ? formatCurrency(editingGoal?.currentAmount ?? 0, baseCurrency)
                      : isLinkedToInvestment
                      ? formatCurrency(
                          Math.max(
                            0,
                            Number(linkedAccount?.totalBalance ?? linkedAccount?.balance ?? 0)
                          ),
                          baseCurrency
                        )
                      : currentAmountMask.value
                  }
                  readOnly={isLinkedToInvestment || editingFromPositions}
                  disabled={isLinkedToInvestment || editingFromPositions}
                  onChange={(e) => {
                    currentAmountMask.onChange(e);
                    const numericValue = parseCurrencyValue(e.target.value);
                    setValue('currentAmount', numericValue, { shouldValidate: true });
                  }}
                  placeholder={t.currencyPlaceholder}
                  className={`block w-full px-3 py-2.5 border rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 sm:text-sm font-light tracking-tight ${
                    isLinkedToInvestment || editingFromPositions ? 'cursor-not-allowed opacity-70' : ''
                  } ${
                    errors.currentAmount ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'
                  }`}
                />
                <input
                  type="hidden"
                  {...register('currentAmount', {
                    valueAsNumber: true,
                  })}
                />
                {editingFromPositions ? (
                  <p className="mt-1 text-xs font-light text-gray-500 dark:text-gray-400">{invText(t, 'invGoalAmountField')}</p>
                ) : isLinkedToInvestment ? (
                  <p className="mt-1 text-xs font-light text-gray-400 dark:text-gray-500 inline-flex items-center gap-1">
                    <Link2 className="h-3 w-3" />
                    {t.goalSyncedWithAccount ||
                      homeText(t, 'savingsGoalsLinkedFallback')}
                  </p>
                ) : null}
                {errors.currentAmount && (
                  <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.currentAmount.message}</p>
                )}
              </div>

              {!isRetirement && (
              <div className="min-w-0">
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {t.targetDate}
                </label>
                <DatePicker
                  value={watch('targetDate') || undefined}
                  onChange={(date) => {
                    setValue('targetDate', date || undefined, { shouldValidate: true, shouldDirty: true });
                  }}
                  placeholder={t.targetDate}
                  minDate={new Date()}
                />
                <input
                  type="hidden"
                  {...register('targetDate')}
                />
              </div>
              )}

              <div>
                <label className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                  {formHasPlan ? gx('goalsAccountRequired') : `${t.account} (${t.optional})`}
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
                        ...accounts.map(account => ({
                          value: account.id || '',
                          label: account.name
                        }))
                      ]}
                      placeholder={t.none}
                    />
                  )}
                />
                {formHasPlan && <p className="mt-1 text-xs font-light text-gray-400 dark:text-gray-500">{gx('goalsAccountHint')}</p>}
                {planErrorText('account')}
              </div>

              {!isRetirement && (
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="goal-monthly" className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                    {gx('goalsMonthlyLabel')}
                  </label>
                  <input
                    id="goal-monthly"
                    type="text"
                    inputMode="numeric"
                    value={monthlyMask.value}
                    onChange={(e) => {
                      monthlyMask.onChange(e);
                      const value = parseCurrencyValue(e.target.value);
                      setPlan((prev) => ({ ...prev, monthlyContribution: value > 0 ? value : null }));
                    }}
                    placeholder={t.currencyPlaceholder}
                    className={`${INPUT_CLS} border-gray-200 dark:border-gray-800`}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="goal-day" className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                    {gx('goalsDayLabel')}
                  </label>
                  <input
                    id="goal-day"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={28}
                    step={1}
                    value={plan.contributionDay ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPlan((prev) => ({ ...prev, contributionDay: raw === '' ? null : Number(raw) }));
                    }}
                    className={`${INPUT_CLS} ${planTouched && (formPlanErrors.includes('day') || formPlanErrors.includes('dayRange')) ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'}`}
                  />
                </div>
              </div>
              )}
              {plan.kind === 'PROVISION' && (
                <p className="-mt-2 text-xs font-light text-gray-400 dark:text-gray-500">{gx('goalsMonthlyOptionalProvision')}</p>
              )}
              {planErrorText('day')}
              {planErrorText('dayRange')}

              {plan.kind === 'PROVISION' && (
                <div>
                  <label htmlFor="goal-due-month" className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                    {gx('goalsDueMonthLabel')}
                  </label>
                  <input
                    id="goal-due-month"
                    type="month"
                    value={plan.dueMonth ?? ''}
                    onChange={(e) => setPlan((prev) => ({ ...prev, dueMonth: e.target.value || null }))}
                    className={`${INPUT_CLS} ${planTouched && formPlanErrors.includes('dueMonth') ? 'border-red-300 dark:border-red-600' : 'border-gray-200 dark:border-gray-800'}`}
                  />
                  {planErrorText('dueMonth')}
                  {plan.dueMonth && (
                    <p className="mt-1 text-xs font-light text-blue-600 dark:text-blue-400">
                      {provisionPreviewCents > 0
                        ? gx('goalsProvisionPreview', { amount: formatCurrency(provisionPreviewCents / 100, baseCurrency), month: monthText(plan.dueMonth) })
                        : gx('goalsProvisionPast')}
                    </p>
                  )}
                </div>
              )}

              {/* Rodapé com cálculo mensal */}
              {monthlySavingsNeeded !== null && monthlySavingsNeeded > 0 && (
                <div className="mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
                  <div className="border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                    <p className="text-sm font-light text-gray-600 dark:text-gray-400">
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {t.monthlySavingsNeeded}
                      </span>
                      {' '}
                      <span className="font-light text-blue-500 dark:text-blue-400">
                        {formatCurrency(monthlySavingsNeeded, baseCurrency)}
                      </span>
                      {' '}
                      <span className="text-gray-500 dark:text-gray-500">
                        {t.perMonth} {t.toReachGoal}
                      </span>
                    </p>
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-6 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingGoal(null);
                  }}
                  className="px-4 py-2.5 border border-gray-200 dark:border-gray-800 rounded-md text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 hover:opacity-70 transition-opacity"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-md hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? t.loading : editingGoal ? t.update : t.create}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {keepNow.dialog}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, goalId: null })}
        onConfirm={handleConfirmDelete}
        title={t.delete}
        message={t.confirmDeleteGoal}
        variant="danger"
      />
    </div>
  );
};

export default SavingsGoals;
